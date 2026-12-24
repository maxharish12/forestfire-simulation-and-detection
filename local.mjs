import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import {
  scryptSync,
  randomBytes,
  timingSafeEqual,
  randomInt,
  createHash,
} from "node:crypto";
import { service, json } from "./backend/api.js";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const testing = process.env.FIRELINE_TEST === "1";
const db = new DatabaseSync(process.env.FIRELINE_DB || "fireline.sqlite");
db.exec(
  readFileSync("drizzle/0000_neat_sauron.sql", "utf8").replace(
    "CREATE TABLE",
    "CREATE TABLE IF NOT EXISTS",
  ),
);
db.exec(
  "CREATE TABLE IF NOT EXISTS users(email TEXT PRIMARY KEY,name TEXT,salt TEXT,hash TEXT,role TEXT,recovery TEXT);CREATE TABLE IF NOT EXISTS tokens(token TEXT PRIMARY KEY,email TEXT,expires INTEGER)",
);
const adapter = {
  read: (uid) =>
    db.prepare("SELECT version,body FROM workspaces WHERE uid=?").get(uid),
  version: (uid) =>
    db.prepare("SELECT version FROM workspaces WHERE uid=?").get(uid)
      ?.version ?? null,
  commit(uid, v, body) {
    const result = v
      ? db
          .prepare(
            "UPDATE workspaces SET version=version+1,body=? WHERE uid=? AND version=?",
          )
          .run(body, uid, v)
      : db
          .prepare(
            "INSERT OR IGNORE INTO workspaces(uid,version,body) VALUES (?,1,?)",
          )
          .run(uid, body);
    return result.changes === 1;
  },
};
const secret = () => randomBytes(32).toString("hex"),
  digest = (t) => createHash("sha256").update(t).digest("hex");
const hash = (p, s) =>
  scryptSync(p, s, 64, { N: 32768, r: 8, p: 2, maxmem: 67108864 });
const code = String(randomInt(100000, 1000000));
if (!testing && process.argv[2] !== "promote")
  console.log("Local command login code (changes on restart):", code);
if (process.argv[2] === "promote") {
  if (!process.argv[3]) {
    console.error("Provide a registered email after promote.");
    process.exit(1);
  }
  const n = db
    .prepare("UPDATE users SET role='command' WHERE email=?")
    .run(process.argv[3]?.trim().toLowerCase());
  if (n.changes)
    db.prepare("DELETE FROM tokens WHERE email=?").run(
      process.argv[3].trim().toLowerCase(),
    );
  console.log(n.changes ? "Account promoted." : "No matching account.");
  db.close();
  process.exit(n.changes ? 0 : 1);
}
const limit = new Map();
function auth(req, path, cookie, raw) {
  const b = JSON.parse(raw),
    email = String(b.email || "")
      .trim()
      .toLowerCase(),
    pass = String(b.password || ""),
    now = Date.now();
  const set = (token, seconds) => ({
    "set-cookie":
      "fireline=" +
      token +
      ";Path=/;SameSite=Strict;HttpOnly;Max-Age=" +
      seconds,
    "cache-control": "no-store",
  });
  if (path === "/api/logout") {
    db.prepare("DELETE FROM tokens WHERE token=?").run(digest(cookie));
    return Response.json({ ok: true }, { headers: set("", 0) });
  }
  let attempts = (limit.get(email) || []).filter((x) => now - x < 60000);
  if (attempts.length >= 6)
    return json({ error: "Try again in a minute." }, 429);
  limit.set(email, attempts.concat(now));
  if (
    !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ||
    pass.length < 10 ||
    pass.length > 200
  )
    return json(
      { error: "Use an email and a password of 10–200 characters." },
      400,
    );
  const u = db.prepare("SELECT * FROM users WHERE email=?").get(email);
  let recovery = null;
  if (path === "/api/register" || path === "/api/recover") {
    const salt = secret(),
      name = String(b.name || "")
        .trim()
        .slice(0, 70);
    recovery = secret();
    if (path === "/api/register") {
      if (u || !name)
        return json(
          { error: "Check your name or sign in with the existing account." },
          400,
        );
      db.prepare("INSERT INTO users VALUES(?,?,?,?,?,?)").run(
        email,
        name,
        salt,
        hash(pass, salt).toString("hex"),
        "operator",
        digest(recovery),
      );
    } else {
      if (!u || digest(String(b.key)) !== u.recovery)
        return json({ error: "Invalid recovery information." }, 403);
      db.prepare("UPDATE users SET hash=?,salt=?,recovery=? WHERE email=?").run(
        hash(pass, salt).toString("hex"),
        salt,
        digest(recovery),
        email,
      );
      db.prepare("DELETE FROM tokens WHERE email=?").run(email);
    }
    return Response.json(
      { recovery },
      { headers: { "cache-control": "no-store" } },
    );
  }
  const valid = timingSafeEqual(
    hash(pass, u?.salt || "fallback"),
    Buffer.from(u?.hash || "0".repeat(128), "hex"),
  );
  if (
    !valid ||
    !u ||
    (u.role === "command" && (b.code !== code || !b.admin)) ||
    (u.role !== "command" && b.admin)
  )
    return json(
      { error: "Check your credentials, role and security code." },
      403,
    );
  const token = secret(),
    seconds = b.remember ? 604800 : 28800;
  db.prepare("INSERT INTO tokens VALUES(?,?,?)").run(
    digest(token),
    email,
    now + seconds * 1000,
  );
  limit.delete(email);
  return Response.json({ ok: true }, { headers: set(token, seconds) });
}
export async function handle(req) {
  const path = new URL(req.url, "http://localhost").pathname;
  if (!path.startsWith("/api/")) {
    const file = path === "/" ? "index.html" : path.slice(1);
    if (
      !existsSync("web/" + file) ||
      !/^[\w.-]+\.(html|css|js|webp|woff2|txt)$/.test(file)
    )
      return new Response("Missing", { status: 404 });
    const content =
      file === "index.html"
        ? readFileSync("web/index.html", "utf8").replace(
            '<script defer src="app.js">',
            '<script type="module" src="app.js">',
          )
        : readFileSync("web/" + (file === "account.js" ? "offline.js" : file));
    return new Response(content, {
      headers: {
        "content-type": {
          js: "text/javascript",
          html: "text/html; charset=utf-8",
          css: "text/css",
          webp: "image/webp",
          woff2: "font/woff2",
          txt: "text/plain",
        }[file.split(".").at(-1)],
      },
    });
  }
  let body = "";
  for await (const part of req) {
    body += part;
    if (body.length > 8192) return json({}, 413);
  }
  const token =
    req.headers.cookie?.match(/(?:^|; *)fireline=([a-f0-9]+)/)?.[1] || "";
  if (
    req.method === "POST" &&
    (req.headers["x-fireline"] !== "1" ||
      req.headers["sec-fetch-site"] === "cross-site")
  )
    return json({}, 403);
  if (
    req.method === "POST" &&
    ["/api/login", "/api/register", "/api/recover", "/api/logout"].includes(
      path,
    )
  )
    return auth(req, path, token, body);
  const u = db
    .prepare(
      "SELECT users.* FROM tokens JOIN users ON users.email=tokens.email WHERE token=? AND expires>?",
    )
    .get(digest(token), Date.now());
  if (!u) return json({ signed: false }, path === "/api/me" ? 200 : 401);
  const r = await service(
    new Request("http://localhost" + req.url, {
      method: req.method,
      headers: req.headers,
      body: body || undefined,
    }),
    adapter,
    { id: u.email, role: u.role },
    process.env.FIRMS_MAP_KEY,
  );
  if (path === "/api/me")
    return json({ ...(await r.json()), signed: true, display: u.name });
  return r;
}
if (!testing)
  createServer(async (req, res) => {
    try {
      const r = await handle(req);
      res.writeHead(r.status, Object.fromEntries(r.headers));
      res.end(Buffer.from(await r.arrayBuffer()));
    } catch (e) {
      console.error(e.message);
      res.writeHead(500);
      res.end('{"error":"Unable to process request"}');
    }
  })
    .on("error", (error) => {
      console.error(
        error.code === "EADDRINUSE"
          ? "Port is already in use. Stop the other server or change PORT."
          : error.message,
      );
      process.exitCode = 1;
    })
    .listen(Number(process.env.PORT || 3001), "127.0.0.1", function () {
      const url = "http://127.0.0.1:" + this.address().port;
      console.log("THE FIRELINE at " + url);
      if (process.platform === "win32" && process.argv.includes("--open")) {
        import("node:child_process").then(({ execFile }) =>
          execFile(
            "rundll32.exe",
            ["url.dll,FileProtocolHandler", url],
            (err) => {
              if (err) console.log("Open " + url + " in your browser.");
            },
          ),
        );
      }
    });

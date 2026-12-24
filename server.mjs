import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { build } from "esbuild";
import { connect } from "./backend/cloud.js";
import { json, service } from "./backend/api.js";
import { pathToFileURL } from "node:url";
export async function start({ emulate = false, port } = {}) {
  const cloud = connect(emulate);
  const bundle = await build({
    entryPoints: ["web/app.js"],
    bundle: true,
    format: "iife",
    platform: "browser",
    write: false,
    target: "es2022",
    legalComments: "inline",
    minify: true,
  });
  const types = {
    html: "text/html; charset=utf-8",
    js: "text/javascript",
    css: "text/css",
    webp: "image/webp",
    woff2: "font/woff2",
    txt: "text/plain",
  };
  async function handle(req) {
    const { pathname: path, search } = new URL(req.url, "http://localhost");
    if (
      req.headers.host !== "localhost:" + server.address().port &&
      req.headers.host !== "127.0.0.1:" + server.address().port
    )
      return json({}, 403);
    if (
      req.headers["sec-fetch-site"] === "cross-site" &&
      req.headers["sec-fetch-mode"] !== "navigate"
    )
      return json({}, 403);
    if (!path.startsWith("/api/")) {
      if (req.method !== "GET" && req.method !== "HEAD") return json({}, 405);
      const file = path === "/" ? "index.html" : path.slice(1);
      if (
        !/^[\w.-]+\.(html|js|css|webp|woff2|txt)$/.test(file) ||
        !existsSync("web/" + file)
      )
        return new Response("Missing", { status: 404 });
      return new Response(
        file === "app.js"
          ? bundle.outputFiles[0].contents
          : readFileSync("web/" + file),
        { headers: { "content-type": types[file.split(".").at(-1)] } },
      );
    }
    if (path === "/api/config" && req.method === "GET")
      return json(cloud.config);
    let identity;
    try {
      identity = await cloud.identify(req.headers.authorization);
    } catch (e) {
      if (
        ![
          "auth/id-token-revoked",
          "auth/id-token-expired",
          "auth/argument-error",
          "auth/invalid-id-token",
          "auth/user-disabled",
          "auth/user-not-found",
          "auth/invalid-argument",
        ].includes(e.code)
      )
        throw e;
    }
    if (!identity) return json({ error: "Please sign in again." }, 401);
    if (!["GET", "POST"].includes(req.method)) return json({}, 405);
    let body = "";
    if (req.method === "POST") {
      req.setEncoding("utf8");
      for await (const part of req) {
        body += part;
        if (body.length > 8192) return json({}, 413);
      }
    }
    const request = new Request("http://localhost" + path + search, {
      method: req.method,
      headers: { "x-fireline": req.headers["x-fireline"] || "" },
      body: body || undefined,
    });
    return service(request, cloud.store, identity, process.env.FIRMS_MAP_KEY);
  }
  const server = createServer(async (req, res) => {
    try {
      const r = await handle(req);
      res.writeHead(r.status, {
        "cache-control": "no-store",
        "x-frame-options": "DENY",
        "x-content-type-options": "nosniff",
        "referrer-policy": "no-referrer",
        ...Object.fromEntries(r.headers),
      });
      res.end(Buffer.from(await r.arrayBuffer()));
    } catch (e) {
      console.error("Request failed:", e.code || e.name);
      res.writeHead(503, {
        "content-type": "application/json",
        "cache-control": "no-store",
      });
      res.end(
        JSON.stringify({
          error:
            "Workspace unavailable. Check the server connection and Firebase settings.",
        }),
      );
    }
  });
  await new Promise((ok, fail) =>
    server
      .once("error", fail)
      .listen(port ?? Number(process.env.PORT || 3000), "127.0.0.1", ok),
  );
  const url = "http://127.0.0.1:" + server.address().port;
  return {
    url,
    cloud,
    async close() {
      await new Promise((done) => server.close(done));
      await cloud.close();
    },
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const emulate = process.argv.includes("--emulator");
    const { url } = await start({ emulate });
    console.log(
      "THE FIRELINE · " + (emulate ? "Emulators" : "Firebase") + " · " + url,
    );
    if (process.platform === "win32" && process.argv.includes("--open")) {
      const { execFile } = await import("node:child_process");
      execFile("rundll32.exe", ["url.dll,FileProtocolHandler", url], (err) => {
        if (err) console.log("Open " + url + " in your browser.");
      });
    }
  } catch (e) {
    console.error(
      e.code === "EADDRINUSE"
        ? "Port in use. Stop the other server or change PORT."
        : e.message,
    );
    process.exit(1);
  }
}

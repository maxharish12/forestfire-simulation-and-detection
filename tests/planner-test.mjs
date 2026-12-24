import assert from "node:assert/strict";
import {
  initial,
  advance,
  defaults,
  config,
  evaluate,
  dist,
} from "../backend/engine.js";
import { ensemble } from "../backend/ensemble.js";
import { issue } from "../backend/api.js";
import { readFileSync } from "node:fs";
import { Readable } from "node:stream";
import { randomUUID } from "node:crypto";
const r = initial(),
  f = r.frames[0];
const before = structuredClone(f);
const a = ensemble(f, r.c).snapshot;
assert.deepEqual(a, ensemble(f, r.c).snapshot);
assert.deepEqual(f, before);
assert(a.high >= a.low);
for (const [id, [reach, through, flow]] of Object.entries(a.counts)) {
  assert.equal(f.grid[id], "0");
  assert(reach > 0 && reach <= 100 && through <= reach && through <= flow);
}
// Compare one forecast's full distribution to 100 independent no-crew runs
// using the ordinary simulation engine with identical initial ages and draws.
const hist = {},
  cache = new Map();
for (let k = 0; k < 100; k++) {
  const one = initial(
    { ...defaults, seed: (defaults.seed + Math.imul(k + 1, 0x9e3779b1)) >>> 0 },
    false,
  );
  for (let i = 0; i < 12; i++) advance(one, cache);
  const grid = one.frames.at(-1).grid;
  for (let j = 0; j < 4096; j++)
    if (f.grid[j] === "0" && "12".includes(grid[j]))
      hist[j] = (hist[j] || 0) + 1;
}
assert.deepEqual(
  hist,
  Object.fromEntries(Object.entries(a.counts).map(([k, v]) => [k, v[0]])),
);
console.log(
  "PASS every heatmap cell agrees with 100 independent full-engine runs.",
);
issue(r, { action: "adaptive" }, "operator");
assert(f.outlook.impact && f.units.some((u) => u.plan && u.plan.flow > 0));
const oldTargets = f.units.map((u) => u.target);
issue(r, { action: "wind", speed: 12, bearing: 270 }, "operator");
assert.equal(f.outlook.bearing, 270);
assert.notDeepEqual(
  f.units.map((u) => u.target),
  oldTargets,
);
assert.equal(f.grid, before.grid);
const original = structuredClone(f);
for (let i = 1; i <= 18; i++) {
  const prev = r.frames.at(-1);
  issue(r, { action: "step" }, "operator");
  const x = r.frames[i];
  if (i % 3 === 0) assert.equal(x.outlook.at, i);
  const targets = x.units.filter((u) => u.target != null).map((u) => u.target);
  assert.equal(targets.length, new Set(targets).size);
  for (const j of targets) assert.equal(x.grid[j], "0");
  x.units.forEach((u, j) => assert(u.travel - prev.units[j].travel <= 350.001));
}
assert.deepEqual(r.frames[0], original);
assert(JSON.stringify(r).length < 1800000);
const manual = initial(),
  m = manual.frames[0];
const j = Number(Object.keys(m.risk)[0]);
issue(
  manual,
  { action: "dispatch", unit: m.units[0].id, target: j },
  "command",
);
issue(manual, { action: "adaptive" }, "operator");
assert(m.units[0].manual && m.units[0].target === j);
const clear = issue(initial(), { action: "clear" }, "operator");
assert.deepEqual(ensemble(clear.frames[0], clear.c).snapshot.counts, {});
const wind = initial();
issue(wind, { action: "adaptive" }, "operator");
for (let i = 0; i < 18; i++) {
  if (i === 4)
    issue(wind, { action: "wind", speed: 9, bearing: 10 }, "operator");
  issue(wind, { action: "step" }, "operator");
}
issue(wind, { action: "compare" }, "operator");
assert.equal(wind.comparison.opt.grid, wind.frames.at(-1).grid);
assert.equal(wind.comparison.base.grid, wind.frames.at(-1).base);
console.log(
  "PASS wind, replanning, forecast bounds, replay, manual orders, crew travel and matched comparison.",
);
process.env.FIRELINE_DB = ":memory:";
process.env.FIRELINE_TEST = "1";
const { handle } = await import("../local.mjs");
let cookie = "";
async function req(path, data, status = 200) {
  const message = Readable.from(data ? [JSON.stringify(data)] : []);
  Object.assign(message, {
    url: path,
    method: data ? "POST" : "GET",
    headers: { "x-fireline": "1", cookie },
  });
  const response = await handle(message);
  assert.equal(response.status, status, path);
  if (response.headers.has("set-cookie"))
    cookie = response.headers.get("set-cookie").split(";")[0];
  return path.startsWith("/api/") ? response.json() : response.text();
}
assert((await req("/")).includes('type="module" src="app.js"'));
assert(
  (await req("/account.js")).includes("local = true") ||
    (await req("/account.js")).includes("local=true"),
);
const account = {
  email: "offline@example.invalid",
  name: "Operator",
  password: randomUUID(),
};
await req("/api/register", account);
await req("/api/login", account);
await req("/api/command", { version: 0, action: "join", name: "Operator" });
const planned = await req("/api/command", { version: 1, action: "adaptive" });
assert(planned.run.frames[0].outlook.impact);
await req(
  "/api/command",
  { version: 1, action: "wind", bearing: 45, speed: 4 },
  409,
);
await req("/api/logout", {});
await req("/api/state", null, 401);
console.log(
  "PASS standalone launch assets, local accounts and saved plans without Firebase.",
);

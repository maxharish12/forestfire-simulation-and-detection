import { makeTransport } from "../web/embers.js";
import {
  ensemble,
  proposals,
  cadence,
  routeTicks,
  horizon,
} from "./ensemble.js";
import {
  N,
  around,
  dist,
  draw,
  terrain,
  row,
  col,
  threshold,
  limit,
  config,
  defaults,
  frontier,
  ensure,
} from "./spread.js";
export * from "./spread.js";
const { cells } = terrain;
const names = ["ALPHA", "BRAVO", "CHARLIE", "DELTA", "ECHO", "FOXTROT"];
function agents(origin) {
  return names.map((n, i) => {
    const a = (i * Math.PI) / 3,
      clamp = (x) => Math.min(63, Math.max(0, Math.round(x)));
    let pos =
      64 * clamp(row(origin) + 7 * Math.cos(a)) +
      clamp(col(origin) + 7 * Math.sin(a));
    if (dist(pos, origin) < 400) pos = (origin + 7 + i * 3) % N;
    return {
      id: "UNIT-" + n + "-0" + (i + 1),
      pos,
      track: [pos],
      target: null,
      status: "AVAILABLE",
      cap: 100,
      travel: 0,
      cool: 0,
      actions: 0,
    };
  });
}
function event(run, f, u, type, target, summary) {
  run.events.push({
    id: run.events.length + 1,
    t: f.t,
    unit: u?.id || "Perimeter",
    type,
    target,
    travel: u ? Math.round(dist(u.pos, target)) : 0,
    cap: u?.cap,
    summary,
    ack: false,
  });
}
export function initial(c = defaults, auto = true) {
  const g = Array(N).fill("0");
  for (const i of [
    c.origin,
    ...around[c.origin].filter((j) => dist(c.origin, j) === 100),
  ])
    if (cells[i][2] > 0) g[i] = "1";
  const grid = g.join(""),
    risk = frontier(grid, c).risk;
  const f = {
    grid,
    risk,
    t: 0,
    units: agents(c.origin),
    base: grid,
    age: {},
    bAge: {},
  };
  return { c, auto, events: [], alerts: [], frames: [f], running: false };
}
export const priority = (f, j) => 0.65 * f.risk[j] + 0.35 * cells[j][4];
function assign(r, f, u, j, manual = false) {
  u.target = j;
  u.status = "MOVING";
  u.manual = manual;
  delete u.plan;
  event(
    r,
    f,
    u,
    f.risk[j] >= threshold ? "CRITICAL" : "DISPATCH",
    j,
    (manual ? "Manual dispatch" : "Perimeter assignment") +
      " · spread score " +
      f.risk[j].toFixed(3) +
      " · vulnerability " +
      cells[j][4].toFixed(2),
  );
}
export function allocate(r, f, manual) {
  const reserved = new Set();
  if (manual) {
    let u = f.units.find((x) => x.id === manual.unit),
      j = manual.target;
    ensure(
      u &&
        !u.cool &&
        Number.isInteger(j) &&
        f.risk[j] != null &&
        !f.units.some((v) => v !== u && v.target === j),
      "Select a ready unit and an unassigned perimeter cell.",
    );
    assign(r, f, u, j, true);
    return;
  }
  for (const u of f.units) {
    if (u.cool) continue;
    if (
      u.target != null &&
      (f.risk[u.target] != null ||
        (r.adaptive && u.plan && f.grid[u.target] === "0"))
    ) {
      reserved.add(u.target);
      continue;
    }
    u.target = null;
    u.manual = false;
    u.status = "AVAILABLE";
  }
  if (!r.auto) return;
  const targets = Object.keys(f.risk).map(Number);
  for (const u of f.units)
    if (!u.cool && u.target === null) {
      let best = -Infinity,
        j = null;
      for (const k of targets)
        if (!reserved.has(k)) {
          const s = priority(f, k) - dist(u.pos, k) / 4500;
          if (s > best) {
            best = s;
            j = k;
          }
        }
      if (j != null) {
        assign(r, f, u, j);
        reserved.add(j);
      }
    }
}
function move(r, f, g) {
  for (const u of f.units) {
    if (u.cool) {
      u.cool--;
      u.cap = 100;
      u.status = "AVAILABLE";
      continue;
    }
    if (u.target == null) continue;
    let budget = 350;
    while (u.pos !== u.target) {
      const next = around[u.pos]
        .filter(
          (j) => g[j] !== "1" && dist(j, u.target) < dist(u.pos, u.target),
        )
        .sort((a, b) => dist(a, u.target) - dist(b, u.target))[0];
      if (next === undefined || dist(next, u.pos) > budget) break;
      let d = dist(next, u.pos);
      u.travel += d;
      budget -= d;
      u.pos = next;
      u.track.push(next);
    }
    if (u.pos !== u.target) continue;
    g[u.pos] = "3";
    u.actions++;
    u.cap -= 20;
    u.target = null;
    u.status = "CONTAINING";
    event(
      r,
      f,
      u,
      "CONTAINED",
      u.pos,
      "Firebreak completed before the front arrived.",
    );
    if (u.cap < 65) {
      u.cool = 1;
      u.status = "COOLDOWN";
      event(r, f, u, "COOLDOWN", u.pos, "Recovery for one 10-minute interval.");
    }
  }
}
function burn(g, ages, c, t, edges) {
  const next = {},
    out = g.slice();
  for (let i = 0; i < N; i++)
    if (g[i] === "1") {
      let age = (ages[i] || 0) + 1;
      if (age >= 2 + Math.round(2 * cells[i][2])) out[i] = "2";
      else next[i] = age;
    }
  for (const [i, j, , p] of edges)
    if (g[j] === "0" && draw(c.seed, t, i, j) < p) out[j] = "1";
  const spots = [];
  if (c.spotting) {
    const emit = makeTransport(c, cells);
    for (let i = 0; i < N; i++)
      if (g[i] === "1")
        emit(i, t, c.seed, (j, lit) => {
          if (lit && out[j] === "0") {
            out[j] = "1";
            spots.push([i, j]);
          }
        });
  }
  return [out.join(""), next, spots];
}
export function forecast(
  r,
  cache = new Map(),
  reason = "Updated forecast",
  measure = true,
) {
  const f = r.frames.at(-1);
  const result = ensemble(f, r.c, cache);
  f.outlook = result.snapshot;
  f.outlook.reason = reason;
  f.planAt = f.t;
  if (!r.adaptive || !r.auto || f.t >= limit) return;
  for (const u of f.units) {
    if (u.manual && u.target != null && f.risk[u.target] != null) continue;
    u.manual = false;
    if (!u.cool) {
      u.target = null;
      u.status = "AVAILABLE";
      delete u.plan;
    }
  }
  const plan = proposals(f, result);
  for (const { u, j, eta, reach, carry, flow, remaining, score } of plan) {
    u.target = j;
    u.status = "MOVING";
    const why = carry
      ? carry + " of 100 runs spread through this spot."
      : reach + " of 100 runs reached this spot.";
    u.plan = {
      why,
      reach,
      carry,
      flow,
      remaining,
      eta,
      priority: Math.round(score * 100),
      at: f.t,
    };
    event(
      r,
      f,
      u,
      reach >= 60 ? "CRITICAL" : "DISPATCH",
      j,
      why + " Estimated arrival in " + eta * 10 + " min. " + reason + ".",
    );
    r.events.at(-1).adaptive = true;
  }
  if (measure && plan.length) {
    const line = f.units
      .filter((u) => u.target != null)
      .map((u) => [u.target, routeTicks(u.pos, u.target, f.grid)])
      .filter(([, t]) => t <= horizon);
    f.outlook.impact = result.measure(line);
  }
}
export function changeWind(r, b) {
  const c = config({ ...r.c, speed: b.speed, bearing: b.bearing });
  const f = r.frames.at(-1);
  ensure(f.t < limit, "Start another run to change the wind.");
  r.original ??= { ...r.c };
  r.c = c;
  r.shifts ??= {};
  r.shifts[f.t] = { speed: c.speed, bearing: c.bearing };
  f.wind = r.shifts[f.t];
  f.risk = frontier(f.grid, c).risk;
  delete r.comparison;
  forecast(r, new Map(), "Wind changed");
}
export function advance(r, cache = new Map(), measure = true) {
  let old = r.frames.at(-1);
  ensure(old.t < limit, "End of scenario.");
  let f = { ...old, units: structuredClone(old.units), t: old.t + 1 };
  delete f.outlook;
  allocate(r, f);
  const g = [...old.grid];
  move(r, f, g);
  const a = frontier(g, r.c, cache),
    b = frontier(old.base, r.c, cache);
  [f.grid, f.age, f.spots] = burn(g, f.age, r.c, f.t, a.edges);
  if (!f.spots.length) delete f.spots;
  [f.base, f.bAge] = burn([...old.base], f.bAge, r.c, f.t, b.edges);
  f.risk = frontier(f.grid, r.c, cache).risk;
  for (const u of f.units)
    if (
      u.target != null &&
      (f.grid[u.target] !== "0" ||
        !f.grid.includes("1") ||
        ((!r.adaptive || u.manual) && f.risk[u.target] == null))
    ) {
      u.target = null;
      u.status = "AVAILABLE";
    }
  for (const u of f.units)
    if (u.target == null) {
      u.manual = false;
      delete u.plan;
    }
  r.frames.push(f);
  if (
    (r.adaptive || r.outlookOn) &&
    (f.t - (f.planAt ?? -cadence) >= cadence ||
      !f.grid.includes("1") ||
      f.t === limit)
  )
    forecast(r, cache, "Scheduled review", measure);
  if (f.t === limit) r.running = false;
}
export function evaluate(c, adaptive = false, shifts = {}) {
  const r = initial(c),
    cache = new Map();
  r.adaptive = adaptive;
  let standard;
  if (adaptive) standard = initial(c);
  while (r.frames.length <= limit) {
    const step = r.frames.length - 1;
    if (shifts[step]) {
      cache.clear();
      r.c = config({ ...r.c, ...shifts[step] });
      r.frames.at(-1).risk = frontier(r.frames.at(-1).grid, r.c, cache).risk;
      if (standard) {
        standard.c = r.c;
        standard.frames.at(-1).risk = r.frames.at(-1).risk;
      }
    }
    if (adaptive && (step === 0 || shifts[step]))
      forecast(r, cache, "Comparison", false);
    if (standard) advance(standard, cache);
    advance(r, cache, false);
  }
  const end = r.frames.at(-1);
  const stats = (k) => ({
    grid: end[k],
    area: r.frames.map((f) => f[k].replace(/[03]/g, "").length),
    time: r.frames.find((f) => !f[k].includes("1"))?.t ?? null,
  });
  return {
    ...(standard
      ? {
          standardArea: standard.frames.at(-1).grid.replace(/[03]/g, "").length,
          adaptive: true,
        }
      : {}),
    base: stats("base"),
    opt: stats("grid"),
    distance: Math.round(end.units.reduce((a, u) => a + u.travel, 0)),
    used: end.units.filter((u) => u.travel || u.actions).length,
    actions: end.units.reduce((a, u) => a + u.actions, 0),
  };
}

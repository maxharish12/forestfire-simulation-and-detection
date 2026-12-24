import { makeTransport, trialSeed } from "../web/embers.js";
// Forecasts keep prior firebreaks and the current age of every active cell.
// Each sample shares its edge draws with that sample's proposed-line replay.
import { N, around, dist, draw, edge, terrain } from "./spread.js";
const { cells } = terrain;
export const samples = 100,
  horizon = 12,
  cadence = 3;
const life = cells.map((x) => 2 + Math.round(2 * x[2]));

export function ensemble(f, c, cache = new Map()) {
  const emit = c.spotting && makeTransport(c, cells);
  const starts = [],
    blank = Uint8Array.from(f.grid, Number);
  for (let i = 0; i < N; i++) if (blank[i] === 1) starts.push(i);
  const counts = {},
    arrivals = new Map(),
    area = [];
  const adjacency = [];
  const outgoing = (i) =>
    (adjacency[i] ??= around[i]
      .filter((j) => blank[j] === 0 && cells[j][2] > 0)
      .map((j) => edge(i, j, c, cache)));
  const parent = new Int32Array(N),
    children = new Int32Array(N);
  function simulate(k, line, record) {
    const seed = trialSeed(c.seed, k);
    const g = blank.slice(),
      born = new Int16Array(N),
      hits = [];
    let front = starts.slice();
    for (const i of front) born[i] = -(f.age[i] || 0);
    for (let t = 1; t <= horizon && front.length; t++) {
      if (line)
        for (const [j, eta] of line) if (eta === t && g[j] === 0) g[j] = 3;
      const next = [];
      function ignite(i, j) {
        g[j] = 1;
        born[j] = t;
        next.push(j);
        hits.push(j);
        if (record) {
          parent[j] = i;
          children[j] = 0;
          const stats = (counts[j] ??= [0, 0, 0]);
          stats[0]++;
          if (!arrivals.has(j)) arrivals.set(j, new Uint8Array(horizon + 1));
          arrivals.get(j)[t]++;
        }
      }
      // Fire lit at t starts spreading only at t+1. First successful incoming
      // edge claims the ignition, so a downstream path is never counted twice.
      for (const i of front) {
        for (const [, j, , p] of outgoing(i)) {
          if (g[j] !== 0 || draw(seed, f.t + t, i, j) >= p) continue;
          ignite(i, j);
        }
        if (t - born[i] < life[i]) next.push(i);
        else g[i] = 2;
      }
      if (emit)
        for (const i of front)
          emit(i, f.t + t, seed, (j, lit) => {
            if (lit && g[j] === 0) ignite(i, j);
          });
      front = next;
    }
    if (record)
      for (let n = hits.length - 1; n >= 0; n--) {
        const i = hits[n],
          p = parent[i];
        if (children[i]) {
          counts[i][1]++; // trials with onward spread
          counts[i][2] += children[i]; // downstream ignition paths through this cell
        }
        if (blank[p] === 0) children[p] += 1 + children[i];
      }
    return hits.length;
  }
  for (let k = 0; k < samples; k++) area.push(simulate(k, null, true));
  const ordered = area.slice().sort((a, b) => a - b);
  const mean = (a) => +(a.reduce((x, y) => x + y, 0) / samples).toFixed(1);
  const snapshot = {
    at: f.t,
    counts,
    mean: mean(area),
    low: ordered[9],
    high: ordered[89],
    speed: c.speed,
    bearing: c.bearing,
  };
  function measure(line) {
    const after = area.map((_, k) => simulate(k, line, false));
    return {
      withLine: mean(after),
      difference: mean(area.map((n, k) => n - after[k])),
      better: area.filter((n, k) => after[k] < n).length,
      worse: area.filter((n, k) => after[k] > n).length,
    };
  }
  return { snapshot, arrivals, measure };
}

// Same eight-way greedy moves and 350 m budget as crew playback. A blocked
// route gets no assignment. The ETA assumes today's burning cells stay blocked.
export function routeTicks(pos, target, grid) {
  for (let tick = 1; tick <= horizon; tick++) {
    let budget = 350;
    while (pos !== target) {
      let best = pos;
      for (const j of around[pos])
        if (grid[j] !== "1" && dist(j, target) < dist(best, target)) best = j;
      if (best === pos) return Infinity;
      const delta = dist(pos, best);
      if (delta > budget) break;
      budget -= delta;
      pos = best;
    }
    if (pos === target) return tick;
  }
  return Infinity;
}
export function proposals(f, result) {
  const { snapshot, arrivals } = result;
  const blocked = new Set(
    f.units.filter((u) => u.manual && u.target != null).map((u) => u.target),
  );
  const pairs = [];
  for (const [j, times] of arrivals) {
    if (blocked.has(j)) continue;
    const [reach, carry, flow] = snapshot.counts[j];
    const value =
      (0.45 * carry) / 100 +
      (0.25 * flow) / (flow + 300) +
      (0.2 * reach) / 100 +
      (0.1 * cells[j][4] * reach) / 100;
    for (const u of f.units) {
      if (u.cool || u.manual || Math.ceil(dist(u.pos, j) / 350) > horizon)
        continue;
      const eta = routeTicks(u.pos, j, f.grid);
      if (!Number.isFinite(eta)) continue;
      let remaining = reach;
      for (let i = 1; i < eta; i++) remaining -= times[i];
      if (!remaining) continue;
      const score = (value * (remaining / reach)) / (1 + 0.12 * (eta - 1));
      pairs.push({ u, j, eta, score, reach, carry, flow, remaining });
    }
  }
  pairs.sort((a, b) => b.score - a.score || a.eta - b.eta || a.j - b.j);
  const picked = new Set(),
    plan = [];
  for (const p of pairs) {
    if (blocked.has(p.j) || picked.has(p.u)) continue;
    blocked.add(p.j);
    picked.add(p.u);
    plan.push(p);
  }
  return plan;
}

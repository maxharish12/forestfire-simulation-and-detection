import assert from "node:assert/strict";
import {
  terrain,
  defaults,
  initial,
  config,
  advance,
  dist,
} from "../backend/engine.js";
import { ensemble, samples, horizon } from "../backend/ensemble.js";
import { emberForecast, trials, trialSeed } from "../web/embers.js";
import { issue } from "../backend/api.js";
const { cells } = terrain,
  c = config({ spotting: true }),
  frame = initial().frames[0];
assert.deepEqual(config({ spotting: false }), defaults);
assert.throws(() => config({ spotting: "false" }));
const original = structuredClone(frame);
const east = emberForecast(frame, c, cells);
assert.deepEqual(emberForecast(frame, c, cells), east);
assert.deepEqual(frame, original);
assert.equal(east.peak, 1956);
assert.equal(east.landing[east.peak], 98);
assert.equal(east.ignition[east.peak], 19);
for (let j = 0; j < 4096; j++) {
  assert(east.ignition[j] <= east.landing[j] && east.landing[j] <= trials);
  if (east.landing[j]) assert(dist(east.source[j], j) >= 200);
}
const wet = emberForecast(frame, { ...c, humidity: 100 }, cells);
assert.deepEqual(east.landing, wet.landing);
assert(!wet.ignition.some(Boolean));
assert.equal(emberForecast(frame, { ...c, speed: 0 }, cells).peak, -1);
assert.equal(
  emberForecast({ ...frame, grid: "0".repeat(4096) }, c, cells).peak,
  -1,
);
const flat = Array(4096).fill([0, 0, 1, 0, 0]);
const single = (i) => ({
  grid: "0".repeat(i) + "1" + "0".repeat(4095 - i),
  t: 0,
});
for (const [bearing, offset] of [
  [0, -64],
  [90, 1],
  [180, 64],
  [270, -1],
]) {
  const f = emberForecast(single(c.origin), { ...c, bearing }, flat);
  assert(f.peak >= 0 && f.landing[c.origin + offset * 5] > 0);
  assert(
    f.landing.every(
      (n, j) =>
        !n ||
        (Math.abs(offset) === 1
          ? ((j % 64) - (c.origin % 64)) * offset > 0
          : (Math.floor(j / 64) - 30) * offset > 0),
    ),
  );
}
assert(!emberForecast(single(2047), c, flat).landing.some(Boolean));
const line = single(c.origin).grid.split("");
for (let j = 33; j < 4096; j += 64) line[j] = "3";
line[c.origin + 4] = "3";
const special = flat.slice();
special[c.origin + 5] = [0, 0, 0, 0, 0];
special[c.origin + 6] = [0, 0, 1, 1, 0];
const jumped = emberForecast({ t: 0, grid: line.join("") }, c, special);
for (let i = 4; i <= 6; i++) {
  assert(jumped.landing[c.origin + i] > 0);
  assert.equal(jumped.ignition[c.origin + i], 0);
}
assert(jumped.ignition[c.origin + 7] > 0);
console.log(
  "PASS repeatable ember probabilities, bearings, boundaries, firebreaks and moisture",
);
const run = issue(initial(), { action: "scenario", config: c }, "operator");
for (let i = 0; i < 3; i++) advance(run);
const last = run.frames.at(-1);
assert(last.spots.length > 0);
for (const [from, target] of last.spots) {
  assert.equal(run.frames[2].grid[from], "1");
  assert.equal(run.frames[2].grid[target], "0");
  assert.equal(last.grid[target], "1");
  assert(dist(from, target) >= 200);
}
issue(run, { action: "wind", speed: 0, bearing: 270 }, "operator");
assert(run.c.spotting);
advance(run);
assert(!run.frames.at(-1).spots);
assert.deepEqual(run.original, c);
assert.deepEqual(issue(run, { action: "reset" }, "operator").c, run.c);
console.log(
  "PASS scenario, replay, wind updates and reset retain the correct spot fires",
);
const { snapshot, measure } = ensemble(frame, c);
assert.equal(measure([]).difference, 0);
const counts = {},
  cache = new Map();
for (let k = 0; k < samples; k++) {
  const sample = initial({ ...c, seed: trialSeed(c.seed, k) }, false);
  for (let t = 0; t < horizon; t++) advance(sample, cache);
  const grid = sample.frames.at(-1).grid;
  for (let j = 0; j < grid.length; j++)
    if (frame.grid[j] === "0" && "12".includes(grid[j]))
      counts[j] = (counts[j] || 0) + 1;
}
assert.deepEqual(
  counts,
  Object.fromEntries(
    Object.entries(snapshot.counts).map(([id, v]) => [id, v[0]]),
  ),
);
console.log(
  "PASS ember-enabled two-hour forecast matches 100 independent engine runs",
);

// The illustrated README case uses spotting. Keep it separate from the 60 runs.
assert.deepEqual(snapshot.counts[1956].slice(0, 2), [100, 79]);
const demo = initial(c);
issue(demo, { action: "adaptive" }, "operator");
issue(demo, { action: "compare" }, "operator");
const { base, standardArea, opt } = demo.comparison;
assert.deepEqual(
  [base.area.at(-1), standardArea, opt.area.at(-1)],
  [507, 342, 268],
);
console.log(
  "PASS Ooty example with spot fires, 507 / 342 / 268 affected hectares",
);

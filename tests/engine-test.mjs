import assert from "node:assert/strict";
import {
  initial,
  advance,
  frontier,
  config,
  terrain,
  defaults,
  evaluate,
  predict,
  features,
} from "../backend/engine.js";
import { issue, parseWeather } from "../backend/api.js";
import check from "./fixtures/spread-scores.json" with { type: "json" };

const error = Math.max(...check.map(([x, y]) => Math.abs(predict(x) - y)));
console.log("Prediction checks", check.length, "max difference", error);
assert(error < 1e-12);
assert.equal(terrain.cells.length, 4096);
assert(terrain.cells.some((x) => x[1] > 0));
assert.equal(terrain.geo.routes.length, 5);
assert.equal(features(65, 66, defaults)[4], 100);
assert.equal(features(65, 130, defaults)[4], Math.sqrt(2) * 100);
assert.equal(features(65, 66, defaults)[3], 6);
assert.equal(features(66, 65, defaults)[3], -6);
assert.throws(() => config({ speed: -2 }));
const now = Date.now(),
  current = {
    temperature_2m: 13,
    relative_humidity_2m: 83,
    wind_speed_10m: 0.49,
    wind_direction_10m: 204,
    time: Math.floor(now / 1000),
  };
const current_units = {
  temperature_2m: "°C",
  relative_humidity_2m: "%",
  wind_speed_10m: "m/s",
  wind_direction_10m: "°",
  time: "unixtime",
};
const w = parseWeather({ current, current_units }, now);
assert.equal(w.bearing, 24);
assert.equal(w.humidity, 83);
assert.equal(config({ speed: w.speed }).speed, 0.49);
assert.throws(() =>
  parseWeather(
    { current, current_units: { ...current_units, wind_speed_10m: "km/h" } },
    now,
  ),
);
for (const bad of [
  { time: now / 1000 + 960 },
  { relative_humidity_2m: null },
  { wind_speed_10m: -1 },
  { wind_direction_10m: 361 },
])
  assert.throws(() =>
    parseWeather({ current: { ...current, ...bad }, current_units }, now),
  );
assert.throws(() => config({ origin: 4096 }));
let z = terrain.cells.findIndex((x) => !x[2]);
if (z === -1) {
  z = 1220;
  terrain.cells[z][2] = 0;
}
let test = Array(4096).fill("0");
test[z % 64 ? z - 1 : z + 1] = "1";
assert(!(z in frontier(test, defaults).risk));
for (const opt of [
  defaults,
  config({ origin: 0, speed: 0 }),
  config({ origin: 4095, humidity: 98 }),
  config({ origin: 987, bearing: 250, speed: 12, humidity: 25, seed: 200 }),
]) {
  const r = initial(opt, false),
    s = initial(opt, true),
    cache = new Map();
  assert.equal(r.frames[0].grid, s.frames[0].grid);
  for (let i = 1; i <= 18; i++) {
    advance(r, cache);
    advance(s, cache);
    const a = r.frames[i],
      b = s.frames[i],
      prev = s.frames[i - 1];
    assert.equal(a.base, a.grid);
    assert.equal(b.base, a.grid);
    assert.equal(b.grid.length, 4096);
    for (let j = 0; j < 4096; j++) {
      if ("23".includes(prev.grid[j])) assert.equal(prev.grid[j], b.grid[j]);
      if (b.risk[j] != null) assert.equal(b.grid[j], "0");
    }
    const targets = b.units
      .filter((u) => u.target != null)
      .map((u) => u.target);
    assert.equal(new Set(targets).size, targets.length);
    b.units.forEach((u, k) => {
      assert(u.travel - prev.units[k].travel <= 350.001);
      assert(u.cap >= 0 && u.cap <= 100);
    });
  }
  assert.throws(() => advance(s));
  console.log(
    "18-step pair",
    opt.origin,
    "affected",
    s.frames[18].base.replace(/[03]/g, "").length,
    s.frames[18].grid.replace(/[03]/g, "").length,
  );
}
const r = initial();
assert.throws(() => issue(r, { action: "dispatch" }, "operator"));
assert.throws(() => issue(r, { action: "alert" }, "operator"));
issue(r, { action: "optimize" }, "command");
assert.equal(r.frames[0].units.filter((x) => x.target !== null).length, 6);
issue(r, { action: "release" }, "command");
assert.equal(r.frames[0].units.filter((x) => x.target !== null).length, 0);
issue(
  r,
  {
    action: "dispatch",
    unit: r.frames[0].units[0].id,
    target: +Object.keys(r.frames[0].risk)[0],
  },
  "command",
);
issue(r, { action: "ack", id: "all" }, "command");
assert(r.events.every((e) => e.ack));
issue(
  r,
  {
    action: "alert",
    zone: "North",
    tier: "Practice",
    text: "Test",
    channels: "SMS",
  },
  "command",
);
assert.equal(r.alerts.length, 1);
console.log("Passed model, weather, allocation, alert and simulation checks.");

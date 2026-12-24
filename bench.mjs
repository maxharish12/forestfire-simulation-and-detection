import { config, evaluate } from "./backend/engine.js";
import assert from "node:assert/strict";
const cases = [
  [1952, 6, 90, 38, 42],
  [1300, 8, 0, 55, 17],
  [2345, 10, 180, 30, 88],
  [2784, 4, 315, 70, 123],
  [987, 12, 250, 25, 200],
  [2156, 7, 45, 45, 55],
];
const repeats = Number(process.argv[2] || 1);
assert(Number.isInteger(repeats) && repeats >= 1 && repeats <= 100);
let less = 0,
  same = 0,
  more = 0,
  perimeter = 0,
  adaptive = 0;
console.log(
  "origin,seed,no_crews_ha,perimeter_ha,adaptive_ha,adaptive_travel_m,adaptive_breaks",
);
for (let k = 0; k < repeats; k++)
  for (const [origin, speed, bearing, humidity, baseSeed] of cases) {
    const seed = baseSeed + k * 1000;
    const c = evaluate(
      config({ origin, speed, bearing, humidity, seed }),
      true,
    );
    const a = c.standardArea,
      b = c.opt.area.at(-1);
    console.log(
      [origin, seed, c.base.area.at(-1), a, b, c.distance, c.actions].join(","),
    );
    if (b < a) less++;
    else if (a === b) same++;
    else more++;
    perimeter += a;
    adaptive += b;
  }
console.error({ less, same, more, perimeter, adaptive });

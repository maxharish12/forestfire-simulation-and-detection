// Run from the repository root. CSV goes to stdout, the summary to stderr.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { config, evaluate } from "../backend/engine.js";

// Default followed by the five reference settings in docs/SCENARIOS.md.
// [start cell, wind m/s, direction of travel in degrees, humidity %, seed]
const cases = [
  [1952, 6, 90, 38, 42],
  [1300, 8, 0, 55, 17],
  [2345, 10, 180, 30, 88],
  [2784, 4, 315, 70, 123],
  [987, 12, 250, 25, 200],
  [2156, 7, 45, 45, 55],
];
const repeats = Number(process.argv[2] ?? 1);
const verify = process.argv[3] === "--verify";
assert(Number.isInteger(repeats) && repeats >= 1 && repeats <= 100);
if (verify) assert.equal(repeats, 10, "Use npm run benchmark:verify");

function metrics(strategy, result, crews) {
  return {
    [strategy + "_ha"]: result.area.at(-1),
    [strategy + "_burned_ha"]: result.grid.split("2").length - 1,
    // Blank means the fire was still active at the end of the trial.
    [strategy + "_out_min"]: result.time === null ? "" : result.time * 10,
    [strategy + "_travel_m"]: crews?.distance ?? 0,
    [strategy + "_breaks"]: crews?.actions ?? 0,
  };
}

const rows = [];
for (let k = 0; k < repeats; k++) {
  for (const [origin, speed, bearing, humidity, baseSeed] of cases) {
    const seed = baseSeed + k * 1000;
    const scenario = config({ origin, speed, bearing, humidity, seed });
    const perimeter = evaluate(scenario);
    const adaptive = evaluate(scenario, true);
    // The independent perimeter replay must agree with the dashboard comparison.
    assert.deepEqual(perimeter.base, adaptive.base);
    assert.equal(perimeter.opt.area.at(-1), adaptive.standardArea);
    rows.push({
      origin,
      seed,
      wind_m_s: speed,
      toward_deg: bearing,
      humidity_pct: humidity,
      ...metrics("no_crews", adaptive.base),
      ...metrics("perimeter", perimeter.opt, perimeter),
      ...metrics("adaptive", adaptive.opt, adaptive),
    });
  }
}

const lines = [
  Object.keys(rows[0]).join(","),
  ...rows.map((row) => Object.values(row).join(",")),
];
if (verify) {
  const expected = readFileSync(
    new URL("./results.csv", import.meta.url),
    "utf8",
  )
    .trimEnd()
    .split(/\r?\n/);
  assert.equal(lines.length, expected.length);
  lines.forEach((line, i) =>
    assert.equal(line, expected[i], "CSV mismatch at line " + (i + 1)),
  );
  console.error("Verified all " + rows.length + " matched cases.");
} else {
  console.log(lines.join("\n"));
}
const sum = (key) => rows.reduce((total, row) => total + row[key], 0);
const mean = (key) => (sum(key) / rows.length).toFixed(1);
for (const strategy of ["no_crews", "perimeter", "adaptive"]) {
  const out = rows.filter((row) => row[strategy + "_out_min"] !== "").length;
  console.error(strategy, {
    meanAffectedHa: mean(strategy + "_ha"),
    meanBurnedHa: mean(strategy + "_burned_ha"),
    meanTravelM: mean(strategy + "_travel_m"),
    meanBreaks: mean(strategy + "_breaks"),
    fireOut: out + "/" + rows.length,
  });
}
const diffs = rows.map((row) => row.adaptive_ha - row.perimeter_ha);
console.error("Adaptive vs perimeter, affected area", {
  less: diffs.filter((d) => d < 0).length,
  same: diffs.filter((d) => d === 0).length,
  more: diffs.filter((d) => d > 0).length,
  reductionPct: (100 * (1 - sum("adaptive_ha") / sum("perimeter_ha"))).toFixed(
    1,
  ),
});

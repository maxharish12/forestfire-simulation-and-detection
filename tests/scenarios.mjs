import assert from "node:assert/strict";
import { advance, config, initial, threshold } from "../backend/engine.js";

// Expected labels and totals are fixed regression references. Predictions come from engine.js.
// Each row contains the five inputs, three cell IDs in high/moderate/lower order,
// step-zero risk totals in the same order, and step-one burning/exposed/high totals.
const checks = [
  [1300, 8, 0, 55, 17, [1234, 1365, 1427], [8, 3, 5], [13, 24, 9]],
  [2345, 10, 180, 30, 88, [2473, 2408, 2218], [5, 5, 6], [7, 18, 5]],
  [2784, 4, 315, 70, 123, [2721, 2718, 2850], [1, 10, 5], [6, 16, 1]],
  [987, 12, 250, 25, 200, [921, 859, 1116], [5, 8, 3], [7, 21, 6]],
  [2156, 7, 45, 45, 55, [2094, 2154, 2218], [4, 9, 3], [8, 21, 4]],
];
const classify = (p) =>
  p == null
    ? "No estimate"
    : p >= threshold
      ? "High"
      : p >= 0.25
        ? "Moderate"
        : "Lower";
const labels = ["High", "Moderate", "Lower"];
for (const [
  i,
  [origin, speed, bearing, humidity, seed, ids, start, next],
] of checks.entries()) {
  const run = initial(config({ origin, speed, bearing, humidity, seed }), true);
  const scores = run.frames[0].risk;
  assert.deepEqual(
    ids.map((id) => classify(scores[id])),
    labels,
    "Scenario " + (i + 1) + " cell labels",
  );
  assert.deepEqual(
    labels.map(
      (label) =>
        Object.values(scores).filter((p) => classify(p) === label).length,
    ),
    start,
    "Initial risk counts",
  );
  advance(run);
  const frame = run.frames[1],
    risk = Object.values(frame.risk);
  assert.deepEqual(
    [
      frame.grid.split("1").length - 1,
      risk.length,
      risk.filter((p) => classify(p) === "High").length,
    ],
    next,
    "First step",
  );
  console.log(
    "PASS scenario",
    i + 1,
    ids
      .map(
        (id) =>
          "C" +
          String(id).padStart(4, "0") +
          " " +
          classify(scores[id]) +
          " " +
          scores[id].toFixed(4),
      )
      .join(" | "),
  );
}
console.log("All five scenarios passed.");

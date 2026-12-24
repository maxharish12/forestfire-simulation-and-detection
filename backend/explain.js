import { gunzipSync } from "node:zlib";
import encoded from "./branches.json" with { type: "json" };
import forest from "./trees.json" with { type: "json" };
import {
  around,
  features,
  modelFields,
  modelNodes,
  predict,
} from "./spread.js";

const [roots] = forest;
let fractions;
function branchFractions(nodes) {
  if (fractions) return fractions;
  const packed = gunzipSync(Buffer.from(encoded, "base64"));
  const result = new Float64Array(nodes.byteLength / 12);
  let offset = 0;
  for (let n = 0; n < result.length; n++) {
    if (nodes.getInt32(n * 12, true) < 0) continue;
    result[n] = packed.readDoubleLE(offset);
    if (!(result[n] > 0 && result[n] < 1)) throw Error("Invalid branch weight");
    offset += 8;
  }
  if (offset !== packed.length) throw Error("Unexpected branch weight count");
  fractions = result;
  return result;
}

// Five features make it practical to evaluate all 32 subsets exactly. For an
// unknown feature, average both children by their class-weighted training mass.
// A known feature follows the prediction path at every occurrence of a split.
export function explainScore(inputs) {
  const x = modelFields(inputs),
    nodes = modelNodes(),
    left = branchFractions(nodes);
  function visit(n, mask) {
    const code = nodes.getInt32(n * 12, true);
    const value = nodes.getFloat64(n * 12 + 4, true);
    if (code === -1) return value;
    const feature = code & 7,
      right = n + (code >> 3);
    if (mask & (1 << feature))
      return visit(x[feature] <= value ? n + 1 : right, mask);
    return left[n] * visit(n + 1, mask) + (1 - left[n]) * visit(right, mask);
  }
  const values = new Float64Array(32);
  for (let mask = 0; mask < 32; mask++) {
    for (const root of roots) values[mask] += visit(root, mask);
    values[mask] /= roots.length;
  }
  // |S|! (4-|S|)! / 5! for each subset excluding the feature.
  const weights = [1 / 5, 1 / 20, 1 / 30, 1 / 20, 1 / 5];
  const contributions = Array(5).fill(0);
  for (let mask = 0; mask < 31; mask++) {
    const size = mask.toString(2).replaceAll("0", "").length;
    for (let j = 0; j < 5; j++) {
      const bit = 1 << j;
      if (!(bit & mask))
        contributions[j] += weights[size] * (values[mask | bit] - values[mask]);
    }
  }
  return { baseline: values[0], score: values[31], contributions };
}

// Explain the same maximum incoming edge as frontier(). On ties the first
// (lowest cell number) wins. Re-evaluate every source for each alternative.
export function explainCell(run, step, cell) {
  const frame = run.frames[step];
  if (!frame || frame.grid[cell] !== "0" || frame.risk[cell] == null)
    return null;
  const sources = around[cell].filter((i) => frame.grid[i] === "1");
  if (!sources.length) return null;
  function best(speed, bearing) {
    let result;
    for (const source of sources) {
      const inputs = features(source, cell, { speed, bearing });
      const score = predict(inputs);
      if (!result || score > result.score) result = { source, score, inputs };
    }
    return result;
  }
  const { speed, bearing } = frame.wind ?? run.original ?? run.c;
  const current = best(speed, bearing);
  const shap = explainScore(current.inputs);
  if (Math.abs(shap.score - frame.risk[cell]) > 1e-10)
    throw Error("Explanation does not match the saved score");
  const speeds = [...new Set([speed, speed / 2, 0, Math.min(25, speed + 5)])];
  const bearings = [...new Set([bearing, 0, 45, 90, 135, 180, 225, 270, 315])];
  const comparisons = speeds.map((s) =>
    bearings.map((b) => {
      const { source, score } = best(s, b);
      return { source, score };
    }),
  );
  return {
    step,
    cell,
    source: current.source,
    inputs: current.inputs,
    ...shap,
    speeds,
    bearings,
    comparisons,
  };
}

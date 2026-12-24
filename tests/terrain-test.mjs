// Audit the numeric handoff CSV against the runtime grid without Python or a model load.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import cells from "../backend/terrain.json" with { type: "json" };

const csv = new URL(
  "../fireline_ml_handoff/terrain_64x64.csv",
  import.meta.url,
);
const [header, ...rows] = readFileSync(csv, "utf8").trimEnd().split(/\r?\n/);
assert.equal(
  header,
  "cell_id,x_m,y_m,row,col,elevation_m,slope_deg,fuel_density,moisture,vulnerability_index",
);
const unique = new Set(rows);
assert.equal(rows.length, 4186);
assert.equal(unique.size, 4096);
assert.equal(cells.length, 4096);

const seen = new Set();
for (const line of unique) {
  const [id, ...values] = line.split(",");
  assert.equal(values.length, 9, id);
  assert(
    values.every((v) => v.trim() && Number.isFinite(Number(v))),
    id,
  );
  const [x, y, row, col, elevation, slope, fuel, moisture, vulnerability] =
    values.map(Number);
  assert(
    [row, col].every((n) => Number.isInteger(n) && n >= 0 && n < 64),
    id,
  );
  const i = row * 64 + col;
  assert.equal(id, "C" + String(i).padStart(4, "0"));
  assert(!seen.has(i), "Conflicting rows for " + id);
  seen.add(i);
  assert.deepEqual([x, y], [col * 100, row * 100], id);
  assert.equal(slope, 0, "Review the source slope assumption for " + id);
  const [height, gradient, density, wetness, risk] = cells[i];
  // pandas and JavaScript can round the final decimal digit differently.
  assert(Math.abs(height - elevation) < 1e-9, id);
  assert(Math.abs(density - fuel) < 1e-12, id);
  assert(Math.abs(wetness - moisture) < 1e-12, id);
  assert(Math.abs(risk - vulnerability) < 1e-12, id);

  // Central differences in the interior and one-sided differences on the boundary.
  function derivative(position, stride) {
    const lo = position > 0 ? -1 : 0;
    const hi = position < 63 ? 1 : 0;
    return (
      (cells[i + hi * stride][0] - cells[i + lo * stride][0]) /
      ((hi - lo) * 100)
    );
  }
  const degrees =
    (Math.atan(Math.hypot(derivative(col, 1), derivative(row, 64))) * 180) /
    Math.PI;
  assert(Math.abs(gradient - degrees) <= 0.000501, "Slope mismatch for " + id);
}
console.log(
  "PASS 4,186 source rows, 90 exact duplicates and 4,096 terrain cells including derived slopes",
);

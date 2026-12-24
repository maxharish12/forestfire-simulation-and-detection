import forest from "./trees.json" with { type: "json" };
import cells from "./terrain.json" with { type: "json" };
import meta from "../fireline_ml_handoff/thresholds.json" with { type: "json" };
import geo from "./geo.json" with { type: "json" };
export const terrain = { cells, geo, meta };
const [roots, encoded] = forest;
let view;
export function modelFields(x) {
  const fields = x.map((a, i) =>
    Math.fround(
      a == null ? [0.55, 0.24, 0, 0, 100][i] : i === 1 && a === 0 ? 1e-6 : a,
    ),
  );
  if (!fields.every(Number.isFinite))
    throw Error("Invalid environmental input");
  return fields;
}
export function modelNodes() {
  view ??= new DataView(
    Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0)).buffer,
  );
  return view;
}
export function predict(x) {
  modelNodes();
  const fields = modelFields(x);
  let sum = 0;
  for (let i = 0; i < roots.length; i++) {
    let n = roots[i] * 12;
    for (;;) {
      const code = view.getInt32(n, true),
        v = view.getFloat64(n + 4, true);
      if (code === -1) {
        sum += v;
        break;
      }
      n += fields[code & 7] <= v ? 12 : 12 * (code >> 3);
    }
  }
  const p = sum / roots.length;
  if (!(p >= 0 && p <= 1)) throw Error("Invalid spread score");
  return p;
}
export const N = 4096,
  limit = 18,
  threshold = meta.operating_thresholds.validation_tuned_threshold;
export const col = (i) => i % 64,
  row = (i) => i >> 6,
  dist = (i, j) => Math.hypot(row(i) - row(j), col(i) - col(j)) * 100;
export const around = Array.from({ length: N }, (_, i) =>
  [-65, -64, -63, -1, 1, 63, 64, 65]
    .map((k) => i + k)
    .filter((j) => j >= 0 && j < N && Math.abs(col(j) - col(i)) <= 1),
);
export function ensure(ok, message) {
  if (!ok) throw new RangeError(message);
}
export const defaults = {
  origin: 30 * 64 + 32,
  speed: 6,
  bearing: 90,
  humidity: 38,
  seed: 42,
};
export function config(o = {}) {
  const c = {};
  for (const [k, max] of Object.entries({
    origin: 4095,
    speed: 25,
    bearing: 359,
    humidity: 100,
    seed: 999999,
  })) {
    const v = o[k] ?? defaults[k];
    ensure(
      (k === "speed" ? Number.isFinite(v) : Number.isInteger(v)) &&
        v >= 0 &&
        v <= max,
      "Check " + k,
    );
    c[k] = v;
  }
  if (o.spotting !== undefined) {
    ensure(typeof o.spotting === "boolean", "Check spot fire settings");
    if (o.spotting) c.spotting = true;
  }
  ensure(cells[c.origin][2] > 0, "Choose a location with vegetation");
  return c;
}
// Each edge at each simulation time has the same draw in both scenarios.
export function draw(seed, t, i, j) {
  let x =
    seed ^
    Math.imul(t, 0x94d049bb) ^
    Math.imul(i, 0x9e3779b1) ^
    Math.imul(j, 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}
export function features(i, j, c) {
  const [e, , fuel, moist] = cells[j],
    d = dist(i, j),
    angle = (c.bearing * Math.PI) / 180;
  const wind =
    (c.speed *
      ((col(j) - col(i)) * Math.sin(angle) -
        (row(j) - row(i)) * Math.cos(angle)) *
      100) /
    d;
  return [
    fuel,
    moist,
    (Math.atan2(e - cells[i][0], d) * 180) / Math.PI,
    wind,
    d,
  ];
}
export function edge(i, j, c, cache) {
  const id = i * N + j;
  if (!cache.has(id)) {
    const x = features(i, j, c),
      score = predict(x);
    // Bounded moisture, slope, wind and fuel modifiers. This is a scenario heuristic.
    const [fuel, moist, slope, wind, d] = x;
    const physics = Math.min(
      1,
      (fuel *
        (1 - moist) *
        (1 - c.humidity / 125) *
        Math.exp(0.065 * wind + 0.006 * slope) *
        100) /
        d,
    );
    const chance = Math.min(0.95, physics * (0.25 + score * 1.1));
    cache.set(id, [i, j, score, chance]);
  }
  return cache.get(id);
}
export function frontier(g, c, cache = new Map()) {
  const risk = {},
    edges = [];
  for (let i = 0; i < N; i++)
    if (g[i] === "1")
      for (const j of around[i]) {
        if (g[j] !== "0" || cells[j][2] <= 0) continue;
        const e = edge(i, j, c, cache);
        edges.push(e);
        risk[j] = Math.max(risk[j] || 0, e[2]);
      }
  return { risk, edges };
}

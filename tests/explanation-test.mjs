import assert from "node:assert/strict";
import {
  initial,
  config,
  changeWind,
  advance,
  frontier,
  features,
  around,
  predict,
} from "../backend/engine.js";
import { explainCell, explainScore } from "../backend/explain.js";
import { highestRisk } from "../web/insights.js";
import { service } from "../backend/api.js";
import { handle } from "../api/index.js";
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-10, a + " vs " + b);
const run = initial();
const first = run.frames[0],
  top = highestRisk(first, null);
assert.equal(top, 1954);
const primary = explainCell(run, 0, top);
assert.equal(primary.source, 1953);
near(primary.baseline, 0.4996251876444296);
near(primary.score, 0.7929545062805283);
[
  0.13535373460160982, 0.06893457545941266, -0.006939956295447159,
  0.0812703692214691, 0.01471059564905432,
].forEach((x, i) => near(primary.contributions[i], x));
assert.equal(explainCell(run, 0, run.c.origin), null);
assert.equal(explainCell(run, 0, 0), null);
assert.equal(explainCell(run, 4, top), null);
assert.equal(highestRisk({ risk: {} }, null), null);
const altRun = initial(config({ origin: 1300, speed: 8, bearing: 0 }));
const calm = initial(config({ speed: 0, bearing: 135 }));
let count = 0,
  switches = 0;
for (const example of [run, altRun, calm]) {
  const before = JSON.stringify(example);
  const f = example.frames[0];
  for (const id of Object.keys(f.risk).map(Number)) {
    const d = explainCell(example, 0, id);
    near(d.score, f.risk[id]);
    near(d.score, d.baseline + d.contributions.reduce((a, b) => a + b));
    near(d.baseline, primary.baseline);
    assert.equal(f.grid[d.source], "1");
    assert.deepEqual(d.inputs, features(d.source, id, example.c));
    assert.equal(d.comparisons[0][0].source, d.source);
    for (const [i, speed] of d.speeds.entries())
      for (const [j, bearing] of d.bearings.entries()) {
        const c = { ...example.c, speed, bearing };
        const projected = frontier(f.grid, c).risk[id];
        const alt = d.comparisons[i][j];
        near(projected, alt.score);
        assert(around[id].includes(alt.source));
        near(predict(features(alt.source, id, c)), alt.score);
        if (alt.source !== d.source) switches++;
        count++;
      }
  }
  assert.equal(before, JSON.stringify(example));
}
assert(switches > 0);
const edgeCase = [0.75, 0, -2, 6, 100];
near(predict(edgeCase), explainScore(edgeCase).score);
advance(run);
changeWind(run, { speed: 12, bearing: 233 });
advance(run);
assert.deepEqual(explainCell(run, 0, top), primary);
for (const step of [1, 2]) {
  const d = explainCell(run, step, highestRisk(run.frames[step], null));
  assert.equal(d.bearings[0], 233);
  assert.equal(d.speeds[0], 12);
  near(d.score, run.frames[step].risk[d.cell]);
}
const saved = JSON.stringify({ run });
const store = {
  read: async (uid) => {
    assert.equal(uid, "test");
    return { body: saved, version: 4 };
  },
};
const fetchExplanation = async (query, user = { id: "test" }) =>
  service(
    new Request("https://example.invalid/api/explain?" + query),
    store,
    user,
  );
for (const q of [
  "",
  "step=0&cell=4096",
  "step=-1&cell=2",
  "step=0&cell=bad",
  "cell=1954",
  "step=19&cell=1",
])
  assert.equal((await fetchExplanation(q)).status, 400);
assert.equal((await fetchExplanation("step=0&cell=1952")).status, 409);
assert.equal((await fetchExplanation("step=0&cell=1954", {})).status, 401);
const res = await fetchExplanation("step=0&cell=1954");
assert.equal(res.status, 200);
assert.deepEqual(await res.json(), { ...primary, version: 4 });
assert.equal(
  (
    await handle(
      new Request("https://example.invalid/api/explain?step=0&cell=1954"),
    )
  ).status,
  401,
);
console.log(
  "PASS SHAP additivity, replay, read-only access and",
  count,
  "wind comparisons including",
  switches,
  "source changes",
);

// Exercise the panel bindings without a live account or browser service.
const { mountInsights } = await import("../web/insights.js");
const { readFileSync } = await import("node:fs");
const markup = readFileSync(
  new URL("../web/index.html", import.meta.url),
  "utf8",
);
const nodes = new Map();
function element() {
  return {
    style: {},
    dataset: {},
    children: [],
    setAttribute(k, v) {
      this[k] = v;
    },
    append(...children) {
      this.children.push(...children);
    },
    replaceChildren(...children) {
      this.children = children;
    },
    querySelector(id) {
      return nodes.get(id);
    },
  };
}
for (const [, id] of markup.matchAll(/id="([a-z-]+)"/g))
  nodes.set("#" + id, element());
const get = (id) => nodes.get("#" + id);
globalThis.document = { getElementById: get, createElement: element };
globalThis.Option = class {
  constructor(label, id) {
    this.text = label;
    this.value = String(id);
  }
};
let selected,
  requests = 0;
const show = mountInsights({
  api: async () => {
    requests++;
    return primary;
  },
  select: (cell) => (selected = cell),
  compass: () => "east",
  riskLabel: () => "High",
});
show(first, top, run.original);
await new Promise((resolve) => setTimeout(resolve, 140));
assert.equal(get("explain-body").hidden, false);
assert.equal(get("shap-bars").children.length, 5);
assert.equal(get("current-value").textContent, "79.3");
assert.equal(get("trial-value").textContent, "78.0");
get("try-speed").value = "2";
get("try-speed").onchange();
assert.equal(get("trial-value").textContent, "68.2");
assert.equal(get("try-direction").disabled, true);
get("try-speed").value = "0";
get("try-direction").value = "4";
get("try-direction").onchange();
assert.equal(
  get("trial-value").textContent,
  (100 * primary.comparisons[0][4].score).toFixed(1),
);
assert.equal(requests, 1);
show(first, 1952, run.original);
assert.equal(get("explain-body").hidden, true);
get("explain-next").onclick();
assert.equal(selected, top);
console.log(
  "PASS five visible SHAP factors, instant wind selection and eligible-cell shortcut",
);

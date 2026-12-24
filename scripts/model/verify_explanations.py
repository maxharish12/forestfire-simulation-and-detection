"""Cross-check hosted attributions against the original scikit-learn forest.

Run with the pinned export dependencies and the trusted model supplied for Fireline.
No training data, network calls or model changes are required.
"""

from itertools import permutations
import json
from pathlib import Path
import subprocess
import sys

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "fireline_ml_handoff"))
import ml_inference as ml

model = ml.load_model(str(ROOT / "fireline_ml_handoff/propagation_pipeline_v2.pkl"))
model[-1].n_jobs = 1
trees = [est.tree_ for est in model[-1].estimators_]


def reference(x):
    # Independent reference. Average marginal changes across all 120 feature
    # orderings, reading the training weights directly from the original model.
    memo = {}

    def expected(known):
        if known in memo:
            return memo[known]

        def walk(t, node):
            feature = t.feature[node]
            if feature < 0:
                return t.value[node, 0, 1]
            left, right = t.children_left[node], t.children_right[node]
            if feature in known:
                return walk(t, left if x[feature] <= t.threshold[node] else right)
            weights = t.weighted_n_node_samples
            return (
                walk(t, left) * weights[left] + walk(t, right) * weights[right]
            ) / weights[node]

        memo[known] = np.mean([walk(tree, 0) for tree in trees])
        return memo[known]

    changes = []
    for order in permutations(range(5)):
        subset = frozenset()
        delta = np.zeros(5)
        for i in order:
            adding = subset.union([i])
            delta[i] = expected(adding) - expected(subset)
            subset = adding
        changes.append(delta)
    return expected(frozenset()), np.mean(changes, axis=0)


script = """
import {initial,config} from './backend/engine.js';
import {explainCell} from './backend/explain.js';
const out=[];
for (const [origin,speed,bearing,cell] of [
  [1952,6,90,1954],[1300,8,0,1234],[1300,8,0,1427],
  [2345,10,180,2408],[2784,4,315,2721],[987,0,250,921]
]) {
  const {inputs,score,baseline,contributions}=explainCell(initial(config({origin,speed,bearing})),0,cell);
  out.push({inputs,score,baseline,contributions});
}
console.log(JSON.stringify(out));
"""
rows = json.loads(
    subprocess.check_output(["node", "--input-type=module", "-e", script], cwd=ROOT)
)
features = pd.DataFrame([r["inputs"] for r in rows], columns=ml.FEATURE_COLUMNS)
scores = ml.predict_cell_spread(model, features)
errors = []
for row, score in zip(rows, scores):
    inputs = np.asarray(row["inputs"], dtype=np.float32)
    if inputs[1] == 0:
        inputs[1] = 1e-6
    baseline, contributions = reference(inputs)
    errors.extend(
        abs(
            np.r_[score, baseline, contributions]
            - np.r_[row["score"], row["baseline"], row["contributions"]]
        )
    )
assert max(errors) < 1e-10, max(errors)
print(
    "PASS original Random Forest vs hosted SHAP,",
    len(rows),
    "cells, 120 orderings each, max error",
    max(errors),
)

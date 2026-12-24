"""Export the trusted Fireline model and the terrain used by the simulation."""

from pathlib import Path
import base64
import gzip
import json
import struct
import sys

import numpy as np
import pandas as pd
import sklearn

root = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(root / "fireline_ml_handoff"))
import ml_inference as ml


def export_terrain():
    """Validate the row-major grid and replace the empty slope layer."""
    d = (
        pd.read_csv(root / "fireline_ml_handoff/terrain_64x64.csv")
        .drop_duplicates()
        .sort_values(["row", "col"])
    )
    assert len(d) == 4096 and list(d.cell_id) == [f"C{i:04d}" for i in range(4096)]
    assert (d.col * 100 == d.x_m).all() and (d.row * 100 == d.y_m).all()
    a = d.elevation_m.values.reshape(64, 64)
    d["slope_deg"] = (
        np.degrees(np.arctan(np.hypot(*np.gradient(a, 100)))).ravel().round(3)
    )
    vals = d[
        ["elevation_m", "slope_deg", "fuel_density", "moisture", "vulnerability_index"]
    ].values
    assert np.isfinite(vals).all()
    (root / "backend/terrain.json").write_text(
        json.dumps(vals.tolist(), separators=(",", ":"))
    )


def export_forest(m):
    """Encode each split as a right-child offset and feature, followed by a double.

    A leaf uses -1 and its class-one score. Branch weights support SHAP.
    The corresponding readers live in backend/spread.js and backend/explain.js.
    """
    blob = bytearray()
    roots = []
    branches = bytearray()
    for t in m[-1].estimators_:
        tree = t.tree_
        roots.append(len(blob) // 12)
        for j, k in enumerate(tree.feature):
            # Preserve class-weighted training mass for the path-dependent SHAP baseline.
            if k >= 0:
                left = tree.weighted_n_node_samples[tree.children_left[j]]
                right_mass = tree.weighted_n_node_samples[tree.children_right[j]]
                branches.extend(struct.pack("<d", left / (left + right_mass)))
            right = tree.children_right[j] - j if k >= 0 else 0
            blob.extend(
                struct.pack(
                    "<i d",
                    right * 8 + int(k) if k >= 0 else -1,
                    tree.threshold[j] if k >= 0 else tree.value[j, 0, 1],
                )
            )
    (root / "backend/trees.json").write_text(
        json.dumps([roots, base64.b64encode(blob).decode()])
    )
    (root / "backend/branches.json").write_text(
        json.dumps(base64.b64encode(gzip.compress(branches, mtime=0)).decode())
    )
    print(len(roots), "trees and", len(blob) // 12, "nodes")


def export_reference_scores(m):
    """Keep the random inputs, zero moisture and missing data checks repeatable."""
    x = (
        np.random.default_rng(42)
        .uniform([0, 0, -85, -12, 100], [1, 0.5, 85, 12, 141.42], (512, 5))
        .tolist()
        + [[0.55, 0.24, 0, w, 100] for w in [-10, 0, 10]]
        + [[0.55, 0, 0, 0, 100], [None] * 5]
    )
    # Fixed tree reduction order keeps fixture bytes stable between runs.
    m[-1].n_jobs = 1
    y = ml.predict_cell_spread(m, pd.DataFrame(x, columns=ml.FEATURE_COLUMNS))
    (root / "tests/fixtures/spread-scores.json").write_text(json.dumps(list(zip(x, y))))
    print(len(x), "reference predictions")


if __name__ == "__main__":
    assert sklearn.__version__ == "1.6.1"
    m = ml.load_model(str(root / "fireline_ml_handoff/propagation_pipeline_v2.pkl"))
    assert list(m.feature_names_in_) == ml.FEATURE_COLUMNS and list(m.classes_) == [
        0,
        1,
    ]
    export_terrain()
    export_forest(m)
    export_reference_scores(m)

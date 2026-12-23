# THE FIRELINE - Machine Learning Handoff Package (Module 2)

This directory contains the frozen, high-integrity machine learning bundle for the wildland fire engine. It is designed to act as a standalone, offline simulation backend to power **Module 4 (Resource Optimization)** and **Module 5 (Frontend Visualization)**.

## 📋 Package Manifest

1. `propagation_pipeline_v2.pkl` — Frozen pipeline (Random Forest Classifier + SimpleImputer wrapper) trained offline with stratification, free of target leakage.
2. `feature_schema.json` — Structured input feature expectations, data types, and safe global fallbacks.
3. `thresholds.json` — Model metrics and operating points (both 0.50 default and the F1-optimized 0.5727 threshold).
4. `terrain_64x64.csv` — Exact grid matrix matching the 4,096 terrain cells containing elevation mapping, fuel features, and the Model C static Normalized Vulnerability Risk Index.
5. `ml_inference.py` — Production helper to load and evaluate spread probabilities cleanly with input guards.

---

## ⚙️ Core Configuration

- **Spatial Dimensions**: 64 rows × 64 columns (4,096 distinct geographic nodes).
- **Spatial Resolution**: 100 meters per cell.
- **Temporal Step (dt)**: 10-minute simulation tick.
- **States Mapping**:
  - `0` = UNBURNED
  - `1` = BURNING
  - `2` = BURNED
  - `3` = CONTAINED

---

## 📊 Verified Propagation Performance (Model B)

- **Validation Strategy**: Chronological temporal holdout (first 75% cutoff times for training, final 25% for test verification).
- **Test Performance Metrics**:
  - **PR-AUC**: `0.5607`
  - **ROC-AUC**: `0.8311`
  - **Brier Score (Calibration)**: `0.1505`

### Note on Ignition Prediction (Model A)
Model A (`ignition_pipeline_v2.pkl`) is **intentionally excluded** from active spread simulation propagation. Analysis of the `CAL01` scenario revealed a severe thermal inversion anomaly inside the burnt-out central perimeter (resulting in a temporal ROC-AUC of `0.3794`). Dynamic propagation must rely exclusively on neighbor-to-neighbor physical transitions calculated by the primary propagation engine (Model B).

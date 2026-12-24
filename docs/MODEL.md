# Model, simulation and data sources

[Project overview](../README.md) · [Benchmark](../benchmarks/README.md) · [Crew planning](PLANNING.md)

## What the model predicts

For each burning cell, a 150-tree Random Forest scores the chance of spread to each eligible neighbour. The map displays the highest incoming score on a 0–100 scale. A score of 79 describes a model output. The number of trials that reach the cell in a two-hour forecast is a different quantity.

The user places the initial fire. It starts at the selected cell and its fuel-bearing north, south, east and west neighbours. The supplied vulnerability index is a static terrain attribute. The simulator has no active model for predicting the initial ignition location.

| Input in model order | Meaning | Fallback |
| --- | --- | ---: |
| `fuel_density` | Fuel at the target | 0.55 |
| `moisture` | Target fuel moisture | 0.24 |
| `slope_deg` | Signed uphill angle from source to target | 0° |
| `wind_toward_target_ms` | Component of wind along the path | 0 m/s |
| `distance_m` | Straight or diagonal distance | 100 m |

[Input schema](../fireline_ml_handoff/feature_schema.json) · [Python inference](../fireline_ml_handoff/ml_inference.py) · [JavaScript scoring and transitions](../backend/spread.js)

The exporter removes 90 exact duplicates from 4,186 rows and checks every cell identifier and 100 m offset. The source slope field is zero throughout. The dashboard's terrain layer uses a gradient of neighbouring elevations, while the model computes a signed angle for each path. Zero moisture becomes 0.000001 before inference. Inputs use float32 rounding before tree comparisons. Ambient humidity enters the spread simulation separately.

## Validation and reproducibility

| Check | Result | Source |
| --- | --- | --- |
| Temporal holdout | PR-AUC 0.5607, ROC-AUC 0.8311, Brier loss 0.1505 | [Supplied metrics](../fireline_ml_handoff/thresholds.json) |
| Tuned operating threshold | 0.5727 | [Model handoff](../fireline_ml_handoff/README_HANDOFF.md) |
| Runtime prediction parity | 517 reference predictions, absolute tolerance below 1e-12 | [Engine test](../tests/engine-test.mjs) |
| SHAP parity | Six cells, all 120 input orders per cell, tolerance below 1e-10 | [Independent Python check](../scripts/model/verify_explanations.py) |

The handoff reports a chronological split at 75% of cutoff times. The raw training examples and training notebook are unavailable here. The holdout scores are supplied figures. The reproducible checks cover preprocessing, inference and explanations. They cannot re-estimate performance on unseen fires or validate crew outcomes.

The forest uses all 32 subsets of its five inputs to compute exact tree-path-dependent SHAP values. The exporter saves class-weighted left-branch fractions in backend/branches.json. Keep this file and backend/trees.json together. Run `npm test` for score reconstruction, wind comparisons, permissions and panel tests. With the pinned export environment, `python scripts/model/verify_explanations.py` independently checks six cells by averaging all 120 feature orders on the original scikit-learn model. Explanations describe contributions, not causal effects or accuracy.

## Rebuild the exports

The app runs from the committed JSON exports. To regenerate them from the trusted model, use Python 3.12 in a virtual environment and Node 24 from the repository root. Only load a pickle from a source you trust.

```sh
python -m pip install -r scripts/model/requirements-export.txt
python scripts/model/export.py
python scripts/model/verify_explanations.py
npm ci
npm test
```

[Export code](../scripts/model/export.py) writes terrain, tree nodes and SHAP branch weights to `backend/` and reference scores to `tests/fixtures/`. The single-threaded reference prediction pass fixes the order of floating-point additions. The [grid audit](../tests/terrain-test.mjs) independently checks every offset, value and derived slope against the supplied numeric CSV.

## One simulation step

Zero fuel, burned or contained cells are ineligible. New fire uses a separate bounded heuristic to temper balanced class weights. For each of eight neighbours, the physical factor is fuel × (1 − moisture) × (1 − humidity/125) × exp(0.065 × projected wind + 0.006 × signed slope) × 100/distance, capped at one. Transition probability is the physical factor × (0.25 + 1.1 × score), capped at 0.95. Burning lasts 2–4 steps depending on fuel. All strategies use identical edge draws keyed by seed, step and ordered endpoints. Wind and humidity default to scenario values. Choose Use current weather and apply the new scenario to copy the latest estimated wind and humidity. These assumptions have not been field validated.

Six simulated units travel up to 350 m per tick in eight directions, avoid entering burning cells, and build one firebreak on reaching an eligible target before spread. Perimeter assignment is greedy in unit order. Score is 65% spread and 35% vulnerability with distance in metres divided by 4,500 subtracted for selection. A firebreak costs 20 capacity points. Below 65 the unit takes one step to recover. The tuned threshold flags high-risk assignments. Affected area counts active and burned sites at one hectare per cell. Progress is the proportion of adjacent eligible or protected perimeter cells that are protected, shown as Fire out once burning ends. Time to no active fire can include natural burnout and does not prove containment by crews.

## Long-range spotting

The shared implementation in [web/embers.js](../web/embers.js) uses two potential packets per burning square per step. Source fuel, source moisture and wind affect release. A lognormal loft height with a fuel-dependent median and a nominal settling speed of 2.5 m/s give up to five minutes of flight. The model multiplies flight time by wind speed and adds Gaussian crosswind drift. It discards landings outside the grid and leaves adjacent spread to the trained forest. Landing is possible across a firebreak. Ignition requires unburned fuel and depends on cooling time, fuel density, fuel moisture and humidity. Only actual spot-fire endpoints are stored in the replay. The preview is regenerated from the repeat code.

These are illustrative, uncalibrated training assumptions. Wind is uniform during each step. The model omits terrain-driven airflow, changing ember size and measured fire intensity. The adjacent-spread SHAP explanations and validation scores do not validate ember transport. Run `npm test` for the reproducibility, wind, boundary and forecast checks.

## Geography and external data

OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright . Ooty town reference 11.4126769 N, 76.7030504 E. The terrain has no surveyed origin. The grid is centred for scenario use, row zero north, column zero west. It covers 6.4 km square in EPSG:32643. Geographic readouts interpolate the projected grid corners. Leaflet renders the bundled OpenStreetMap geographic extract, so no tile server or CDN is required. The route geometry and place data in backend/geo.json are offered under ODbL. Regenerate from an OSM XML extract named map3 with `python scripts/map/makegeo.py` from the repository root, with the same bounds as https://api.openstreetmap.org/api/0.6/map?bbox=76.65,11.37,76.74,11.45 . Install [the map dependencies](../scripts/map/requirements-map.txt) separately. A new OSM extract may change roads or labels.

The five training corridors are shortest road paths between scenario waypoints, not certified evacuation routes. Recalculation tests these fixed corridors against each step's burning and burned cells every 20 m or less, with a conservative 10 m margin and 300 m proximity buffer. Travel time assumes 30 km/h. No live road closures, traffic, smoke, verified shelters, population data or public delivery service are integrated.

Visible dashboards check the Esri VIIRS thermal hotspot layer and Open-Meteo current conditions on opening and every ten minutes, retrying after two minutes on failure. The Ooty estimate uses public coordinates only. Wind from the provider is converted to the direction of travel. Estimates older than one hour cannot be copied. The source is https://open-meteo.com/ (non-commercial API). Satellite signals are independent of modeled fires. This is a remote observation source with delays, not a continuous fire perimeter. A stale global time extent or failed request is flagged. Source https://services9.arcgis.com/RHVPKKiFTONKtxq3/arcgis/rest/services/Satellite_VIIRS_Thermal_Hotspots_and_Fire_Activity/FeatureServer/0 . Optionally set FIRMS_MAP_KEY in the server environment for NASA FIRMS S-NPP observations from the current UTC day instead. Never put keys in web files. See https://firms.modaps.eosdis.nasa.gov/api/area/ . No detections does not imply an area is safe. Cloud sign-in and sync require a connection. Local saves work offline.

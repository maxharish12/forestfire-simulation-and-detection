# THE FIRELINE · Ooty | Firebase edition

Open this folder in Antigravity. This edition runs a local Node.js server with Firebase Authentication and Realtime Database. The existing dashboard, trained forest, map, weather, satellite observations and scenario controls are included. Use the simulation for practice only. Follow official guidance in emergencies.

## Run the first demonstration

See PLANNING.md for a short walkthrough and the 60-run benchmark. In the dashboard, choose **Resource Optimization → Adaptive crews → View forecast map**. Select **Spread corridors** to inspect likely paths, or use **Change wind now** in the prediction form to replan without a reset. Run Comparison shows the result of both crew strategies when adaptive planning is enabled.

## Local mode without internet

With Node.js 24 LTS installed, double-click Start-Local.cmd on Windows or run `node local.mjs` and visit http://127.0.0.1:3001. This mode needs no package installation. The trained model, 100-run ensemble, adaptive crews, comparisons, map and sign-in work locally. Weather and satellite checks require a connection. Sign up separately, keep the recovery key private, and keep fireline.sqlite on this computer. To give a local account command access, stop the server, run `node local.mjs promote YOUR_EMAIL`, restart and use the code printed in the terminal. The local database and Firebase remain separate. There is no automatic upload or merging of local data.

## Start with Fireline Web

This repository links to [fireline-70f89](https://console.firebase.google.com/project/fireline-70f89/overview). The registered app is **Fireline Web**. Email/Password is enabled. The Firebase CLI reads the project from `.firebaserc`. The backend reads the public app identifiers from `backend/firebase-project.json`.

1. Install Node.js 24 LTS and open the repository folder in Antigravity.
2. The [Singapore Realtime Database](https://console.firebase.google.com/project/fireline-70f89/database/fireline-70f89-default-rtdb/rules) is configured in `asia-southeast1`. The published rules match `database.rules.json`. Each signed-in browser can read only its own workspace version. The authenticated backend handles all writes and full workspace reads. Setup uses the registered database URL automatically.
3. Use an existing Admin service account JSON for this project or obtain one privately from [Service accounts](https://console.firebase.google.com/project/fireline-70f89/settings/serviceaccounts/adminsdk). Keep it in a private folder outside the repository, such as `C:/Users/YourName/FirelineKeys/admin.json`. Never post the file or its contents in chat, Git, a web folder or shared archives.
4. On Windows, double-click **Start-Fireline.cmd**. Alternatively run these commands in the integrated terminal.

```sh
npm ci
npm run setup
npm start
```

Setup requests the **path** to the Admin JSON and uses the registered app ID to retrieve its web API key from Firebase. If the account cannot read web settings, copy only the `apiKey` value from [Project settings → General → Fireline Web](https://console.firebase.google.com/project/fireline-70f89/settings/general) into the local prompt. The web key goes to the browser. Admin credentials stay on the backend. Setup never overwrites an existing `.env`. If you already have one, check it against `.env.example` before restarting. To use a separate Firebase project, supply its own project ID, database URL, web key and Admin path together in `.env`. For CLI operations on another project always specify `--project` explicitly.

Open [THE FIRELINE](http://127.0.0.1:3000). Keep the terminal open. Stop the server with Ctrl+C.

## Sign in and verify sync

1. Create an account from Field Operator. Registration signs you in immediately. Returning users can select Sign in. Reset password sends a Firebase email to the address entered. Keep me signed in persists the session in that browser. Leave it unchecked on shared computers.
2. Open a second browser profile or private window at the same address and sign in with the same account. In the first window click Step Forward once. Both views should show the same new step and area. A view replaying earlier steps keeps its position. The server rejects simultaneous changes to a stale version and fetches the latest saved state.
3. Check Authentication → Users for your account. In Realtime Database → Data, look for fireline/workspaces/your-UID. Version increases on saved changes. The body field stores the scenario as JSON text to preserve the simulation arrays. A second account starts with a separate workspace.
4. The existing local SQLite accounts and runs are separate. They are never transferred automatically. Export any earlier run from its original edition if you want a record.
5. Use **SCENARIOS.md** for the five reference tests. Run `npm test` for the model and simulation checks. They work without cloud credentials.

The local server binds to 127.0.0.1. Two computers can sync by running their own trusted server instances with the same Firebase project and signing in as the same user. Do not distribute an Admin credential to end users. A public multi-user deployment needs a trusted HTTPS server. Static hosting alone cannot run the model or the Admin SDK.

## Command access

New users have operator access. The Command Administrator panel checks a server-managed Firebase role. Firebase uses a server-assigned role. The startup code applies only in local mode. To grant access, confirm the intended account's UID in Authentication → Users. Run the following locally as the project owner, replacing USER_UID with that exact UID.

```sh
npm run role -- command USER_UID
```

Run `npm run role -- operator USER_UID` to remove access. The command revokes old sessions, so sign in again after changing a role. The server enforces privileges on every action. Only the owner should run these commands.

## Test with emulators without a cloud project

Use Node.js 24 and Java 25. Run `npm ci` first. In one terminal start the Firebase CLI emulators.

```sh
npx --yes firebase-tools@16.0.1 emulators:start --project demo-fireline --only auth,database
```

In another terminal run `npm run test:firebase`. It uses isolated demo users and tests authentication, privacy rules, cross-session updates and stale writes. To browse a temporary test workspace use `npm run start:emulator`. Use a fresh browser profile when switching modes. Emulator accounts and data are temporary. Use `npm start` for your real project. Test mode always uses the local demo project and ignores .env.

## Troubleshooting

- **Missing configuration** — run `npm run setup`. If .env exists check that the project ID, key, database URL and service-account path match.
- **Sign-in unavailable** — check Email/Password is enabled and the web API key belongs to that project. Check Firebase's email template settings and spam folder for reset mail.
- **Live sync unavailable** — publish the included rules to the correct Realtime Database. The UI periodically checks the server while a listener is unavailable.
- **Workspace unavailable** — check the Admin service account has access to Firebase Authentication and the selected database. Confirm that the database URL ends at the database host, without a path.
- **Port in use** — stop the old server or set PORT in .env and open the URL printed on startup.

## Working with a simulation

1. Open Live Simulation. Click any cell or search by ID (C1952) or zero-based row and column (30,32). **Use as starting point** fills the start cell in the prediction form above the map. Applying a scenario starts a new run. Wind is the direction of travel, clockwise from north. Humidity is an input for the simulation. Save favourite cells using the heart.
2. Start, pause, advance a step, or replay the recorded timeline. Each step represents ten minutes. Playback is driven by a connected browser, with authoritative versioned changes on the server. Closing the page stops requests. A Firebase listener receives the version of each saved change. The server then supplies the updated run to signed-in views. A stale write is rejected. The latest simulation resumes from its stored step.
3. The automated response is initially enabled. Release it using Hold to Reset Allocation. Perimeter crews or Adaptive crews starts automatic assignment again. For manual dispatch choose an eligible target and unit while paused at the latest step. Drill messages are recorded only. SMS, radio and siren options describe the rehearsal.
4. Run Comparison uses matched 180-minute runs with the recorded wind schedule. Adaptive mode also reports the original perimeter result. Manual commands are excluded from the comparison. Export run data downloads the active session, saved comparisons, events, drills and terrain as JSON. Export before replacing or clearing a run. Up to five previous comparisons are retained.

## What is measured

The original read-only ML bundle is in fireline_ml_handoff. The backend runs an exact server-side traversal of the exported Random Forest. It does not execute Python in a browser. For the build-time export use Python 3.12 with the packages in requirements-export.txt and run `python export.py` then `npm test`. Export only from the trusted supplied artifact. Loading unknown pickle files is unsafe. No model was retrained. Retraining data and the original training notebook were not supplied.

The 4,186 terrain records include 90 exact duplicates. Export verifies all 4,096 IDs and 100 m local offsets. The elevation gradient supplies the static slope layer. The edge model uses signed uphill angle, not the all-zero CSV slope. Features are target fuel, moisture, signed slope, projected wind and distance. Missing values and zero moisture follow the original helper. Inputs are rounded to float32 before tree comparisons. Tests compare 517 predictions with the frozen scikit-learn 1.6.1 pipeline. Temporal validation figures shown in the UI come from thresholds.json. Ignition is set by the user. Terrain vulnerability is the supplied static index. No ignition prediction model is active.

The original fire-edge overlay shows maximum incoming raw spread score per eligible cell, not a calibrated forecast. Zero fuel, burned or contained cells are ineligible. New fire uses a separate bounded heuristic to temper balanced class weights. For each of eight neighbours, the physical factor is fuel × (1 − moisture) × (1 − humidity/125) × exp(0.065 × projected wind + 0.006 × signed slope) × 100/distance, capped at one. Transition probability is the physical factor × (0.25 + 1.1 × score), capped at 0.95. Burning lasts 2–4 steps depending on fuel. Both scenarios use identical edge draws keyed by seed, step and ordered endpoints. Wind and humidity default to scenario values. Choose Use current weather and apply the new scenario to copy the latest estimated wind and humidity. These assumptions have not been field validated.

Six simulated units travel up to 350 m per tick in eight directions, avoid entering burning cells, and build one firebreak on reaching an eligible target before spread. Perimeter assignment is greedy in unit order. Score is 65% spread and 35% vulnerability with distance in metres divided by 4,500 subtracted for selection. A firebreak costs 20 capacity points. Below 65 the unit takes one step to recover. The tuned threshold flags high-risk assignments. Affected area counts active and burned sites at one hectare per cell. Progress is the proportion of adjacent eligible or protected perimeter cells that are protected, shown as Fire out once burning ends. Time to no active fire can include natural burnout and does not prove containment by crews.

## Geography and external data

OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright . Ooty town reference 11.4126769 N, 76.7030504 E. The terrain has no surveyed origin. The grid is centred for scenario use, row zero north, column zero west. It covers 6.4 km square in EPSG:32643. Geographic readouts interpolate the projected grid corners. Leaflet renders the bundled OpenStreetMap geographic extract, so no tile server or CDN is required. The route geometry and place data in backend/geo.json are offered under ODbL. Regenerate from an OSM XML extract named map3 using makegeo.py, with the same bounds as https://api.openstreetmap.org/api/0.6/map?bbox=76.65,11.37,76.74,11.45 . Build-time map dependencies are separate.

The five training corridors are shortest road paths between scenario waypoints, not certified evacuation routes. Recalculation tests these fixed corridors against each step's burning and burned cells every 20 m or less, with a conservative 10 m margin and 300 m proximity buffer. Travel time assumes 30 km/h. No live road closures, traffic, smoke, verified shelters, population data or public delivery service are integrated.

Visible dashboards check the Esri VIIRS thermal hotspot layer and Open-Meteo current conditions on opening and every ten minutes, retrying after two minutes on failure. The Ooty estimate uses public coordinates only. Wind from the provider is converted to the direction of travel. Estimates older than one hour cannot be copied. The source is https://open-meteo.com/ (non-commercial API). Satellite signals are independent of modeled fires. This is a remote observation source with delays, not a continuous fire perimeter. A stale global time extent or failed request is flagged. Source https://services9.arcgis.com/RHVPKKiFTONKtxq3/arcgis/rest/services/Satellite_VIIRS_Thermal_Hotspots_and_Fire_Activity/FeatureServer/0 . Optionally set FIRMS_MAP_KEY in the server environment for NASA FIRMS S-NPP observations from the current UTC day instead. Never put keys in web files. See https://firms.modaps.eosdis.nasa.gov/api/area/ . No detections does not imply an area is safe. This edition needs a network connection for cloud sign-in and saving runs.

## Source guide

- web/index.html, style.css and app.js define the dashboard. web/account.js handles Firebase sign-in, password resets and the version listener.
- server.mjs serves the app and bundles the client code in memory. Restart the server after editing JavaScript.
- backend/cloud.js verifies Firebase tokens, maps command permissions and saves runs with a version check in a database transaction.
- backend/api.js handles model actions, weather and satellite readings. backend/engine.js runs the simulation, backend/spread.js evaluates backend/trees.json, and backend/ensemble.js generates forecasts and ranks firebreak sites.
- fireline_ml_handoff contains the original model and terrain. Python is only needed to regenerate model exports or rebuild geographic assets.
- test.mjs and scenarios.mjs run the simulation checks. firebase-test.mjs runs a separate integration suite using only emulators.
- web/licenses.txt includes the map and font credits. Firebase documentation for developers is available at [Authentication](https://firebase.google.com/docs/auth/web/password-auth), [Realtime Database](https://firebase.google.com/docs/database/web/read-and-write) and [Admin setup](https://firebase.google.com/docs/admin/setup).

## Deploy on Vercel

Use Node 24, the repository root, `npm run build` and the `dist` output directory. The Vercel function in `api/index.js` runs in Singapore. It uses the same simulation engine and authenticated workspace transactions as the local server. Only the files listed in `build.mjs` become public static assets.

In the Fireline project settings, add `FIREBASE_SERVICE_ACCOUNT_JSON` as a **Sensitive** environment variable scoped to **Production**. Its value is the full JSON for the Fireline service account. Never commit the key, paste it into a support conversation, expose it to previews, or supply a Windows path to the hosted server. If the service account cannot read the registered app configuration, set `FIREBASE_WEB_API_KEY` for Production using the web app's public apiKey. Redeploy after any environment change. The server only passes the Firebase web configuration to browsers.

Run `npm ci`, `npm run build`, `node hosted-test.mjs` and `npm test` before deploying. With the Firebase emulators running, `node firebase-test.mjs --hosted` tests the Vercel request handler against isolated demo accounts. Production sign-in and sync can be checked with the two-session test above. For automatic deployments, connect the repository under Project Settings → Git and select main as the production branch. Until Git is connected, deploy updates explicitly from the same project.

## Explain a spread score and compare winds

Open Live Wildfire Simulation → Selected location. The default scenario selects the unburned cell with the highest model score next to the fire. You can select another cell on the map. If no prediction applies, use **Explain highest risk** when a fire edge exists. In the default scenario, look at C1954 at step zero.

**Why this spread score?** shows the highest-scoring incoming path and five signed contributions. The model average plus the SHAP contributions equals the incoming spread score before rounding. Scores use a 0–100 scale. They describe the model output for a single edge, separate from the simulation's humidity adjustment and two-hour ensemble counts. The slope here is measured along the incoming path. The terrain tile reports the local terrain gradient.

**What if the wind changes?** compares alternative speeds and directions without changing the run. The server rescans all burning neighbors for every combination, so the strongest source may change. Results use the selected replay step's wind and never update the Firebase workspace. The controls start at half speed, or 5 m/s when the current wind is calm.

The forest uses all 32 subsets of its five inputs to compute exact tree-path-dependent SHAP values. The exporter saves class-weighted left-branch fractions in backend/branches.json. Keep this file and backend/trees.json together. Run `npm test` for score reconstruction, wind comparisons, permissions and panel tests. With the pinned export environment, `python verify_explanations.py` independently checks six cells by averaging all 120 feature orders on the original scikit-learn model. Explanations describe contributions, not causal effects or accuracy. The held-out validation results remain in Model test results.

## Downwind ember spotting

Open **Live Wildfire Simulation → Ember spotting**. The layer selects the unburned square with the highest simulated landing frequency. Select any square to see its results. The dashed line illustrates one sampled path. **Highest landing chance** jumps to the current peak. The preview uses the wind and fire at the selected replay step. Viewing the layer never changes a run.

The map samples 400 possible next steps of ten minutes each. Landing probability counts trials when at least one long-range ember packet reaches that square. Spot fire chance counts trials when at least one such packet could ignite the current surface, ignoring competing local spread and future crew actions. Both use all 400 trials as their denominator. Zero hits means no hits in this sample. The map shades unburned ground, preserving the standard colours for active fire, burned ground and firebreaks. At the final frame the preview is hypothetical.

To let embers start fires, check **Allow embers to start spot fires in the new scenario** and apply the scenario. This setting defaults to off. With default numeric settings and spotting enabled, step zero shows 98 landing trials and 19 ignition trials at C1956. Step forward three times to see an ember from C1951 start a fire at C1893. New spot fires have a white outline for one step in the ember view. The simulator resolves crew actions and adjacent spread first, so only additional ignitions are credited to embers. New fires begin spreading on the following step. The baseline, crew run, two-hour ensemble and paired firebreak comparisons all use the same transport logic.

The shared implementation in web/embers.js uses two potential packets per burning square per step. Source fuel, source moisture and wind affect release. A lognormal loft height with a fuel-dependent median and a nominal settling speed of 2.5 m/s give up to five minutes of flight. The model multiplies flight time by wind speed and adds Gaussian crosswind drift. It discards landings outside the grid and leaves adjacent spread to the trained forest. Landing is possible across a firebreak. Ignition requires unburned fuel and depends on cooling time, fuel density, fuel moisture and humidity. Only actual spot-fire endpoints are stored in the replay. The preview is regenerated from the repeat code.

These are illustrative, uncalibrated training assumptions. Wind is uniform during each step. The model omits terrain-driven airflow, changing ember size and measured fire intensity. The adjacent-spread SHAP explanations and validation scores do not validate ember transport. Run `npm test` for the reproducibility, wind, boundary and forecast checks.

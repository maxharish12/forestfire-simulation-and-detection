# Try a wind change and an ember jump

[Project overview](../README.md) · [Setup](SETUP.md) · [Crew planning](PLANNING.md)

Export the current run before applying a new scenario. Use a local Field Operator account for these examples. Keep **Follow Ooty wind in this tab** off to reproduce the numbers.

## Recreate the maps in the README

1. Under **Live Wildfire Simulation**, enter start cell **1952**, wind **6 m/s** toward **90°**, humidity **38%** and repeat code **42**.
2. Enable **Allow embers to start spot fires in the new scenario**. Choose **Apply new scenario → Apply settings**. Remain at step zero.
3. Choose **Ember spotting** and select **Highest landing chance**. Look for C1956, four cells east of the start. The preview counts 98 landings and 19 possible ignitions across 400 trials.
4. Choose **Resource Optimization → Adaptive crews → View forecast map**. In **Next 2 hours · 100 runs**, select C1956. The fire reached this location in 100 runs and spread onward in 79. The forecast includes adjacent spread and spotting. It omits future crew actions.
5. Select **Run Comparison**. After three simulated hours the affected areas are 507 ha without crews, 342 ha with perimeter crews and 268 ha with adaptive crews.

The [ember test](../tests/ember-test.mjs) checks this example. Turning off ember ignition changes the results. The [60-trial benchmark](../benchmarks/README.md) keeps it off throughout.

## Explain a spread score and compare winds

Open Live Wildfire Simulation → Selected location. The default scenario selects the unburned cell with the highest model score next to the fire. You can select another cell on the map. If no prediction applies, use **Explain highest risk** when a fire edge exists. At step zero, inspect C1954. With the wind blowing east at 6 m/s the spread score is 79.3. Set the comparison to 6 m/s toward 270° to see it fall to 54.2.

**Why this spread score?** shows the highest-scoring incoming path and five signed contributions. The model average plus the SHAP contributions equals the incoming spread score before rounding. Scores use a 0–100 scale. They describe the model output for a single edge, separate from the simulation's humidity adjustment and two-hour ensemble counts. The slope here is measured along the incoming path. The terrain tile reports the local terrain gradient.

**What if the wind changes?** compares alternative speeds and directions without changing the run. The server rescans all burning neighbors for every combination, so the strongest source may change. Results use the selected replay step's wind and never update the Firebase workspace. The controls start at half speed, or 5 m/s when the current wind is calm.

## Downwind ember spotting

Open **Live Wildfire Simulation → Ember spotting**. The layer selects the unburned square with the highest simulated landing frequency. Select any square to see its results. The dashed line illustrates one sampled path. **Highest landing chance** jumps to the current peak. The preview uses the wind and fire at the selected replay step. Viewing the layer never changes a run.

The map samples 400 possible next steps of ten minutes each. Landing probability counts trials when at least one long-range ember packet reaches that square. Spot fire chance counts trials when at least one such packet could ignite the current surface, ignoring competing local spread and future crew actions. Both use all 400 trials as their denominator. Zero hits means no hits in this sample. The map shades unburned ground, preserving the standard colours for active fire, burned ground and firebreaks. At the final frame the preview is hypothetical.

To let embers start fires, check **Allow embers to start spot fires in the new scenario** and apply the scenario. This setting defaults to off. With default numeric settings and spotting enabled, step zero shows 98 landing trials and 19 ignition trials at C1956. Step forward three times to see an ember from C1951 start a fire at C1893. New spot fires have a white outline for one step in the ember view. The simulator resolves crew actions and adjacent spread first, so only additional ignitions are credited to embers. New fires begin spreading on the following step. The baseline, crew run, two-hour ensemble and paired firebreak comparisons all use the same transport logic.

## Working with a simulation

1. Open Live Simulation. Click any cell or search by ID (C1952) or zero-based row and column (30,32). **Use as starting point** fills the start cell in the prediction form above the map. Applying a scenario starts a new run. Wind is the direction of travel, clockwise from north. Humidity is an input for the simulation. Save favourite cells using the heart.
2. Start, pause, advance a step, or replay the recorded timeline. Each step represents ten minutes. Playback is driven by a connected browser, with authoritative versioned changes on the server. Closing the page stops requests. A Firebase listener receives the version of each saved change. The server then supplies the updated run to signed-in views. A stale write is rejected. The latest simulation resumes from its stored step.
3. The automated response is initially enabled. Release it using Hold to Reset Allocation. Choose Perimeter crews or Adaptive crews to restart assignment. Command administrators can dispatch manually. Choose an eligible target and unit while paused at the latest step. Drill messages are recorded only. SMS, radio and siren options describe the rehearsal.
4. Run Comparison uses matched 180-minute runs with the recorded wind schedule. Adaptive mode also reports the original perimeter result. Manual commands are excluded from the comparison. Export run data downloads the active session, saved comparisons, events, drills and terrain as JSON. Export before replacing or clearing a run. Up to five previous comparisons are retained.

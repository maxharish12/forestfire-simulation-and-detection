# The Fireline

**Wildfire simulation and crew planning for Ooty, Tamil Nadu**

Where should six firefighting crews go when the wind changes?

Fireline lets you compare two choices on the same simulated fire. Crews can build firebreaks at the edge of the flames or travel ahead to block likely paths. The challenge is reaching those paths before the fire does.

[Open the dashboard](https://fireline-ooty-one.vercel.app/) · [Run locally](#run-locally) · [Inspect the results](benchmarks/results.csv) · [Explore the model](docs/MODEL.md)

| Ember landings over 10 minutes | Fire spread over two hours |
| --- | --- |
| <img src="docs/images/ember-landings.jpg" width="460" alt="Simulated ember flight from Ooty to the outlined hectare east of the fire"> | <img src="docs/images/spread-forecast.jpg" width="460" alt="Two-hour forecast with the same hectare outlined inside a spread corridor"> |

Both maps highlight **C1956**. Embers landed there in 98 of 400 trials and could ignite fuel in 19. Over two hours, fire reached it in all 100 simulations through nearby flames or embers.

[Reproduce this example](docs/DEMO.md) · Map © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)

## How Fireline makes a decision

1. **Set the conditions.** Pick a starting cell, wind and humidity on a 64 × 64 grid. Each square covers one hectare. Each step advances the fire by ten minutes.
2. **Explain the risk.** A Random Forest scores spread between neighbouring cells. Select a location to see how fuel, moisture, slope, wind and distance shaped its score. Try a different wind without changing the run.
3. **Look ahead.** Simulate 100 possible futures. See which cells burn and which ones carry the fire farther.
4. **Assign crews.** The planner checks travel time, vulnerability and crew capacity. It reviews assignments every 30 simulated minutes and when the wind changes.
5. **Compare outcomes.** Replay the same starting fire and wind history without crews, with perimeter crews and with adaptive crews.

## What happened in 60 matched trials?

**Adaptive crews reduced total affected area by 32.5% compared with perimeter crews.** They also travelled farther and built more firebreaks. Across six starting conditions and ten repeat codes each, adaptive crews did better on area in 40 trials, tied in two and did worse in 18.

| Strategy | Mean affected area | Mean fully burned area | Fire out by 3 h | Mean fleet travel | Mean firebreaks |
| --- | ---: | ---: | ---: | ---: | ---: |
| No crews | 309.6 ha | 213.5 ha | 0/60 | 0 km | 0 |
| Perimeter | 103.3 ha | 72.8 ha | 31/60 | 16.66 km | 30.3 |
| Adaptive | **69.7 ha** | **53.2 ha** | **34/60** | 17.26 km | 36.7 |

Affected area includes burning and burned cells at 180 minutes. Fire can go out through natural burnout. These development trials use fixed weather and disable ember ignitions. The illustrated example above tests spotting separately.

[Benchmark method and trade-offs](benchmarks/README.md) · [All 60 rows](benchmarks/results.csv) · [Comparison code](benchmarks/run.mjs)

## Run locally

Use **Node.js 24**. After checkout, the map, model and local accounts work offline without Firebase or a package install.

```sh
git clone https://github.com/maxharish12/forestfire-simulation-and-detection.git
cd forestfire-simulation-and-detection
node local.mjs
```

Open [127.0.0.1:3001](http://127.0.0.1:3001) and create a local Field Operator account. On Windows you can also open `Start-Local.cmd`. Local accounts stay on this computer. Weather estimates and satellite observations require internet access.

### First experiment

| Start cell | Wind | Toward | Humidity | Repeat code | Spot fires |
| --- | --- | --- | --- | --- | --- |
| 1300 | 8 m/s | 0° north | 55% | 17 | Off |

Apply these settings. Select **Resource Optimization → Adaptive crews**, then **Run Comparison**. Expect **231 ha** without crews, **77 ha** with perimeter crews and **23 ha** with adaptive crews.

[Dashboard walkthrough](docs/DEMO.md) · [Five reference scenarios](docs/SCENARIOS.md) · [Firebase and Vercel setup](docs/SETUP.md)

## Verify the results

Run the benchmark directly with Node. It recomputes every row and exits with a failure if any value differs from the published CSV.

```sh
npm run benchmark:verify
```

Check the terrain, 517 model predictions, forecast replay, build and API handler without production credentials.

```sh
npm ci
npm run check
```

## Code and evidence

| Question | Implementation | Evidence |
| --- | --- | --- |
| How do 4,186 terrain rows become 4,096 cells? | [Terrain and model export](scripts/model/export.py) | [Grid audit](tests/terrain-test.mjs) |
| What does the model predict? | [Spread model](backend/spread.js) · [SHAP explanations](backend/explain.js) | [Reported metrics](fireline_ml_handoff/thresholds.json) · [Explanation checks](tests/explanation-test.mjs) |
| How do flames and embers move? | [Simulation loop](backend/engine.js) · [Ember transport](web/embers.js) | [Engine tests](tests/engine-test.mjs) · [Spotting tests](tests/ember-test.mjs) |
| How do crews respond to wind shifts? | [Forecast and assignment](backend/ensemble.js) · [Planning rules](docs/PLANNING.md) | [Planner tests](tests/planner-test.mjs) |
| How do the map and accounts work? | [Dashboard](web/app.js) · [API](backend/api.js) · [Firebase](backend/cloud.js) | [Emulator tests](tests/firebase-test.mjs) · [Hosted checks](tests/hosted-test.mjs) |

**Scope.** This is a training simulator. You choose the initial fire. Satellite observations do not start simulated fires. Routes and alerts are for drills only. [Assumptions and data sources](docs/MODEL.md) · [Licences](web/licenses.txt)

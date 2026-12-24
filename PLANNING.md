# Adaptive firebreak planning

## A short demonstration

1. Find the prediction fields under Live Wildfire Simulation. Use start cell **1300**, wind **8 m/s** toward **0°**, humidity **55%** and repeat code **17**. Apply the new scenario. This replaces the current run, so export any work you want to keep first.
2. Under Resource Optimization select **Adaptive crews**, then **View forecast map**. The new option preserves the original perimeter strategy as the default for earlier examples.
3. Select **Next 2 hours · 100 runs** in the map layer menu and click any coloured square. Read how many runs reached it. Switch to **Spread corridors** to see how often it carried fire onward. Shields show planned sites when crew markers are on. Current fire, burned land and completed breaks retain their existing colours.
4. Firefighting Operations explains each crew's mission. Select an adaptive assignment in the dispatch log to see its original rationale. Resource Optimization estimates the effect of the proposed line if crews reach their sites on schedule.
5. Select **Run Comparison** before changing wind. For this repeat code, the three-hour simulation reaches 231 ha without crews, 77 ha with perimeter crews and 23 ha with adaptive crews. This is one case. For a counterexample, use cell 2784, 4 m/s toward 315°, humidity 70%, code 123. The original perimeter method does better there, 12 ha versus 18 ha.
6. Advance three steps. The forecast refreshes at 30 simulated minutes. Change the wind direction to 180° and choose **Change wind now**. This updates the wind and refreshes the forecast at the same step. Check the revised crew assignments. Some may stay the same when their original targets still score well. Run Comparison again to replay the new wind history for each strategy.

## Reading the two forecasts

The Fire Spread Risk toggle still shows the trained forest's relative risk scores at the active edge. The new map layers show simulated frequencies. A value of 78/100 means 78 simulated futures in this batch, conditional on the scenario assumptions. This is not a calibrated real-world wildfire probability.

The forecast begins at the most recent review step, which is printed in the legend. It uses the current grid, burning ages, existing firebreaks, terrain, wind and humidity. Each trial covers 12 further ten-minute intervals, including beyond the 18-step playback horizon. New crew actions are omitted from the heatmap. The calculations reuse the fitted trees and the simulation's transition equations. All 100 samples use independent repeatable seed offsets. The same fire state and settings reproduce the same map. While planning is active the forecast refreshes every three simulation steps, after a wind update and on manual recalculation. Use **Recalculate** in adaptive mode to start a fresh review at the current step.

An optional **Follow Ooty wind in this tab** checkbox accepts the latest available speed and direction and refreshes them on subsequent weather checks. It is off by default. Keep the tab visible, online and at the newest step. Weather checks occur about every ten minutes in wall-clock time. Turn this on in only one tab. The manual wind control is useful for a short demonstration. New scenarios reset this preference. Real-world satellite detections remain separate from simulated ignitions.

## Choosing sites

Each new ignition has one parent, the first successful incoming edge visited in that simulation step. An ignition can have several children. The algorithm walks the resulting tree backwards and counts downstream ignitions for each ancestor. In a tie, which incoming edge gets credit depends on traversal order. The selected-location panel separates trials that reached the cell, trials that spread through it and total downstream paths.

Target ranking combines onward spread frequency (45%), downstream path count scaled by count / (count + 300) (25%), reach frequency (20%) and vulnerability times reach frequency (10%). These are design choices. Scores are reduced for longer travel and for paths that ignite before the crew can arrive. Unreachable locations are excluded. The best available crew-site pairs are picked greedily with no duplicate targets. Movement uses the same eight-neighbour and 350 m per step limits as the main simulation. The simulator keeps valid manual orders during a review. Free crews can assist at the current fire edge between reviews. A completed firebreak costs capacity and crews rest when required.

The impact estimate repeats the same 100 futures with the proposed breaks installed at their estimated arrival steps, retaining all previous firebreaks. A cell already burning on arrival is skipped. Each pair uses identical stochastic draws. The difference measures additional hectares affected in two hours under those assumptions. It does not account for changes in future crew routes, subsequent dispatches or future weather. The full three-hour comparison simulates movements and capacity instead. It starts each strategy at the original ignition and repeats the recorded wind changes, excluding manual assignments.

## Reproducible results

Run `npm run benchmark -- 10` to regenerate the 60 cases in benchmark.csv. The six initial settings are the default and the five examples in SCENARIOS.md. Each one runs ten times, adding 1,000 to the repeat code between trials. The no-crew, perimeter and adaptive simulations share the same spread draws within each trial. Lower area is better. Every affected hectare includes either burned or still-burning ground at 180 minutes.

| Start cell | Without crews, mean ha | Perimeter, mean ha | Adaptive, mean ha |
| --- | ---: | ---: | ---: |
| 1952 | 261.4 | 60.0 | 32.5 |
| 1300 | 249.8 | 57.9 | 43.8 |
| 2345 | 446.5 | 198.6 | 131.6 |
| 2784 | 137.7 | 17.0 | 15.3 |
| 987 | 424.5 | 219.7 | 158.5 |
| 2156 | 337.9 | 66.5 | 36.6 |

Across these 60 simulations, the adaptive approach affected less ground in 40, the same amount in two and more in 18. The total affected area was 4,183 ha versus 6,197 ha across all runs, a 32.5% reduction in this benchmark. The six settings are development examples. The results measure simulated performance on these settings and do not establish field performance, forecast calibration or competition outcomes.

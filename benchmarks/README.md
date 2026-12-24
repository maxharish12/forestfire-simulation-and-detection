# Comparing three crew strategies

[Project overview](../README.md) · [Run script](run.mjs) · [Raw results](results.csv) · [Planning method](../docs/PLANNING.md)

## Reproduce the comparison

Run from the repository root with Node.js 24. No network, accounts, npm packages or Python installation are needed.

```sh
npm run benchmark:verify
```

This command reruns all 60 cases, checks the baseline against an independent perimeter replay and compares every CSV field with the committed results. To export a fresh copy, run `node benchmarks/run.mjs 10 > my-results.csv`. The summary goes to standard error. For a quick six-case sample, run `npm run benchmark`.

## What stays the same

The default case and [five reference settings](../docs/SCENARIOS.md) each use ten seeds. Trial number *k* adds 1,000 × *k* to the initial repeat code for *k* from zero to nine. Wind and humidity stay fixed. Spot fires, weather updates and manual dispatch are off. Each strategy sees identical terrain, starting fire and random draws for the same step and directed edge.

- **No crews** establishes how far this fire spreads without intervention.
- **Perimeter crews** target high-risk cells along the active front, accounting for vulnerability and distance.
- **Adaptive crews** prioritise cells that repeatedly carry the fire onward in a two-hour ensemble. They reassess every three steps. Both crew strategies have six units with identical movement and capacity constraints.

## Mean affected hectares at 180 minutes

| Start cell | Without crews, mean ha | Perimeter, mean ha | Adaptive, mean ha |
| --- | ---: | ---: | ---: |
| 1952 | 261.4 | 60.0 | 32.5 |
| 1300 | 249.8 | 57.9 | 43.8 |
| 2345 | 446.5 | 198.6 | 131.6 |
| 2784 | 137.7 | 17.0 | 15.3 |
| 987 | 424.5 | 219.7 | 158.5 |
| 2156 | 337.9 | 66.5 | 36.6 |

Across 60 matched trials, adaptive crews reduced the total from 6,197 to 4,183 affected hectares relative to perimeter crews. The reduction is `(6197 − 4183) / 6197 = 32.5%`. Adaptive crews did better in 40 trials, tied in two and did worse in 18. For example, at cell 2784 with repeat code 123, perimeter crews limited the fire to 12 ha while adaptive crews reached 18 ha.

The adaptive strategy used more resources. It completed 2,200 firebreaks and travelled 1,035,864 m in total, compared with 1,816 breaks and 999,669 m for perimeter crews. The planner favours protecting land even when that requires more movement.

## Reading the CSV

Each row records a start cell, repeat code, wind speed, direction of travel clockwise from north and relative humidity. Each strategy has five outcomes.

| Suffix | Definition |
| --- | --- |
| `_ha` | Burning plus burned cells at 180 minutes, one hectare per cell |
| `_burned_ha` | Fully burned cells only, excluding active fire |
| `_out_min` | First ten-minute step with no active fire, in minutes. Blank if still burning at 180 minutes |
| `_travel_m` | Total simulated distance travelled by all units, rounded to metres per run |
| `_breaks` | Completed firebreak cells. Each uses 20 capacity points |

Fire went out in 34 adaptive runs and 31 perimeter runs. The median among runs that went out was 105 and 110 minutes respectively. Different subsets finished, so those times alone cannot establish faster containment. No unassisted fire went out by the deadline. Natural burnout also counts as fire out.

These are development scenarios on a single terrain grid. They measure simulated policy behaviour under the stated assumptions. The [spotting example](../docs/DEMO.md) is separate, and the [model holdout scores](../docs/MODEL.md) measure a different task.

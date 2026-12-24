# Five checks for fire spread

Run `npm run scenarios` in the Fireline folder to check all five scenarios without changing your saved workspace. The script computes fresh results from the supplied model and checks 15 location labels, initial risk totals and the first 10 minutes of spread.

## Check the dashboard by hand

Export your run first if you want to keep a copy. Applying a new scenario replaces your current simulation, dispatches and drill messages. You can also use a separate test account.

1. Open Live Wildfire Simulation. The prediction fields are above the map.
2. Enter one row below. Wind travels toward the stated angle, clockwise from north. Keep these values fixed and use Perimeter crews. Leave spot fires and automatic wind updates off.
3. Select Apply new scenario, then Apply settings. Stay at step 0 of 18.
4. Enable Fire Spread Risk. Enter each cell ID in the search field and click Find. Compare the Fire Spread Risk label in Selected location with the table.
5. Scroll to Fire risk outlook to compare the three area totals. Press Step Forward once and check the last table.

| Run | Start cell | Wind (m/s) | Toward (°) | Humidity (%) | Repeat code |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 1300 | 8 | 0 | 55 | 17 |
| 2 | 2345 | 10 | 180 | 30 | 88 |
| 3 | 2784 | 4 | 315 | 70 | 123 |
| 4 | 987 | 12 | 250 | 25 | 200 |
| 5 | 2156 | 7 | 45 | 45 | 55 |

## Step 0 · selected locations and total hectares

| Run | High | Moderate | Lower | High (ha) | Moderate (ha) | Lower (ha) |
| --- | --- | --- | --- | ---: | ---: | ---: |
| 1 | C1234 | C1365 | C1427 | 8 | 3 | 5 |
| 2 | C2473 | C2408 | C2218 | 5 | 5 | 6 |
| 3 | C2721 | C2718 | C2850 | 1 | 10 | 5 |
| 4 | C0921 | C0859 | C1116 | 5 | 8 | 3 |
| 5 | C2094 | C2154 | C2218 | 4 | 9 | 3 |

## Step 1 · 10 simulated minutes

| Run | Burning now (ha) | At risk (ha) | High risk (ha) |
| --- | ---: | ---: | ---: |
| 1 | 13 | 24 | 9 |
| 2 | 7 | 18 | 5 |
| 3 | 6 | 16 | 1 |
| 4 | 7 | 21 | 6 |
| 5 | 8 | 21 | 4 |

Scores rank relative spread risk. These checks verify repeatability of the software. Real-world forecast accuracy requires independent observations.

# Pulse Schools

Which Chicago public schools beat the odds for the students they serve? Part of the Pulse suite, next to
[Pulse](https://firelordray.github.io/city-scorecard/) (neighborhoods) and Pulse Rent (buildings).

For attendance, 11th grade SAT and 4-year graduation, every comparable school is placed by its share of
low-income students. A straight line through them gives the expected result; schools more than one typical
miss above it "beat the odds". Correlation, not cause: the page explains the caveats.

## Data (all public, City of Chicago data portal)

| What | Dataset | Covers |
|---|---|---|
| Attendance, SAT, graduation | [School Progress Reports SY2425](https://data.cityofchicago.org/d/twrw-chuq) | built on 2023-24 data |
| Low-income share, enrollment | [School Profile Information SY2324](https://data.cityofchicago.org/d/cu4u-b4d9) | school year column reads 2022-2023 |
| Neighborhood income (context) | [ACS 5 Year Data by Community Area](https://data.cityofchicago.org/d/t68z-cikk) | ACS 2019-2023 |
| Neighborhood shapes | [Boundaries - Community Areas](https://data.cityofchicago.org/d/igwz-8jzy) | current |

The app reads only `public/snapshot.json`. Refresh it with `npm run snapshot` when CPS publishes a new year
(update the dataset IDs in `scripts/snapshot.js`).

## Run

```
npm ci
npm run dev       # local
npm test          # scoring and matching tests
npm run build
```

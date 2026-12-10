# Token Launch Radar

![make.fun bounty](https://make.fun/badge/token-radar-01.svg)
![rank](https://make.fun/badge/token-radar-01/dieuducle800-hash/token-launch-radar/rank.svg)
![reward](https://make.fun/badge/token-radar-01/dieuducle800-hash/token-launch-radar/reward.svg)

Entry for the make.fun bounty [Build the best token launch radar](https://make.fun/bounty/token-radar-01).

Reads the sealed DefiLlama snapshot, finds protocols with no token recorded
(excluding wrapped/staked/bridged products of assets that already trade), and
ranks 208 of them by implied value: TVL × category multiple (learned from
token-recorded comparables in the same snapshot) × relative 7-day momentum ×
maturity × chain breadth. Covers all 40 watchlist protocols.

The dashboard (`dashboard/`) is a static offline page with a sortable board,
protocol detail views, and filters. Each protocol carries a 6-step,
costed farm plan with an exit rule. "No token recorded" is a statement about
the snapshot, not a prediction that a token will launch.

Run locally:

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

MIT licensed.

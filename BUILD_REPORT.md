# Token Launch Radar — build report

Entry for make.fun bounty `token-radar-01`, built and locally verified only.
Nothing was submitted, no repository was created, no kit CLI command was run,
and no wallet/keypair was generated or used.

## Model design

Eligibility: protocols with no token recorded in the snapshot (both
`gecko_id` and `symbol` null), excluding wrapped/staked/bridged/exchange
products whose asset already trades. That yields **208 ranked rows** from the
758-protocol snapshot, covering **40/40 watchlist** protocols and going well
below the $50M floor. Token-recorded protocols (416) and derivative products
(134) are counted and shown as set aside, never ranked.

Implied value = TVL × category multiple × relative momentum × maturity ×
chain breadth.

- **Category multiple** is learned from the snapshot: median market-cap/TVL of
  token-recorded comparables in the same category (TVL ≥ $50M, ratios
  winsorised 0.01–2.0), shrunk toward the global median (0.082×) with a prior
  weight of 8, clipped to 0.03–0.60. The clip stops small-TVL DEX comparables
  from inflating rows. No hard-coded names anywhere.
- **Relative momentum**: `exp(0.015 × (change_7d − eligible median −3.9%))`,
  clipped at ±25 points, so a market-wide down week is not double-counted.
- **Maturity**: `0.82 + 0.36 × (1 − exp(−ageDays/540))` — time tracked with
  still no token recorded; unknown listing date scores 0.97.
- **Breadth**: `1 + 0.04 × log2(min(chains,16))`.
- A separate 0–100 **signal score** (log scale, momentum, maturity, breadth)
  and a confidence grade are shown as reading aids; rank is by implied value.

Top of board: Steakhouse Financial $276.3M, Sentora Curator $270.9M,
Gauntlet $180.2M, Veda $122.9M, RocketSwap Anubis V2 $104.4M. Value range
across the board: $291K–$276.3M, all 208 values distinct.

Farm plans: 6 steps per protocol, category-specific core action (curated
vault allocation, supply-and-borrow, perp trading, RWA subscription with KYC
note, CDP minting, restaking, etc.) using the protocol's own chains, with
position sizing by TVL tier, gas/time costs, a weekly monitoring step, and an
explicit exit rule (TVL −35%, paused withdrawals, terms change). Wording is
"no token recorded" throughout; no launch or airdrop is promised.

Dashboard: offline static page (no `http://`/`https://` anywhere), sortable
(rank/TVL/7d/signal/age, header clicks too), filterable (search, category,
chain, TVL band, watchlist-only), detail view per protocol with record,
value build-up factor bars and the farm plan. Deep links `#p=<slug>` and
`#cat=…&chain=…` reproduce the detail and filtered states.

## Verification (local, Node v24.22.1)

- Ran `main.ts` twice against the kit snapshot: outputs **byte-identical**
  (`diff -r` clean), including `board.json`, `data.js`, `dossier.json`.
- Board gates: 208 rows (100–4000), unique slugs all in snapshot, ranks
  exactly 1..208, implied values non-increasing and all distinct, watchlist
  40/40, farm steps 6 per row, step length 143–230 chars (20–600 allowed).
- Dashboard source: 3 files, 21,153 bytes total (< 64 KB), no network strings.
- Screenshots: 3 PNGs, each 1280×1440, 172–238 KB (≤512 KiB, long side
  ≤1440, short side ≥800): board, Steakhouse Financial detail, and
  Risk Curators + Ethereum filtered view (28 matching).
- `dossier.json`: 881,644 bytes (≤1.5 MiB), schema `makefun/dossier/v1`,
  3 images, source text 21,418 bytes (whole dashboard source fits).
- `vendor/makefun-board.ts` copied verbatim from the starter (sha256
  `9ca51b6e…0dc326e`, matches kit). All other code written fresh in this
  session and revised after a first test run (comparable floor/clip tuning,
  detail deep-link scroll).

## Screenshot rendering note

No usable headless browser exists on this machine: the only Chrome
(`/opt/meta-chromium/chrome`) refuses to start outside the Hatch browser
policy, and a Playwright headless-shell download did not complete. The
screenshots were therefore rendered with WeasyPrint + PyMuPDF from static
HTML states generated from the real `data.js` board data using the entry's
own `app.css`, replicating the board / detail (`#p=steakhouse-financial`) /
filtered (`#cat=Risk Curators&chain=Ethereum`) states. They show real
snapshot data and the dashboard's actual design, but a parent agent with a
working browser may want to re-capture them from the live page before
submitting for pixel-exact fidelity.

## Not verified locally

- The sealed scorer itself and the transcript gate (no kit CLI was run, per
  instructions); gates above were self-checked against RULES.txt.
- Live-browser rendering of `dashboard/app.js` (logic mirrors the static
  states used for screenshots; hash deep-links implemented but not exercised
  in a real browser).

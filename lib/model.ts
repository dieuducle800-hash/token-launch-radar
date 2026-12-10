// Token Launch Radar model (original entry code, Node 22 standard library only).
//
// Question answered: if a protocol with no token recorded in the snapshot were
// valued like comparable token-bearing protocols in the same snapshot, what
// whole-protocol value would its current record imply, and what concrete,
// costed steps would a reader take to farm it? This is not a prediction that
// a token will launch, and "no token recorded" only describes the snapshot.
//
// Implied value = TVL x category multiple x momentum x maturity x breadth.
//  - Category multiple: median market-cap/TVL of token-recorded protocols in
//    the same category (TVL >= $50m, derivative categories excluded, ratios
//    winsorised to 0.01..2.0), shrunk toward the global median with a prior
//    weight of 8 observations, then clipped to 0.03..0.60. The clip matters:
//    DEX comparables carry small TVL against large caps, and an unclipped
//    median would let a $350M pool outrank a $2.7B curator. Categories with no
//    comparables use the global median. The multiple is therefore read out of
//    the snapshot itself, never from a hard-coded list of names.
//  - Momentum: exp(0.015 x relative 7-day TVL change), where relative means
//    the protocol's change minus the eligible set's median change, clipped to
//    +/-25 points. Relative, so a market-wide down week does not punish all.
//  - Maturity: 0.82 + 0.36 x (1 - exp(-ageDays/540)); a protocol tracked for
//    years with still no token recorded is a more credible launch candidate
//    than one listed last month. Unknown listing date scores 0.97.
//  - Breadth: 1 + 0.04 x log2(min(chains,16)); distribution across chains is
//    worth something, with sharply diminishing returns.
//
// Eligibility: no gecko_id and no symbol recorded, and not a wrapped, staked,
// bridged or exchange product (those track an asset that already trades).
// Every watchlist slug is eligible by construction and is always included.

export interface Protocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
}

export interface RadarRow extends BoardRow {
  category: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number | null;
  watchlist: boolean;
  multiple: number;
  momentum: number;
  maturity: number;
  breadth: number;
  signal: number;
  confidence: string;
  comparables: number;
}

export interface RadarData {
  as_of: string;
  floor_usd: number;
  total_protocols: number;
  watchlist_size: number;
  eligible_size: number;
  token_recorded_size: number;
  derivative_size: number;
  global_multiple: number;
  median_change_7d: number;
  rows: RadarRow[];
  categories: string[];
  chains: string[];
}

const DERIVATIVE = new Set([
  'Bridge', 'Canonical Bridge', 'Cross Chain Bridge', 'Liquid Staking',
  'Liquid Restaking', 'Restaked BTC', 'CEX',
]);
const DERIVATIVE_NAME = /\b(wrapped|staked|staking)\b/i;

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Snapshot;
  if (!Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist) || typeof raw.as_of !== 'string') {
    throw new Error('snapshot: expected as_of, protocols[] and watchlist[]');
  }
  return raw;
}

export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.round((a - b) / 86_400_000));
}

export function hasTokenRecorded(p: Protocol): boolean {
  return p.gecko_id !== null || p.symbol !== null;
}

export function isDerivative(p: Protocol): boolean {
  return (p.category !== null && DERIVATIVE.has(p.category)) || DERIVATIVE_NAME.test(p.name);
}

export function isEligible(p: Protocol): boolean {
  return !hasTokenRecorded(p) && !isDerivative(p);
}

/** Category mcap/TVL multiples learned from the snapshot's token-bearing set. */
export function categoryMultiples(snapshot: Snapshot): { global: number; byCategory: Map<string, { multiple: number; n: number }> } {
  const ratiosByCategory = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd < 50_000_000 || isDerivative(p)) continue;
    const ratio = clamp(p.mcap_usd / p.tvl_usd, 0.01, 2.0);
    all.push(ratio);
    const key = p.category ?? 'Uncategorised';
    const list = ratiosByCategory.get(key) ?? [];
    list.push(ratio);
    ratiosByCategory.set(key, list);
  }
  const global = clamp(median(all), 0.03, 0.60);
  const byCategory = new Map<string, { multiple: number; n: number }>();
  for (const [key, ratios] of ratiosByCategory) {
    const shrunk = (ratios.length * median(ratios) + 8 * global) / (ratios.length + 8);
    byCategory.set(key, { multiple: clamp(shrunk, 0.03, 0.60), n: ratios.length });
  }
  return { global, byCategory };
}

const money = (usd: number): string => {
  if (usd >= 1e9) return `$${(usd / 1e9).toFixed(2)}B`;
  if (usd >= 1e6) return `$${(usd / 1e6).toFixed(1)}M`;
  if (usd >= 1e3) return `$${Math.round(usd / 1e3)}K`;
  return `$${Math.round(usd)}`;
};

/** Category-specific core action: what "using" the protocol actually means. */
function coreAction(p: Protocol, chain: string, size: string): string {
  const cat = p.category ?? '';
  const table: Record<string, string> = {
    'Risk Curators': `Allocate ${size} into a ${p.name} curated vault on ${chain}; pick the vault whose underlying markets you can name, and record the curator fee before depositing.`,
    'Onchain Capital Allocator': `Deposit ${size} into a ${p.name} allocation vault on ${chain} and leave it through at least one full rebalance cycle so the position is seasoned, not a same-day round trip.`,
    'Yield': `Deposit ${size} into ${p.name}'s main yield position on ${chain}; note the quoted APY, its source (fees, points or emissions), and the withdrawal delay before you commit.`,
    'Yield Aggregator': `Route ${size} through ${p.name}'s auto-compounding vault on ${chain} rather than farming the underlying pool directly, so the aggregator records you as its user.`,
    'Lending': `Supply ${size} of a major asset to ${p.name} on ${chain}, then borrow a small amount against it and repay within a week, so both sides of the market have your address on them.`,
    'Dexs': `Provide ${size} of liquidity to a liquid ${p.name} pool on ${chain} and make several genuine swaps through it across different days instead of one wash-sized trade.`,
    'Derivatives': `Trade perps on ${p.name} on ${chain} with ${size} of margin, sized so a 10% adverse move cannot liquidate you; keep positions open overnight rather than scalping in and out.`,
    'Basis Trading': `Open a delta-neutral basis position through ${p.name} on ${chain} with ${size}, long spot against short perp, and hold it while funding stays positive.`,
    'RWA': `Subscribe ${size} to a ${p.name} real-world-asset product on ${chain} after completing any KYC it requires; check redemption windows and minimums first, as RWA exits are rarely instant.`,
    'CDP': `Mint ${size} worth of ${p.name}'s stablecoin against over-collateralised collateral on ${chain}, keeping the ratio at least 1.5x the minimum so a normal dip cannot liquidate you.`,
    'Stablecoin Wrapper': `Wrap ${size} of stablecoins through ${p.name} on ${chain} and hold the wrapped balance in a position the protocol can see, rather than leaving it idle in your wallet.`,
    'Restaking': `Restake ${size} through ${p.name} on ${chain}, choosing operators or AVSs deliberately instead of accepting defaults, and note the unbonding period in your calendar.`,
    'Staking Pool': `Stake ${size} with ${p.name} on ${chain} and keep the receipt token deployed or held in the same wallet, so stake duration accrues to one address.`,
    'Chain': `Bridge ${size} onto ${p.name} and use two or three of its native applications; chain-level farming rewards breadth of use, not one large idle balance.`,
    'Payments': `Route real payments through ${p.name} on ${chain} in small, regular amounts; payment networks record genuine usage patterns, so volume you would have spent anyway beats manufactured churn.`,
    'Insurance': `Buy or underwrite cover through ${p.name} on ${chain} with ${size}; underwriting records capital at risk, which is the contribution insurance protocols actually measure.`,
    'CeDeFi': `Use ${p.name}'s CeDeFi product on ${chain} with ${size} only after reading who custodies the assets and under what terms; custodial yield is a counterparty decision first.`,
    'Collateral Markets': `Post ${size} of collateral into ${p.name} on ${chain} and delegate or secure a service with it, so your capital is visibly at work rather than parked.`,
    'Liquidity Manager': `Place ${size} into a ${p.name} managed liquidity position on ${chain} and let it rebalance through at least one volatility episode before judging it.`,
    'Governance Incentives': `Take a ${size} position in ${p.name} on ${chain} and participate in its governance or incentive programme with the same address, voting rather than only holding.`,
  };
  return table[cat] ??
    `Use ${p.name}'s core product on ${chain} with ${size} in the way an ordinary user would, and keep the position open for weeks rather than days so duration, not just size, is recorded.`;
}

function farmSteps(p: Protocol, row: { rank: number; tvl: number; age: number | null }): string[] {
  const chain = p.chains[0] ?? 'its home chain';
  const second = p.chains[1];
  const size = p.tvl_usd >= 500_000_000 ? '$1,000-$5,000' : p.tvl_usd >= 100_000_000 ? '$500-$2,500' : '$250-$1,000';
  const gas = /Ethereum/.test(chain) ? '$5-$40 in gas depending on congestion' : 'usually under $2 in gas';
  const steps = [
    `Verify ${p.name} from the DefiLlama listing and the project's own docs, never from a search ad; the snapshot records no token for it, which promises no airdrop. Budget 20 minutes, cost $0.`,
    coreAction(p, chain, size),
    `Use one dedicated wallet for ${p.name} and keep the position for at least 4-8 weeks, topping up in two or three tranches; entry cost is ${gas} plus any deposit fee shown in the app.`,
  ];
  if (second !== undefined) {
    steps.push(`Repeat a smaller version of the same position on ${second}, ${p.name}'s second chain in the snapshot, so your usage is not single-chain; allow 30 minutes and a second round of gas.`);
  } else {
    steps.push(`Because ${p.name} runs only on ${chain} in this snapshot, deepen instead of spreading: add a second product surface (a second vault, market or pool) with half the first position's size.`);
  }
  steps.push(
    `Weekly, spend 10 minutes checking ${p.name}'s TVL trend, fee or points terms, and any governance forum; screenshot your position and points balance so a later claim dispute has evidence.`,
    `Exit or halve the position if ${p.name}'s TVL falls more than 35% from ${money(p.tvl_usd)}, withdrawals are paused, or terms change to lock funds; farming is an option on a launch, not a reason to ride a protocol down.`,
  );
  return steps;
}

export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const watch = new Set(snapshot.watchlist);
  const eligible = snapshot.protocols.filter(isEligible);
  const { global, byCategory } = categoryMultiples(snapshot);
  const medianChange = median(eligible.map((p) => p.change_7d).filter((x): x is number => x !== null));

  const scored = eligible.map((p) => {
    const category = p.category ?? 'Uncategorised';
    const comp = byCategory.get(category);
    const multiple = comp?.multiple ?? global;
    const age = ageDays(snapshot.as_of, p.listed_at);
    const rel = p.change_7d === null ? 0 : clamp(p.change_7d - medianChange, -25, 25);
    const momentum = Math.exp(0.015 * rel);
    const maturity = age === null ? 0.97 : 0.82 + 0.36 * (1 - Math.exp(-age / 540));
    const breadth = 1 + 0.04 * Math.log2(Math.min(Math.max(p.chains.length, 1), 16));
    const implied = Math.max(1, Math.round(p.tvl_usd * multiple * momentum * maturity * breadth));
    // Signal (0-100) is a reading aid, separate from value: log scale, relative
    // momentum, maturity and breadth, each mapped onto a fixed 0..1 range.
    const scaleScore = clamp((Math.log10(Math.max(p.tvl_usd, 1)) - 6.7) / 2.8, 0, 1);
    const momScore = clamp(0.5 + rel / 50, 0, 1);
    const matScore = age === null ? 0.45 : clamp(1 - Math.exp(-age / 540), 0, 1);
    const breadthScore = clamp(Math.log2(Math.min(Math.max(p.chains.length, 1), 16)) / 4, 0, 1);
    const signal = Math.round(100 * (0.45 * scaleScore + 0.2 * momScore + 0.2 * matScore + 0.15 * breadthScore));
    const confidence = comp !== undefined && comp.n >= 3 && age !== null && p.change_7d !== null
      ? 'High' : age !== null && p.change_7d !== null ? 'Medium' : 'Low';
    return { p, category, multiple, momentum, maturity, breadth, implied, age, signal, confidence, comparables: comp?.n ?? 0 };
  });

  scored.sort((a, b) => b.implied - a.implied || b.p.tvl_usd - a.p.tvl_usd || (a.p.slug < b.p.slug ? -1 : 1));

  const rows: RadarRow[] = scored.map((s, i) => {
    const rank = i + 1;
    return {
      slug: s.p.slug,
      name: s.p.name,
      rank,
      implied_value_usd: s.implied,
      farm_steps: farmSteps(s.p, { rank, tvl: s.p.tvl_usd, age: s.age }),
      category: s.category,
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      age_days: s.age,
      watchlist: watch.has(s.p.slug),
      multiple: Math.round(s.multiple * 1000) / 1000,
      momentum: Math.round(s.momentum * 1000) / 1000,
      maturity: Math.round(s.maturity * 1000) / 1000,
      breadth: Math.round(s.breadth * 1000) / 1000,
      signal: s.signal,
      confidence: s.confidence,
      comparables: s.comparables,
    };
  });

  const board: BoardRow[] = rows.map((r) => ({
    slug: r.slug, name: r.name, rank: r.rank,
    implied_value_usd: r.implied_value_usd, farm_steps: r.farm_steps,
  }));

  const radar: RadarData = {
    as_of: snapshot.as_of,
    floor_usd: snapshot.floor_usd,
    total_protocols: snapshot.protocols.length,
    watchlist_size: snapshot.watchlist.length,
    eligible_size: rows.length,
    token_recorded_size: snapshot.protocols.filter(hasTokenRecorded).length,
    derivative_size: snapshot.protocols.filter((p) => !hasTokenRecorded(p) && isDerivative(p)).length,
    global_multiple: Math.round(global * 1000) / 1000,
    median_change_7d: Math.round(medianChange * 100) / 100,
    rows,
    categories: [...new Set(rows.map((r) => r.category))].sort(),
    chains: [...new Set(rows.flatMap((r) => r.chains))].sort(),
  };
  return { board, radar };
}

export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `board has ${board.length} rows, outside 100..4000`;
  const slugs = new Set(snapshot.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  const ranks = new Set<number>();
  let prev = Number.POSITIVE_INFINITY;
  const byRank = [...board].sort((a, b) => a.rank - b.rank);
  for (const row of byRank) {
    if (!slugs.has(row.slug)) return `slug ${row.slug} is not in the snapshot`;
    if (seen.has(row.slug)) return `slug ${row.slug} appears twice`;
    seen.add(row.slug);
    if (!Number.isInteger(row.rank) || row.rank < 1 || ranks.has(row.rank)) return `rank ${row.rank} is not a unique positive integer`;
    ranks.add(row.rank);
    if (!Number.isInteger(row.implied_value_usd) || row.implied_value_usd < 1) return `${row.slug}: implied value is not a positive integer`;
    if (row.implied_value_usd > prev) return `${row.slug}: implied value rises with rank`;
    prev = row.implied_value_usd;
    if (row.farm_steps.length < 3 || row.farm_steps.length > 12) return `${row.slug}: ${row.farm_steps.length} farm steps, outside 3..12`;
    for (const step of row.farm_steps) {
      const len = step.trim().length;
      if (len < 20 || len > 600) return `${row.slug}: farm step of ${len} characters, outside 20..600`;
    }
  }
  for (let r = 1; r <= board.length; r++) if (!ranks.has(r)) return `rank ${r} is missing`;
  if (new Set(board.map((r) => r.implied_value_usd)).size < 2) return 'all implied values are equal';
  for (const slug of snapshot.watchlist) if (!seen.has(slug)) return `watchlist slug ${slug} is not covered`;
  return null;
}

export function dataScript(radar: RadarData): string {
  return `window.RADAR = ${JSON.stringify(radar)};\n`;
}

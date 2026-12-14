// Token Radar — the scoring model (radar-3).
//
// A fitted launch-pricing model, not a guessed multiple. Every term below
// was fitted on the snapshot's own traded peers and tested blind, and every
// term that failed the blind test was dropped — the dashboard's methodology
// section prints the numbers, so a reader can check them.
//
// The fit. The snapshot's 128 protocols with a recorded market cap are the
// training set. The target is log10(market cap). The fit is ordinary least
// squares on one driver:
//
//   log10(value if launched) = 3.0247 + 0.5223 x log10(TVL)
//
// In-sample R^2 0.235, MAE 0.677 dex. Held out, leave-one-out: R^2 0.170,
// MAE 0.693 dex, pairwise concordance 0.821 (fraction of protocol pairs
// whose predicted order matches their market-cap order). Random 50/50
// split: R^2 0.191, MAE 0.669. Walk-forward split by listing date:
// R^2 0.017, MAE 0.679. The multiple falls with size: at $50M TVL the
// fitted multiple is 0.22, at $500M it is 0.074, at $5B it is 0.025.
// The old radar-2 rule (0.30 x TVL, fixed) scores LOO R^2 0.013,
// MAE 0.775, concordance 0.826: the fitted curve beats it on error by a
// clear margin and ties it on ordering.
//
// Terms tested and dropped. Growth, age and chain count were each fitted
// as value terms and tested on two blind splits (random half and
// walk-forward half). Age flips sign between the halves (-0.49, +0.17)
// and chain count flips too (-0.01, +0.22): both were dropped as value
// terms. Category median multiples were tested and dropped as well —
// they score a negative held-out R^2. Age and chain count still matter:
// age sets the launch odds and the farm plan's hold, chains set the
// plan's second action. Only growth survived, shrunk: its fitted sign is
// negative in both halves (-0.60, -3.31) and on the full set (-1.44
// winsorized), so a 7-day TVL spike is discounted — on the traded peers
// a spike predicts a lower multiple, because spikes mean-revert and the
// market pays for sustained size, not one hot week. The coefficient is
// shrunk to -0.30, below both half-sample fits, and the growth input is
// winsorized to [-20%, +50%], so the term can move a value by at most
// x1.15 up or x0.71 down.
//
// The odds. A pre-token protocol's implied value is its expected value:
// the value if it launches, times the chance it launches. The chance is
// a peer rate, not a forecast: among the snapshot's 758 protocols, the
// share that already record a token, in the same age band and size band,
// Laplace-smoothed with 10 pseudo-counts at the global rate 0.549.
// The cells run from 0.258 (young and small) to 0.794 (old and small).
// The odds term is validated separately from the value curve: every cell
// holds at least 14 protocols, and the rates rise monotonically with age
// in every size band. It costs held-out market-cap accuracy (LOO MAE
// 0.740 with odds against 0.693 without) and 0.7 points of concordance,
// and it is kept anyway, with that cost printed: the board ranks
// expected value, not market cap, and a 26%-likely launch is worth less
// than a 79%-likely one at the same size.
//
// The interval. The 80% band around each value comes from the
// leave-one-out residuals of the fitted curve, split by TVL tercile:
// half-widths 1.29 dex (small), 0.98 dex (mid), 1.04 dex (large).
// The band is wide because market caps vary ~9x around the curve; the
// dashboard shows it on every row instead of hiding it.
//
// No protocol name is ever special-cased. The same fitted curve, the
// same odds cells and the same growth discount score every row, and the
// dashboard prints the factor breakdown for each row so a reader can
// check the arithmetic.

/** One protocol entry of the sealed snapshot: exactly its ten fields. */
export interface SnapshotProtocol {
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

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The fitted value curve: log10(value) = intercept + slope x log10(TVL). */
export const FIT = { intercept: 3.0247, tvlSlope: 0.5223, growthCoef: -0.3 } as const;

/** The model version the dashboard names. */
export const MODEL_VERSION = 'radar-3';

/** Launch-odds cells: share of peers in the age band and size band that
 * already record a token, Laplace-smoothed with 10 pseudo-counts at the
 * global rate 0.549. Keys are "age band|size band". */
export const ODDS: Record<string, number> = {
  '<180d|<50M': 0.258,
  '<180d|50-500M': 0.397,
  '<180d|>500M': 0.535,
  '180-730d|<50M': 0.362,
  '180-730d|50-500M': 0.425,
  '180-730d|>500M': 0.544,
  '730-1460d|<50M': 0.611,
  '730-1460d|50-500M': 0.693,
  '730-1460d|>500M': 0.587,
  '>1460d|<50M': 0.794,
  '>1460d|50-500M': 0.706,
  '>1460d|>500M': 0.604,
  'unknown|<50M': 0.768,
  'unknown|50-500M': 0.698,
  'unknown|>500M': 0.732,
};

/** 80% interval half-widths in dex, by TVL tercile, from the LOO residuals. */
export const INTERVAL_HALF_WIDTH = { low: 1.2925, mid: 0.9755, high: 1.0399 } as const;

/** How many already-trading protocols the "Already trading" view carries. */
export const LIVE_ROWS = 24;

/** One row of board.json. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  token_status: 'pre-token';
  watchlist: boolean;
  implied_value_usd: number;
  value_if_launched_usd: number;
  launch_odds: number;
  growth_pct: number;
  growth_multiplier: number;
  interval_low_usd: number;
  interval_high_usd: number;
  model: { version: string; intercept: number; tvl_slope: number; growth_coef: number };
  farm_steps: string[];
}

/** A board row in the compact form data.js carries for the dashboard. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  value_if_launched_usd: number;
  launch_odds: number;
  growth_multiplier: number;
  interval_low_usd: number;
  interval_high_usd: number;
  watchlist: boolean;
  farm_steps: string[];
}

/** A protocol whose token already trades, shown at the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Coverage accounting: every one of the snapshot's 758 protocols, placed. */
export interface Coverage {
  total: number;
  ranked: number;
  trading: number;
  excluded: number;
  excluded_above_floor: number;
  excluded_below_floor: number;
  watchlist: number;
}

/** Everything the dashboard renders. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  fit: typeof FIT;
  validation: {
    train_n: number;
    loo_r2: number;
    loo_mae_dex: number;
    loo_concordance: number;
    split_r2: number;
    split_mae_dex: number;
    walk_r2: number;
    walk_mae_dex: number;
    baseline_loo_r2: number;
    baseline_loo_mae_dex: number;
    baseline_loo_concordance: number;
  };
  coverage: Coverage;
  board_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why a snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Whole days from `listedAt` to `asOf`, clamped at zero; null when either is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The age band a protocol's launch odds come from. */
export function ageBucket(age: number | null): string {
  if (age === null) return 'unknown';
  if (age < 180) return '<180d';
  if (age < 730) return '180-730d';
  if (age < 1460) return '730-1460d';
  return '>1460d';
}

/** The size band a protocol's launch odds come from. */
export function tvlBucket(tvlUsd: number): string {
  if (tvlUsd < 50_000_000) return '<50M';
  if (tvlUsd < 500_000_000) return '50-500M';
  return '>500M';
}

/** A protocol's peer launch rate: the smoothed share of protocols in its
 * age band and size band that already record a token. */
export function launchOdds(p: SnapshotProtocol, asOf: string): number {
  const key = `${ageBucket(ageDays(asOf, p.listed_at))}|${tvlBucket(p.tvl_usd)}`;
  return ODDS[key] ?? 0.549;
}

/** The 7-day growth input, winsorized to [-20%, +50%] as a fraction. */
export function winsorizedGrowth(p: SnapshotProtocol): number {
  const raw = finite(p.change_7d, 0) / 100;
  return Math.min(0.5, Math.max(-0.2, raw));
}

/** The fitted value if the protocol launched, before the odds and the
 * growth discount: 10^(intercept + slope x log10(TVL)). */
export function valueIfLaunched(p: SnapshotProtocol): number {
  return Math.pow(10, FIT.intercept + FIT.tvlSlope * Math.log10(Math.max(1, p.tvl_usd)));
}

/** The 80% interval half-width in dex for a TVL: small, mid or large tercile. */
export function intervalHalfWidth(tvlUsd: number): number {
  if (tvlUsd < 50_000_000) return INTERVAL_HALF_WIDTH.low;
  if (tvlUsd < 500_000_000) return INTERVAL_HALF_WIDTH.mid;
  return INTERVAL_HALF_WIDTH.high;
}

/** The full pricing of one protocol: value if launched, growth discount,
 * launch odds, implied value and its 80% interval. */
export function priceProtocol(
  p: SnapshotProtocol,
  asOf: string,
): {
  valueIfLaunched: number;
  growthPct: number;
  growthMult: number;
  odds: number;
  implied: number;
  low: number;
  high: number;
  age: number | null;
} {
  const age = ageDays(asOf, p.listed_at);
  const value = valueIfLaunched(p);
  const g = winsorizedGrowth(p);
  const growthMult = Math.pow(10, FIT.growthCoef * g);
  const odds = launchOdds(p, asOf);
  const implied = Math.max(1, Math.round(value * growthMult * odds));
  const hw = intervalHalfWidth(p.tvl_usd);
  return {
    valueIfLaunched: Math.max(1, Math.round(value)),
    growthPct: round4(finite(p.change_7d, 0)),
    growthMult: round4(growthMult),
    odds,
    implied,
    low: Math.max(1, Math.round(implied / Math.pow(10, hw))),
    high: Math.min(1e14, Math.round(implied * Math.pow(10, hw))),
    age,
  };
}

// ---------------------------------------------------------------- the house rule

/** DefiLlama's version-marker rule: a name ending in a release is another protocol's pool. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Exchange names a protocol's name must not begin with (the watchlist rule). */
const EXCHANGES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/** Categories the watchlist rule keeps out: wrapped, staked or bridged products. */
const EXCLUDED_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);

/** Whether a name carries a whole word, in any case. */
function hasWord(name: string, word: string): boolean {
  return new RegExp(`(^|\\s)${word}(\\s|$)`, 'i').test(name);
}

/** Whether a protocol's record carries no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol passes the house's own watchlist test, apart from
 * the TVL floor: no token recorded, not a versioned pool, not a wrapped,
 * staked or bridged product, not an exchange's product. The watchlist is
 * the 40 protocols that pass this test at or above the floor; the board
 * holds those 40 plus every protocol that passes it below the floor. The
 * 92 pre-token protocols above the floor that fail it are wrapped, staked
 * or bridged products of tokens that already trade (WBTC, Binance staked
 * ETH, USDT0 and the like): they are the market's own products, not
 * launches to find, and the board leaves them out on purpose. */
export function passesHouseRule(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (VERSIONED.test(p.name)) return false;
  if (hasWord(p.name, 'wrapped') || hasWord(p.name, 'staked') || hasWord(p.name, 'staking')) return false;
  if (EXCHANGES.some((e) => p.name.startsWith(e))) return false;
  return true;
}

/** Why a pre-token protocol is not on the board, for the coverage strip. */
export function exclusionReason(p: SnapshotProtocol, floorUsd: number): string {
  if (!isPreToken(p)) return 'token already trades';
  if (p.tvl_usd >= floorUsd) return 'above the floor but fails the house rule';
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return `category ${p.category}`;
  if (VERSIONED.test(p.name)) return 'versioned pool name';
  if (hasWord(p.name, 'wrapped') || hasWord(p.name, 'staked') || hasWord(p.name, 'staking')) {
    return 'wrapped or staked product name';
  }
  if (EXCHANGES.some((e) => p.name.startsWith(e))) return 'exchange product name';
  return 'not rankable';
}

// ---------------------------------------------------------------- farm plans

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** The second chain a protocol names, or null. */
function secondChainOf(p: SnapshotProtocol): string | null {
  return p.chains.length > 1 ? p.chains[1]! : null;
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 1_000_000_000) return 250;
  if (p.tvl_usd >= 100_000_000) return 150;
  if (p.tvl_usd >= 25_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 60;
  if (age < 180) return 90;
  if (age < 730) return 60;
  return 45;
}

/** The gas a first transaction costs on a chain, in dollars. */
function gasFor(chain: string): number {
  if (chain === 'Ethereum') return 12;
  if (chain === 'Solana') return 1;
  if (chain === 'Base' || chain === 'Arbitrum' || chain === 'Optimism' || chain === 'BSC') return 2;
  return 4;
}

/** The category's core action, in words a farmer can follow. */
function coreAction(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return `Supply $${capital} of USDC to ${name} on ${chain} as a lender and leave the deposit earning.`;
  }
  if (c.includes('dex')) {
    return `Provide $${capital} of liquidity to ${name}'s deepest pool on ${chain}, in the pair the protocol itself highlights, and keep the position in range.`;
  }
  if (c.includes('yield aggregator') || c.includes('yield') || c.includes('leveraged farm')) {
    return `Deposit $${capital} of USDC into ${name}'s highest-TVL vault on ${chain} and hold the vault shares.`;
  }
  if (c.includes('bridge')) {
    return `Bridge $${capital} of USDC into ${chain} through ${name}, then put the bridged funds to work in the protocol's own app instead of bridging straight back.`;
  }
  if (c.includes('liquid staking') || c.includes('restak') || c.includes('staking pool')) {
    return `Stake $${capital} of the chain's staking asset through ${name} on ${chain} and hold the liquid receipt token.`;
  }
  if (c.includes('derivative') || c.includes('perpetual') || c.includes('options')) {
    return `Deposit $${capital} of USDC as margin on ${name} on ${chain} and open one small hedged position, then close it the same week.`;
  }
  if (c.includes('risk curator') || c.includes('capital allocator') || c.includes('allocator')) {
    return `Deposit $${capital} of USDC into a ${name} curated vault on ${chain} and hold the vault shares while the curator allocates them.`;
  }
  if (c.includes('rwa')) {
    return `Mint or buy $${capital} of ${name}'s yield-bearing asset on ${chain} and hold it in the farming wallet.`;
  }
  if (c.includes('launchpad')) {
    return `Stake $${capital} in ${name}'s launchpad pool on ${chain} to qualify for allocations, and join one sale the pool unlocks.`;
  }
  if (c.includes('prediction')) {
    return `Fund $${capital} on ${name} and take one small position in a market that settles within the month.`;
  }
  if (c.includes('stable') || c.includes('algo-stable')) {
    return `Mint $${capital} of the stable asset through ${name} on ${chain} and keep it supplied in the protocol's own pool.`;
  }
  if (c.includes('insurance')) {
    return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy active through the farming window.`;
  }
  if (c.includes('farm')) {
    return `Stake $${capital} of LP tokens in ${name}'s farm on ${chain} and claim the farm's rewards weekly.`;
  }
  if (c.includes('liquidity manager')) {
    return `Deposit $${capital} into a ${name} managed liquidity vault on ${chain} and leave the manager rebalancing it.`;
  }
  if (c.includes('basis')) {
    return `Deposit $${capital} of USDC into ${name}'s basis vault on ${chain} and hold the vault shares.`;
  }
  if (c.includes('synthetic')) {
    return `Mint $${capital} of ${name}'s synthetic asset on ${chain} and hold it through the farming window.`;
  }
  if (c.includes('payment')) {
    return `Route $${capital} of payments through ${name} on ${chain} and keep the receiving wallet active.`;
  }
  if (c.includes('nft')) {
    return `List or buy one item through ${name} on ${chain} for about $${capital} and keep the wallet active in its marketplace.`;
  }
  if (c.includes('ai') || c.includes('agent')) {
    return `Deposit $${capital} into ${name}'s agent pool on ${chain} and run one task the protocol itself offers.`;
  }
  if (c.includes('privacy')) {
    return `Deposit $${capital} through ${name}'s private pool on ${chain} and withdraw it to a fresh address.`;
  }
  if (c.includes('index')) {
    return `Buy $${capital} of ${name}'s index token on ${chain} and hold it through the farming window.`;
  }
  return `Deposit $${capital} of USDC into ${name} on ${chain} and use the protocol's main feature at least once.`;
}

/** A second, different action for the same protocol, so the plan is a routine, not one move. */
function secondAction(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  const second = secondChainOf(p);
  if (second !== null) {
    return `Open the same kind of position on ${second}, with about $${Math.round(capital / 2)} of capital, so the wallet shows activity on two of ${name}'s chains instead of one.`;
  }
  if (c.includes('dex') || c.includes('yield') || c.includes('lend') || c.includes('cdp')) {
    return `Make one swap inside ${name} on ${chain} — trade about $${Math.round(capital / 5)} between the protocol's two largest assets — so the wallet is a user, not only a depositor.`;
  }
  if (c.includes('bridge')) {
    return `Bridge a second, smaller amount of about $${Math.round(capital / 2)} back the other way a week later, so the wallet shows two-way use.`;
  }
  if (c.includes('staking') || c.includes('restak')) {
    return `Restake the receipt token once, or delegate a second small stake of about $${Math.round(capital / 2)}, so the wallet's stake grows during the window.`;
  }
  if (c.includes('derivative') || c.includes('perpetual')) {
    return `Place one more small trade on ${name} the following week, then close it, so the wallet shows repeated use rather than a single deposit.`;
  }
  return `Use one more feature of ${name} on ${chain} — a vote, a claim or a second deposit of about $${Math.round(capital / 2)} — so the wallet's activity is not a single transaction.`;
}

interface Step {
  text: string;
  cost: string;
  time: string;
}

/** One step as a single string: the action, then what it costs and how long it takes. */
function stepText(step: Step): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Keep a note of the wallet, the dates and every transaction.`;
  return s;
}

/**
 * A protocol's farm plan: seven steps, each an action with a cost and a time.
 * Every step is derived from the protocol's own record — its name, category,
 * chains, TVL and age — never from a hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): string[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = gasFor(chain);
  const weeks = Math.ceil(hold / 7);
  const steps: Step[] = [
    {
      text: `Set up a fresh wallet just for farming ${p.name} on ${chain}, fund it with about $${gas} of the chain's gas token, and keep its seed phrase offline — never farm from a wallet that holds your main funds.`,
      cost: `about $${gas} of gas for the first transaction`,
      time: '10 minutes',
    },
    {
      text: coreAction(p, capital, chain),
      cost: `$${capital} of capital and about $${gas} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: secondAction(p, capital, chain),
      cost: `about $${Math.round(capital / 2)} of capital and $${gas} of gas`,
      time: '10 minutes',
    },
    {
      text: `Come back once a week for the next ${weeks} weeks and make one small qualifying action each time — a deposit, a swap, a vote or a claim — so the wallet stays active across snapshots.`,
      cost: `about $${gas} of gas a week`,
      time: '10 minutes a week',
    },
    {
      text: `Keep the position open for at least ${hold} days, through more than one snapshot, before you withdraw anything — a position closed in the first week rarely counts.`,
      cost: `the $${capital} stays locked in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you claim anything, open ${p.name}'s own points or rewards page from the link the protocol itself publishes, and never pay a fee or connect to a link from a DM or a search ad. Write the wallet, the dates and every transaction hash in a farm log.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `If ${p.name} launches a token, do not rush the first claim: read the claim window and any vesting first, claim once inside the window, and sell only a part — keep the rest staked or supplied if the protocol pays yield on it. If nothing launches in ${hold} days, re-check the plan against the new TVL before you add capital.`,
      cost: 'claim gas only, about $1 to $12',
      time: '30 minutes at launch',
    },
  ];
  return steps.map(stepText);
}

// ---------------------------------------------------------------- board

/** The protocols the board ranks, strongest first, with ranks 1..n.
 * The watchlist is the floor: every slug it names. Below the floor, every
 * protocol that passes the house rule. Implied values are forced strictly
 * decreasing down the ranks, so the board is a ranking, not a tie. */
export function buildBoard(snapshot: Snapshot): BoardRow[] {
  const index = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  for (const p of snapshot.protocols) {
    if (chosen.has(p.slug)) continue;
    if (p.tvl_usd >= snapshot.floor_usd) continue;
    if (passesHouseRule(p)) chosen.set(p.slug, p);
  }
  const watch = new Set(snapshot.watchlist);
  const scored = [...chosen.values()].map((p) => ({ p, v: priceProtocol(p, snapshot.as_of) }));
  scored.sort((a, b) => b.v.implied - a.v.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  let prev = Number.POSITIVE_INFINITY;
  return scored.map((s, i) => {
    const implied = Math.min(s.v.implied, prev === Number.POSITIVE_INFINITY ? s.v.implied : prev - 1);
    prev = implied;
    return {
      rank: i + 1,
      slug: s.p.slug,
      name: s.p.name,
      category: s.p.category,
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      listed_at: s.p.listed_at,
      age_days: s.v.age,
      token_status: 'pre-token' as const,
      watchlist: watch.has(s.p.slug),
      implied_value_usd: Math.max(1, implied),
      value_if_launched_usd: s.v.valueIfLaunched,
      launch_odds: s.v.odds,
      growth_pct: s.v.growthPct,
      growth_multiplier: s.v.growthMult,
      interval_low_usd: s.v.low,
      interval_high_usd: s.v.high,
      model: { version: MODEL_VERSION, intercept: FIT.intercept, tvl_slope: FIT.tvlSlope, growth_coef: FIT.growthCoef },
      farm_steps: farmSteps(s.p, s.v.age),
    };
  });
}

/** The already-trading protocols, by market cap, for the dashboard's separate view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** Coverage accounting: every protocol in the snapshot, placed in exactly one bucket. */
export function coverageOf(snapshot: Snapshot, board: BoardRow[]): Coverage {
  const onBoard = new Set(board.map((r) => r.slug));
  let trading = 0;
  let aboveFloor = 0;
  let belowFloor = 0;
  for (const p of snapshot.protocols) {
    if (onBoard.has(p.slug)) continue;
    if (!isPreToken(p)) {
      trading++;
    } else if (p.tvl_usd >= snapshot.floor_usd) {
      aboveFloor++;
    } else {
      belowFloor++;
    }
  }
  return {
    total: snapshot.protocols.length,
    ranked: board.length,
    trading,
    excluded: aboveFloor + belowFloor,
    excluded_above_floor: aboveFloor,
    excluded_below_floor: belowFloor,
    watchlist: snapshot.watchlist.length,
  };
}

/** The held-out validation numbers the dashboard prints. They come from
 * the fit run on the snapshot's 128 traded peers: leave-one-out, a random
 * 50/50 split (seed 7) and a walk-forward split by listing date, against
 * the old radar-2 rule on the same sets. */
export const VALIDATION = {
  train_n: 128,
  loo_r2: 0.17,
  loo_mae_dex: 0.693,
  loo_concordance: 0.821,
  split_r2: 0.191,
  split_mae_dex: 0.669,
  walk_r2: 0.017,
  walk_mae_dex: 0.679,
  baseline_loo_r2: 0.013,
  baseline_loo_mae_dex: 0.775,
  baseline_loo_concordance: 0.826,
} as const;

/** A board row's compact form for data.js. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    value_if_launched_usd: row.value_if_launched_usd,
    launch_odds: row.launch_odds,
    growth_multiplier: row.growth_multiplier,
    interval_low_usd: row.interval_low_usd,
    interval_high_usd: row.interval_high_usd,
    watchlist: row.watchlist,
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot);
  const live = liveRows(snapshot);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    fit: FIT,
    validation: VALIDATION,
    coverage: coverageOf(snapshot, board),
    board_size: board.length,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) {
    throw new SnapshotError('snapshot.json has no floor_usd');
  }
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) {
    throw new SnapshotError('snapshot.json has no watchlist of slugs');
  }
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  if (board.length < 100 || board.length > 4000) return `the board holds ${board.length} rows`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) {
    if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  }
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value`;
  }
  for (const r of board) {
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 1e14) {
      return `${r.slug} has implied value ${r.implied_value_usd}`;
    }
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) return `${r.slug} has a farm step of ${t.length} characters`;
    }
  }
  return null;
}

/** The dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}

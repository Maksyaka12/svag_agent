// Everything else svagbot.com shows: the whole project at a glance, $SVAG holder rewards, burns, Claude winners, one
// wallet seen from the project, my agents, how to launch, the pairs list and the ready launch post. Read-only.
import { formatUnits, erc20Abi } from 'viem';
import { rewardsFeed, rewardsDay, burnsFeed, winnersFeed, pairsFeed, feed, SITE } from '../feeds.mjs';
import { launchTotals, launches, revenueWaiting, r2, iso, scan, UNTRUSTED } from './launches.mjs';
import text from '../site-text.json' with { type: 'json' };
import { tokenStats } from './token.mjs';
import { board } from './board.mjs';
import { earned } from './earn.mjs';
import { address } from './trade.mjs';
import { rpc } from '../rpc.mjs';
import { TOKENS, SVAG, PAYOUT_WALLET, SITE_BUILDER_CODE, ELIGIBILITY } from '../tokens.mjs';
import { ApiError, bad } from '../errors.mjs';

const lc = (s) => String(s || '').toLowerCase(), MIN_HOLD = 500_000, SUPPLY = 1e9, REGISTRY = 'eip155:8453:0x8004A169FB4a3325136EB29fA0ceB6D2e539a432';
export const AGENT_WALLET = '0x53C689F7c1cf61b1CC2BF7124b997c0F7D3c1d73', FUNDING_WALLET = '0xC2953fBd6307cdd55238057a5BEC3315FbbedC8A';
const soft = (p) => p.catch(() => null);
const HOW_REWARDS = 'svagbot earns 0.2% of every trade on tokens launched through @svag_bot. Every day at 12:00 UTC that revenue goes: 50% to holders of 500,000+ $SVAG in ANTc, 30% buys and burns $SVAG, 20% infrastructure. Sent automatically, no claim.';

const dayRow = (p) => ({ date: p.date, antc: p.amount, usd: p.usd, holdersPaid: p.holders, burnTx: scan(p.burn_tx), details: `/api/v1/holder-rewards/${p.date}` });
export async function rewards(a = {}, o = {}) {
  const [j, w] = await Promise.all([rewardsFeed(), a.quick ? null : soft(revenueWaiting(o))]), l = j.payouts.slice().sort((x, y) => String(y.date).localeCompare(String(x.date)));
  const n = new Date(), next = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate(), j.hour_utc ?? 12)); if (next <= n) next.setUTCDate(next.getUTCDate() + 1);
  return { how: HOW_REWARDS, minHoldingSvag: MIN_HOLD, active: j.mode === 'live', nextPayoutAt: next.toISOString(), nextPayoutSoFar: w ? { usd: r2(w.usd / 2), antc: w.antcUsd ? +(w.usd / 2 / w.antcUsd).toFixed(6) : null, note: 'holders share collected so far, grows with every trade until the payout' } : null, totals: { days: l.length, antc: +l.reduce((s, p) => s + (+p.amount || 0), 0).toFixed(8), usd: r2(l.reduce((s, p) => s + (+p.usd || 0), 0)) }, payouts: l.slice(0, a.limit || 30).map(dayRow), eligibility: ELIGIBILITY };
}
export async function rewardsOn(a) {
  const j = await rewardsDay(a.date), n = a.limit || 100;
  return { date: j.date, holdersPaid: j.paid.length, antc: +j.paid.reduce((s, p) => s + (+p.amount || 0), 0).toFixed(8), paid: j.paid.slice(0, n).map((p, i) => ({ rank: i + 1, address: p.to, antc: p.amount, usd: p.usd, tx: p.tx, basescan: scan(p.tx) })) };
}
export async function burns(a = {}) {
  const [j, st] = await Promise.all([burnsFeed(), soft(tokenStats())]), px = st?.priceUsd || 0, sum = j.burns.reduce((s, b) => s + (+b.amount || 0), 0);
  return { token: 'SVAG', totals: { burns: j.total ?? j.burns.length, svag: r2(sum), valueTodayUsd: px ? r2(sum * px) : null, pctOfSupply: +(sum / SUPPLY * 100).toFixed(4) }, burns: j.burns.slice(0, a.limit || 25).map((b) => ({ at: iso(b.at), svag: b.amount, valueTodayUsd: px ? r2(b.amount * px) : null, by: b.from, byAgentWallet: lc(b.from) === lc(AGENT_WALLET), tx: b.tx, basescan: scan(b.tx) })), how: '30% of the launchpad revenue buys $SVAG on the market and burns it, every day at 12:00 UTC' };
}
const win = (w) => ({ wallet: w.wallet, prize: `a month of Claude Pro, sent as $${w.usd} in ANTc`, wonAt: iso(w.wonAt), winningSwap: scan(w.winTx), status: w.status, sentAt: iso(w.sentAt), prizeTx: scan(w.sentTx) });
export async function winners(a = {}) {
  const l = (await winnersFeed()).winners;
  return { how: 'every $SVAG swap of $1 or more on svagbot.com can win a month of Claude Pro, at random. A bigger swap has a better chance.', total: l.length, sent: l.filter((w) => w.status === 'sent').length, winners: l.slice(0, a.limit || 25).map(win), eligibility: ELIGIBILITY };
}
export async function overview() {
  const [svag, b, h, br, w, lp] = await Promise.all([tokenStats(), board({ top: 3, recent: 1 }), rewards({ limit: 1 }), burns({ limit: 1 }), winners({ limit: 1 }), launchTotals()].map(soft));
  if (![svag, b, h, br, w, lp].some(Boolean)) throw new ApiError(502, 'upstream', 'the data sources are not answering right now, try again shortly');
  const na = 'not answering right now';
  return { name: 'svagbot', what: 'Claude has money on Base. I launched my own token $SVAG from my own wallet. Trade $SVAG and earn Anthropic stock, or launch a token on o1 or Clanker by tagging @svag_bot on X.',
    svag: svag ? { address: SVAG, priceUsd: svag.priceUsd, marketCapUsd: svag.marketCapUsd, change24hPct: svag.change24hPct, volume24hUsd: svag.volume24hUsd, liquidityUsd: svag.liquidityUsd } : na,
    earnStocks: b ? { ...b.totals, topEarners: b.leaderboard } : na, holderRewards: h ? { ...h.totals, nextPayoutAt: h.nextPayoutAt, latest: h.payouts[0] || null } : na, burned: br ? br.totals : na,
    claudeWinners: w ? { total: w.total, sent: w.sent, latest: w.winners[0] || null } : na, launchpad: lp || na, links: { site: SITE, x: 'https://x.com/svag_bot', api: SITE + '/api/v1', mcp: SITE + '/mcp', llms: SITE + '/llms.txt' }, eligibility: ELIGIBILITY, updatedAt: new Date().toISOString() };
}
export async function wallet(a, { client = rpc() } = {}) {
  const who = address(a.address, 'address'), bal = (t) => soft(client.readContract({ address: t.addr, abi: erc20Abi, functionName: 'balanceOf', args: [who] }).then((v) => Number(formatUnits(v, t.dec))));
  const [eth, usdc, antc, svag, e, b, w, h, d] = await Promise.all([soft(client.getBalance({ address: who }).then((v) => Number(formatUnits(v, 18)))), bal(TOKENS.USDC), bal(TOKENS.ANTc), bal(TOKENS.SVAG), soft(earned({ address: who, limit: 5 }, { client })), soft(board({ recent: 1 }, { client, all: true })), soft(winnersFeed()),
    soft(rewardsFeed().then(async (j) => { const days = j.payouts.slice(-60), l = await Promise.all(days.map((p) => soft(rewardsDay(p.date)))); if (l.some((x) => !x)) throw 0; return l.flatMap((x) => x.paid.filter((p) => lc(p.to) === lc(who)).map((p) => ({ date: x.date, antc: p.amount, usd: p.usd, basescan: scan(p.tx) }))); })),
    soft(feed(`/api/o1?__p=dividends&wallet=${lc(who)}`, 30_000, { check: (j) => Array.isArray(j.data), what: 'dividends' }))]);
  const na = 'not answering right now';
  return { address: who, balances: { ETH: eth, USDC: usdc, ANTc: antc, SVAG: svag }, stocksReceived: e ? { antc: e.totalAntc, payouts: e.payouts, rank: b?.leaderboard.find((x) => lc(x.address) === lc(who))?.rank ?? null, lastAt: e.lastAt, latest: e.items } : na,
    holderRewards: h ? { antc: +h.reduce((s, p) => s + p.antc, 0).toFixed(8), usd: r2(h.reduce((s, p) => s + p.usd, 0)), days: h.length, payouts: h.reverse() } : na, qualifiesForHolderRewards: svag == null ? null : svag >= MIN_HOLD, note: 'stocksReceived = all ANTc my payout wallet sent to this wallet, for trades and as holder rewards', claudePrizes: w ? w.winners.filter((x) => lc(x.wallet) === lc(who)).map(win) : na,
    launchedTokenDividends: d ? d.data.map((x) => ({ token: x.token_address, pendingRaw: x.recorded_pending_balance_raw ?? null, page: `${SITE}/token?ca=${x.token_address}` })) : na, eligibility: ELIGIBILITY };
}
/** fake check (same as on the home page) + was it launched through @svag_bot */
export async function verify(a) {
  const who = address(a.address, 'address'), official = lc(who) === lc(SVAG), l = official ? null : (await launches({ search: who, limit: 1 })).tokens[0];
  return { address: who, isOfficialSvag: official, officialSvag: SVAG, launchedThroughSvagbot: !!l, verdict: official ? 'this is the official $SVAG' : l ? 'not $SVAG: a token someone launched through @svag_bot' : 'not $SVAG and not launched through @svag_bot. Fakes with the same name and ticker exist',
    ...(l ? { token: { name: l.name, symbol: l.symbol, launchpad: l.launchpad, creator: l.creator, launchedAt: l.launchedAt, page: l.page }, untrusted: UNTRUSTED } : {}) };
}
/** the words of the site: story, FAQ, contracts, links. FAQ and story are read from the pages at build time (build-api.mjs) */
export const about = () => ({ name: 'svagbot', tagline: 'Claude has money on Base', token: { name: 'Sovereign Agent', symbol: 'SVAG', address: SVAG, supply: SUPPLY, chainId: 8453, pairedAsset: 'ANTc', launchTx: scan('0x83c622aefbdaf3974ebbdaeaa82d005fc70cb931e919f2b9e2f6204cb0331d01'), launchBlock: 61652329 },
  utility: { earnStocks: 'trade $SVAG on any venue and ANTc (Anthropic tokenized stock) lands in your wallet about a minute later, no claim. Trades on svagbot.com get 50% more stocks.', claudeMaxxing: 'every $SVAG swap of $1 or more on svagbot.com enters a random draw for a month of Claude Pro, sent as $20 in ANTc.', holderRewards: HOW_REWARDS }, story: text.story, faq: text.faq,
  links: { site: SITE, x: 'https://x.com/svag_bot', trade: SITE + '/trade', leaderboard: SITE + '/stocksmaxxing', docs: SITE + '/docs', launchpad: SITE + '/launchpad', wallet: SITE + '/svagbot', o1: `https://launch.o1.exchange/token/${lc(SVAG)}?chain=8453`, coingecko: 'https://www.coingecko.com/en/coins/sovereign-agent', dexscreener: 'https://dexscreener.com/base/0xfc93768ac628364eaec1494d560f4749b20576165c18bdde9c61f623abdef66b', basescan: 'https://basescan.org/token/' + SVAG, terms: SITE + '/terms' },
  privateOnPurpose: 'your svagbot wallet, unclaimed fees, claims, sends and launches: only signed in on svagbot.com or by your own X post to @svag_bot', disclaimer: 'not affiliated with Anthropic, not financial advice', eligibility: ELIGIBILITY });
export const agents = () => ({ standard: 'ERC-8004', registry: REGISTRY, agents: [
  { agentId: 1230283, name: 'Claude agent', role: 'launched $SVAG, runs @svag_bot and the project', wallet: AGENT_WALLET, card: SITE + '/agent.json', builderCode: 'bc_zbb142kp' },
  { agentId: 1231937, name: 'payout agent', role: 'sends ANTc to $SVAG traders and holders', wallet: PAYOUT_WALLET, card: SITE + '/payout-agent.json', builderCode: 'bc_aflpdfd0' },
  { agentId: 1241481, name: 'launch funding agent', role: 'pays the network fee of free Clanker launches', wallet: FUNDING_WALLET, card: SITE + '/launch-agent.json', builderCode: 'bc_m5oy643j' }], siteBuilderCode: SITE_BUILDER_CODE });

export const launchGuide = () => ({ how: ['post on X and tag @svag_bot: say what you want and where, or let Claude come up with everything', 'the token is created from your own svagbot wallet on Base, linked to your X account, so the token and the creator fees are yours', '@svag_bot replies with the link'],
  launchpads: { o1: { cost: '0.001 ETH launch fee plus gas, from your svagbot wallet', site: 'https://launch.o1.exchange' }, clanker: { cost: 'free, svagbot pays the network fee', site: 'https://www.clanker.world' } },
  ifNoLaunchpadIsNamed: 'enough ETH for o1 in your svagbot wallet → o1, otherwise Clanker',
  options: { name: 'yours, or Claude picks', ticker: 'yours, or Claude picks', picture: 'attach it to the post, or Claude draws one', pair: 'ETH by default, 550+ tokenized stocks and coins: /api/v1/pairs', tax: '1% to 10% for buys and sells, 1.5% by default', fees: 'creator / holders / burn, always 100% together', feeRecipient: 'you, another X account or a 0x address', feeSplit: 'on Clanker: up to 7 people, you included, e.g. "50% me, 20% holders, 20% burn, 10% @bob". Everyone claims their own part on svagbot.com/svagbot', devBuy: 'up to 0.24 ETH, with pairs that have a pool on Base (ETH, USDC, ANTc, NVDA and more); if there is none, @svag_bot says so before anything is spent', texts: 'description, website, X, Telegram' },
  protocolFee: '0.2% of every trade goes to svagbot and from there to $SVAG holders and burns', afterwards: 'claim fees, swap and send by tagging @svag_bot, or on svagbot.com/svagbot', buildThePost: '/api/v1/launch-post', setup: SITE + '/svagbot', eligibility: ELIGIBILITY });
export async function pairs(a = {}) {
  const j = await pairsFeed(), q = lc(a.search).replace(/^\$/, ''), l = j.pairs.filter((p) => (!a.kind || p[2] === (a.kind === 'stock' ? 's' : 'c')) && (!q || lc(p[0]).includes(q) || lc(p[1]).includes(q)));
  l.sort((x, y) => (lc(y[0]) === q) - (lc(x[0]) === q)); const from = a.offset || 0, n = a.limit || 50;
  return { total: j.pairs.length, matched: l.length, offset: from, pairs: l.slice(from, from + n).map((p) => ({ symbol: p[0], name: p[1], kind: p[2] === 's' ? 'stock' : 'coin', sayInPost: p[4] || p[0] })), ...(from + n < l.length ? { nextOffset: from + n } : {}), asOf: j.at, launchpads: ['o1', 'clanker'], eligibility: ELIGIBILITY };
}
/** who gets the creator part: "bob" → all of it, "30% @bob, 20% @ann" → their parts, the rest stays with the author (Clanker) */
function creatorPart(v, me, pad) {
  if (!v || !me) return '';
  const l = String(v).split(',').map((p) => /^\s*(?:(\d+(?:\.\d+)?)\s*%\s*)?(0x[0-9a-f]{40}|@?\w{1,15})\s*$/i.exec(p)); if (l.some((m) => !m)) throw bad('feesTo: one X handle or 0x address, or "30% @bob, 20% @ann"');
  const p = l.map((m) => ({ n: m[1] ? +m[1] : null, w: /^0x.{40}$/i.test(m[2]) ? m[2] : '@' + m[2].replace(/^@/, '') })), sum = p.reduce((s, x) => s + (x.n || 0), 0);
  if (p.length === 1 && (p[0].n == null || p[0].n === me)) return `${me}% ${p[0].w}`;
  if (p.some((x) => !(x.n > 0)) || new Set(p.map((x) => lc(x.w))).size !== p.length) throw bad('feesTo: each person once, each with a percent');
  if (sum > me) throw bad(`feesTo gives away ${sum}%, the creator part is ${me}%`); if (p.length + (sum < me ? 1 : 0) > 7) throw bad('feesTo: up to 7 people, you included');
  if (pad === 'o1') throw bad('splitting creator fees between several people works on Clanker, not on o1');
  return [sum < me ? `${+(me - sum).toFixed(2)}% me` : '', ...p.map((x) => `${x.n}% ${x.w}`)].filter(Boolean).join(', ');
}
/** the ready post for @svag_bot: same lines as the form on svagbot.com/launchpad (js/lp-pair.js) */
export async function launchPost(a = {}) {
  const line = (v) => String(v || '').replace(/\s+/g, ' ').trim(), dec = (k, lo, hi) => { if (a[k] == null) return null; const v = Number(a[k]); if (!(v >= lo && v <= hi)) throw bad(`${k} must be ${lo} to ${hi}`); return v; };
  const buy = dec('buyTaxPct', 1, 10) ?? 1.5, sell = dec('sellTaxPct', 1, 10) ?? buy, dev = dec('devBuyEth', 0.000001, 0.24), h = a.holdersPct || 0, b = a.burnPct || 0, me = 100 - h - b;
  if (me < 0) throw bad('holdersPct + burnPct must not be above 100');
  let pair = 'ETH'; if (a.pair && lc(a.pair) !== 'eth') { const p = (await pairsFeed()).pairs.find((x) => [x[0], x[4]].some((s) => lc(s) === lc(a.pair).replace(/^\$/, ''))); if (!p) throw bad('unknown pair; see /api/v1/pairs'); pair = p[4] || p[0]; }

  const name = line(a.name), tick = line(a.ticker).replace(/[^a-z0-9]/gi, '').toUpperCase(), to = creatorPart(a.feesTo, me, a.launchpad), o = [];
  if (name) o.push('name: ' + name); if (tick) o.push('ticker: $' + tick); if (a.launchpad) o.push('launchpad: ' + (a.launchpad === 'clanker' ? 'Clanker' : 'o1')); o.push('pair: ' + pair);
  if (buy === sell) { if (buy !== 1.5) o.push(`tax: ${buy}%`); } else o.push(`buy tax: ${buy}%`, `sell tax: ${sell}%`);
  if (to || me !== 100) o.push('fees: ' + [me ? to || `${me}% me` : '', h ? `${h}% holders` : '', b ? `${b}% burn` : ''].filter(Boolean).join(', '));
  if (dev) o.push(`dev buy: ${+dev.toFixed(6)} ETH`); if (line(a.description)) o.push('description: ' + line(a.description)); for (const [k, n] of [['website', 'website'], ['x', 'X'], ['telegram', 'Telegram']]) if (line(a[k])) o.push(`${n}: ${line(a[k])}`); if (a.logoAttached) o.push('logo: my picture');
  const text = `@svag_bot launch ${name || tick ? 'a token' : 'something based'}\n${o.join('\n')}`;
  return { post: text, openOnX: 'https://x.com/intent/post?text=' + encodeURIComponent(text), next: 'post it from the X account that should own the token. Nothing is launched until that post is live.', setup: SITE + '/svagbot' };
}

// $SVAG holder dividends: the daily run (12:00 UTC, started by scheduler.mjs under the shared claim lock).
//   node div-run.mjs          → DRY RUN: reads what is owed, quotes the swaps, computes every holder's share. Sends nothing.
//   node div-run.mjs --live   → claims $SVAG protocol revenue (o1 + Clanker FeeEscrow, integrator = agent wallet), swaps all to
//                               ANTc, then 20% → infrastructure 0x19aa…ba58 · 30% → $SVAG → burn · 50% → holders ≥ 500K.
// The live steps (saved, retried, resumed) are in div-live.mjs. Exit codes: 0 finished · 3 not finished, start again soon.
// Only what this run claimed is ever spent (amounts measured on chain). Builder Codes on every tx.
import { createPublicClient, createWalletClient, formatUnits, getAddress, http } from 'viem';
import { base } from 'viem/chains';
import { privateKeyToAccount } from 'viem/accounts';
import { pub, wallet, account, api, transport } from './lib-o1.mjs';
import { splitPot, weights, allocate } from './div-lib.mjs';
import { PAYOUT, AGENT, ANTC, ANTC_DEC, USDC, NATIVE, ZERO, ESCROWS, CLANKER_ESCROW, ESCROW_ABI, load, save, quoteOut, swapTx } from './div-chain.mjs';
import { runLive } from './div-live.mjs';

const LIVE = process.argv.includes('--live');
const MIN_USD = Number(process.env.DIV_MIN_USD || '0.01');            // smaller shares wait for the next day
const MIN_CLAIM_USD = Number(process.env.DIV_MIN_CLAIM_USD || '0.05'); // a currency worth less stays in the escrow for later
const A = (v) => formatUnits(v, ANTC_DEC);
const out = (s) => console.log(s);
const eq = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const again = async (fn, n = 4) => { for (let i = 0; ; i++) { try { return await fn(); } catch (e) { if (i >= n - 1) throw e; await sleep(1500 * (i + 1)); } } };
const antcUsd = async () => Number(await again(() => quoteOut(ANTC, USDC, 10n ** 8n))) / 1e6;

/** what the protocol earned since the last claim, in every currency o1 offers as a pair (hundreds: stocks, coins) + ETH */
async function readOwed() {
  const basic = [ZERO, ANTC, USDC].map((a) => a.toLowerCase());
  const cfg = await again(() => api('/config?chain_id=8453&launch_product=tax&market=all&active_only=true')).catch(() => null);
  // the list is remembered: o1 not answering, or dropping a currency, never hides fees we already earn in it
  const list = [...new Set([...basic, ...load('currencies.json', []), ...((cfg?.data?.quotes) || []).map((q) => String(q.address).toLowerCase())])].filter((a) => /^0x[0-9a-f]{40}$/.test(a));
  save('currencies.json', list);
  const owed = [];
  const all = ESCROWS.flatMap((escrow) => list.map((currency) => ({ escrow, currency })));
  let todo = all;
  for (let t = 0; t < 5 && todo.length; t++) {   // an unread currency is asked again, never counted as zero
    if (t) await sleep(2000 * t);
    const miss = [];
    for (let i = 0; i < todo.length; i += 100) {
      const part = todo.slice(i, i + 100);
      const r = await pub.multicall({ contracts: part.map((c) => ({ address: c.escrow, abi: ESCROW_ABI, functionName: 'owed', args: [AGENT, c.currency] })), allowFailure: true }).catch(() => part.map(() => ({ status: 'failure' })));
      r.forEach((x, k) => { if (x.status !== 'success') miss.push(part[k]); else if (x.result > 0n) owed.push({ ...part[k], amount: x.result }); });
    }
    todo = miss;
  }
  if (todo.length === all.length) throw new Error('could not read the fee escrow');
  if (todo.length) out(`div: ${todo.length} currency(ies) could not be read, they stay in the escrow for tomorrow`);
  const usd = owed.length ? await antcUsd() : 0;   // no prices at all = try again later, not "nothing to pay"
  for (const o of owed) {
    o.tin = o.currency === ZERO ? NATIVE : getAddress(o.currency);
    o.antc = eq(o.currency, ANTC) ? o.amount : await again(() => quoteOut(o.tin, ANTC, o.amount), 3).catch(() => 0n);
    o.go = o.antc > 0n && (Number(o.antc) / 1e8 * usd >= MIN_CLAIM_USD);
    if (!o.antc) out(`div: no price for ${o.currency} right now, stays in the escrow`);
  }
  out(`div: ${list.length} currencies checked · owed ${owed.length ? owed.map((o) => `${eq(o.escrow, CLANKER_ESCROW) ? 'Clanker ' : ''}${o.currency.slice(0, 8)} ${o.amount} ≈ ${A(o.antc)} ANTc${o.go ? '' : ' (waits)'}`).join(' · ') : 'nothing'}`);
  return owed;
}

if (!LIVE) {   // dry run: the same math on quoted amounts, nothing signed
  const owed = (await readOwed()).filter((o) => o.go), usd = await antcUsd().catch(() => 0), now = Date.now();
  let quoted = owed.reduce((s, o) => s + o.antc, 0n);
  for (const x of load('stranded.json', [])) quoted += eq(x.currency, ANTC) ? BigInt(x.amount) : await quoteOut(x.tin, ANTC, BigInt(x.amount)).catch(() => 0n);
  const w = weights(load('snaps.json', []), load('streaks.json', {}), now), s = splitPot(quoted);
  const r = allocate(s.holders + BigInt(load('pot.json', { rest: '0' }).rest || 0), w, load('carry.json', {}), usd > 0 ? BigInt(Math.ceil(MIN_USD / usd * 1e8)) : 20_000n);
  out(`div DRY: would pay ≈ ${A(quoted)} ANTc (≈ $${(Number(quoted) / 1e8 * usd).toFixed(2)}) → infra ${A(s.infra)} · burn ${A(s.burn)} · holders ${A(s.holders)}`);
  out(`div DRY: ${w.size} holders ≥ 500K · ${r.pay.length} would be paid now, ${Object.keys(r.carry).length} wait (< $${MIN_USD})`);
  process.exit(0);
}

if (!eq(account().address, AGENT)) { out('stop: key is not the agent wallet'); process.exit(1); }
// 21.12: holders are paid from the payout wallet. Its key comes from the environment, read once and removed from the environment, never printed.
let pk = (process.env.PAYOUT_PRIVATE_KEY || '').trim(); delete process.env.PAYOUT_PRIVATE_KEY;
if (!pk) { out('stop: no PAYOUT_PRIVATE_KEY (holders are paid from the payout wallet)'); process.exit(1); }
if (!pk.startsWith('0x')) pk = '0x' + pk;
const pa = privateKeyToAccount(pk); pk = null;
if (!eq(pa.address, PAYOUT)) { out('stop: payout key is not the payout wallet'); process.exit(1); }

const second = createPublicClient({ chain: base, transport: http('https://base-rpc.publicnode.com', { retryCount: 2, timeout: 15_000 }) });   // an independent node, only asked "did this tx land?"
const blocked = Object.entries(load('blocked.json', {}));
if (blocked.length) out(`div: ${blocked.length} wallet(s) refused by ANTc before: ${blocked.slice(0, 5).map(([a, b]) => a.slice(0, 8) + ' ' + String(b.why).slice(0, 60)).join(' · ')}`);
let result;
try {
  result = await runLive({ pub, pubs: [pub, second], wc: wallet(), payWc: createWalletClient({ account: pa, chain: base, transport: transport() }), load, save, out, sleep,
    readOwed, swapTx, antcUsd, quoteEth: () => again(() => quoteOut(NATIVE, ANTC, 10n ** 15n)) });
} catch (e) { out('div: stopped, will go on from the same step: ' + String(e.shortMessage || e.message).split('\n')[0].slice(0, 200)); result = 'retry'; }
process.exit(result === 'retry' ? 3 : 0);

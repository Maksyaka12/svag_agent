// $SVAG payout bot — DRY RUN ONLY. Design: ./DESIGN.md
// Scans Base mainnet for swaps on our SVAG/ANTc Uniswap v4 pool, reads the exact fee credited to our agent wallet by
// the o1 hook, resolves the real trader, computes 50% rebates with accrual/caps/exclusions, pre-checks each planned
// ANTc payout by SIMULATION (eth_simulateV1, from the agent wallet as a stand-in, agent Builder Code suffix appended),
// and writes a ledger. NO private key, NO wallet client, NO send path.
//
//   node payout-agent/bot.mjs                 # one pass: from saved cursor (or last 20 min) to latest-10
//   node payout-agent/bot.mjs --lookback 60   # first pass over the last 60 minutes
//   node payout-agent/bot.mjs --watch         # loop every 60 s (Ctrl+C to stop)
//   BASE_RPC=https://... to use a dedicated RPC (the public one rate-limits eth_getLogs)
import {
  createPublicClient, http, parseAbiItem, decodeEventLog, encodeFunctionData, concatHex, formatUnits, getAddress, erc20Abi,
} from '../wallet-tools/o1-launcher/node_modules/viem/_esm/index.js';
import { base } from '../wallet-tools/o1-launcher/node_modules/viem/_esm/chains/index.js';
import { Attribution } from '../wallet-tools/o1-launcher/node_modules/ox/_esm/erc8021/index.js';
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.argv.some((a) => /^--(execute|send|live)$/.test(a))) { console.error('dry-run only: there is no send mode'); process.exit(2); }

// ---------- config ----------
const C = {
  POOL_ID: '0xfc93768ac628364eaec1494d560f4749b20576165c18bdde9c61f623abdef66b',
  POOL_MANAGER: '0x498581ff718922c3f8e6a244956af099b2652b2b',
  HOOK: '0x1f91c998e7c2f4b690d75bdbf6502bdcd6e02acc',
  HOOK_CREDIT_TOPIC: '0x05b67257', // per-recipient fee credit (topics: poolId, 0, recipient; data[1] = amount)
  ANTC: '0xb20000000000000000000016e38FD364d271Ba28', ANTC_DEC: 8,
  SVAG: '0xb200000000000000000000c6BFaaf26aAd50f901',
  AGENT_WALLET: '0x53C689F7c1cf61b1CC2BF7124b997c0F7D3c1d73',
  TEAM_WALLETS: ['0x19aa2daa2b3cf41898eac02423773d7cd7b7ba58', '0x4c91D3BEd372C11795b9Ce9a9017dFE447Bf050a'],
  ROUTERS: ['0x6131B5fae19EA4f9D964eAc0408E4408b66337b5' /* Kyber */, '0x6ff5693b99212da76ad316178a184ab56d299b43' /* Uni UR */,
    '0x000000000022D473030F116dDEE9F6B43aC78BA3' /* Permit2 */],
  REBATE_BPS: 5000n,                 // 50% of our fee share
  MIN_PAYOUT_USD: 0.01,              // final design: $0.01 per wallet (converted to ANTc each pass)
  MIN_PAYOUT: 200000n,               // fallback 0.002 ANTc if no price
  CAP_GLOBAL_DAY: 300000000n,        // 3 ANTc per UTC day across all wallets (tunable)
  BATCH_SIZE: 20,                    // recipients per batched payout tx (payout wallet = smart account / 7702 executor)
  CAP_PER_WALLET_DAY: 50000000n,     // 0.5 ANTc
  CAP_PER_PAYOUT: 25000000n,         // 0.25 ANTc
  CONFIRMATIONS: 10n,
  CHUNK: 800n,                       // blocks per eth_getLogs
  SITE_SUFFIX: Attribution.toDataSuffix({ codes: ['bc_ofkgcsgc'] }).toLowerCase().slice(2),
  AGENT_SUFFIX: Attribution.toDataSuffix({ codes: ['bc_zbb142kp'] }),
};
const HERE = path.dirname(fileURLToPath(import.meta.url));
const STATE = path.join(HERE, 'state');
mkdirSync(STATE, { recursive: true });
const F = { cursor: path.join(STATE, 'cursor.json'), accrual: path.join(STATE, 'accrual.json'), processed: path.join(STATE, 'processed.json'),
  ledger: path.join(STATE, 'ledger-dryrun.jsonl'), summary: path.join(STATE, 'summary.json'), attested: path.join(STATE, 'attested.json'),
  denylist: path.join(STATE, 'denylist.json') /* sanctions/denylist (e.g. OFAC SDN ETH addresses) */, daily: path.join(STATE, 'daily.json') };
const load = (f, d) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch (e) { return d; } };
const save = (f, v) => writeFileSync(f, JSON.stringify(v, null, 2));
const lc = (a) => (a || '').toLowerCase();
const fmt = (v) => formatUnits(BigInt(v), C.ANTC_DEC);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const argv = process.argv.slice(2), arg = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };

const client = createPublicClient({ chain: base, transport: http(process.env.BASE_RPC || 'https://mainnet.base.org', { retryCount: 6, retryDelay: 1500 }) });
const swapEvent = parseAbiItem('event Swap(bytes32 indexed id, address indexed sender, int128 amount0, int128 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick, uint24 fee)');
const transferEvent = parseAbiItem('event Transfer(address indexed from, address indexed to, uint256 amount)');
const eip712Abi = [{ type: 'function', name: 'eip712Domain', stateMutability: 'view', inputs: [], outputs: [{ type: 'bytes1' }, { name: 'name', type: 'string' }, { type: 'string' }, { type: 'uint256' }, { type: 'address' }, { type: 'bytes32' }, { type: 'uint256[]' }] }];
const entryPointAbi = [{ type: 'function', name: 'entryPoint', stateMutability: 'view', inputs: [], outputs: [{ type: 'address' }] }];

const codeCache = new Map();
async function accountType(addr) {
  if (codeCache.has(addr)) return codeCache.get(addr);
  let t = 'eoa';
  const code = await client.getCode({ address: addr });
  if (code && code !== '0x') {
    if (code.toLowerCase().startsWith('0xef0100')) t = 'eip7702';
    else {
      t = 'contract';
      try { const d = await client.readContract({ address: addr, abi: eip712Abi, functionName: 'eip712Domain' }); if (/smart wallet|base account/i.test(d[1])) t = 'smart-wallet'; } catch (e) {}
      if (t === 'contract') { try { await client.readContract({ address: addr, abi: entryPointAbi, functionName: 'entryPoint' }); t = 'smart-wallet'; } catch (e) {} }
    }
  }
  codeCache.set(addr, t); return t;
}

async function analyse(log) {
  const [r, tx] = [await client.getTransactionReceipt({ hash: log.transactionHash }), await client.getTransaction({ hash: log.transactionHash })];
  const { amount0 } = log.args;
  const side = amount0 < 0n ? 'buy' : 'sell';
  // fee credited to OUR wallet by the o1 hook in this tx (exact)
  let feeOurs = 0n; const creditRecipients = new Set();
  for (const l of r.logs) {
    if (lc(l.address) === C.HOOK && l.topics[0].startsWith(C.HOOK_CREDIT_TOPIC) && lc(l.topics[1]) === C.POOL_ID) {
      const recipient = '0x' + l.topics[3].slice(26); creditRecipients.add(lc(recipient));
      const words = l.data.slice(2).match(/.{64}/g) || [];
      if (lc(recipient) === lc(C.AGENT_WALLET) && words[1]) feeOurs += BigInt('0x' + words[1]);
    }
  }
  // net SVAG flow per address → real trader
  const net = new Map();
  for (const l of r.logs) {
    if (lc(l.address) !== lc(C.SVAG)) continue;
    let ev; try { ev = decodeEventLog({ abi: [transferEvent], data: l.data, topics: l.topics }); } catch (e) { continue; }
    const { from, to, amount } = ev.args;
    net.set(lc(from), (net.get(lc(from)) || 0n) - amount); net.set(lc(to), (net.get(lc(to)) || 0n) + amount);
  }
  const infra = new Set([C.POOL_MANAGER, C.HOOK, lc(log.args.sender), lc(tx.to), '0x0000000000000000000000000000000000000000',
    lc(C.SVAG), lc(C.ANTC), ...C.ROUTERS.map(lc), ...creditRecipients]);
  const ours = new Set([lc(C.AGENT_WALLET), ...C.TEAM_WALLETS.map(lc)]);
  const cands = [...net.entries()].filter(([a]) => !infra.has(a)).sort((x, y) => side === 'buy' ? (y[1] > x[1] ? 1 : -1) : (x[1] > y[1] ? 1 : -1));
  let trader = null, status = 'ok';
  const top = cands[0];
  if (!top || (side === 'buy' ? top[1] <= 0n : top[1] >= 0n)) status = 'unresolved';
  else {
    const second = cands[1], abs = (v) => (v < 0n ? -v : v);
    if (second && (side === 'buy' ? second[1] > 0n : second[1] < 0n) && abs(second[1]) * 100n >= abs(top[1]) * 99n) status = 'unresolved';
    else trader = getAddress(top[0]);
  }
  if (trader && ours.has(lc(trader))) status = 'excluded-own-wallet';
  let acct = null;
  if (trader && status === 'ok') { acct = await accountType(trader); if (acct === 'contract') status = 'excluded-contract'; }
  const eligibility = (tx.input || '').toLowerCase().endsWith(C.SITE_SUFFIX) ? 'site-tx'
    : (trader && load(F.attested, []).map(lc).includes(lc(trader)) ? 'attested' : 'unknown');
  if (feeOurs === 0n && status === 'ok') status = 'no-fee-to-us';
  return { key: `${log.transactionHash}:${log.logIndex}`, block: Number(log.blockNumber), tx: log.transactionHash, side,
    antcLeg: (amount0 < 0n ? -amount0 : amount0).toString(), feeOurs: feeOurs.toString(), rebate: (feeOurs * C.REBATE_BPS / 10000n).toString(),
    trader, accountType: acct, txFrom: tx.from, txTo: tx.to, eligibility, status };
}

async function pass(lookbackMin) {
  const latest = await client.getBlockNumber();
  const safeTip = latest - C.CONFIRMATIONS;
  const cursor = load(F.cursor, null);
  let from = cursor ? BigInt(cursor.next) : safeTip - BigInt(Math.round(lookbackMin * 60 * 5)); // 5 blocks/s (Denim)
  if (from > safeTip) { console.log('nothing new'); return; }
  const processed = new Set(load(F.processed, []));
  const accrual = load(F.accrual, {});           // { addr: { pending, paidToday, day } }
  const today = new Date().toISOString().slice(0, 10);
  const trades = [];
  console.log(`\n=== payout bot · DRY RUN · blocks ${from}…${safeTip} (latest ${latest}) ===`);
  for (let a = from; a <= safeTip; a += C.CHUNK) {
    const b = a + C.CHUNK - 1n > safeTip ? safeTip : a + C.CHUNK - 1n;
    const logs = await client.getLogs({ address: C.POOL_MANAGER, event: swapEvent, args: { id: C.POOL_ID }, fromBlock: a, toBlock: b });
    for (const l of logs) {
      const key = `${l.transactionHash}:${l.logIndex}`;
      if (processed.has(key)) continue;
      trades.push(await analyse(l)); processed.add(key); await sleep(250);
    }
    await sleep(400);
  }
  // sandwich filter (final design): the same trader hitting our pool 2+ times in one block → exclude all those legs
  const byBlockTrader = new Map();
  for (const t of trades) if (t.trader) { const k = t.block + ':' + lc(t.trader); byBlockTrader.set(k, (byBlockTrader.get(k) || 0) + 1); }
  for (const t of trades) if (t.trader && byBlockTrader.get(t.block + ':' + lc(t.trader)) > 1 && t.status === 'ok') t.status = 'excluded-sandwich';

  // $0.01 minimum per wallet → ANTc at the current price (GeckoTerminal, same pool)
  let minPayout = C.MIN_PAYOUT, antcUsd = null;
  try {
    const j = await (await fetch('https://api.geckoterminal.com/api/v2/networks/base/pools/' + C.POOL_ID)).json();
    antcUsd = parseFloat(j.data.attributes.quote_token_price_usd);
    if (antcUsd > 0) minPayout = BigInt(Math.ceil((C.MIN_PAYOUT_USD / antcUsd) * 10 ** C.ANTC_DEC));
  } catch (e) {}
  const denylist = new Set(load(F.denylist, []).map(lc));
  const daily = load(F.daily, {}); if (daily.day !== today) { daily.day = today; daily.paid = '0'; }

  // accrue + plan payouts
  for (const t of trades) {
    if (t.status !== 'ok') continue;
    const k = lc(t.trader); const w = accrual[k] || { pending: '0', paidToday: '0', day: today };
    if (w.day !== today) { w.day = today; w.paidToday = '0'; }
    w.pending = (BigInt(w.pending) + BigInt(t.rebate)).toString(); accrual[k] = w;
  }
  const planned = []; let globalRoom = C.CAP_GLOBAL_DAY - BigInt(daily.paid);
  for (const [k, w] of Object.entries(accrual)) {
    let amt = BigInt(w.pending); if (amt < minPayout) continue;               // below $0.01: keeps accruing (never reassigned)
    if (denylist.has(k)) { planned.push({ to: getAddress(k), amount: amt, check: 'screen-denylist (held)' }); continue; }
    const room = C.CAP_PER_WALLET_DAY - BigInt(w.paidToday); if (room <= 0n) continue;
    if (amt > room) amt = room; if (amt > C.CAP_PER_PAYOUT) amt = C.CAP_PER_PAYOUT;
    if (amt > globalRoom) { if (globalRoom < minPayout) continue; amt = globalRoom; }
    globalRoom -= amt;
    planned.push({ to: getAddress(k), amount: amt });
  }
  // screening by simulation: the exact ANTc transfer (agent suffix) must pass the issuer policy; batched like the real run
  const toSend = planned.filter((p) => !p.check);
  const batches = [];
  for (let i = 0; i < toSend.length; i += C.BATCH_SIZE) batches.push(toSend.slice(i, i + C.BATCH_SIZE));
  for (const [bi, batch] of batches.entries()) {
    const calls = batch.map((p) => ({ to: C.ANTC, data: concatHex([encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [p.to, p.amount] }), C.AGENT_SUFFIX]) }));
    try {
      const s = await client.simulateCalls({ account: C.AGENT_WALLET, calls });
      s.results.forEach((r, i) => { batch[i].check = r.status === 'success' ? 'sim-ok' : 'policy-rejected: ' + (r.error?.shortMessage || r.error?.message || 'revert').slice(0, 80); batch[i].gas = r.gasUsed; batch[i].batch = bi + 1; });
    } catch (e) { batch.forEach((p) => { p.check = 'sim-error: ' + (e.shortMessage || e.message).slice(0, 80); p.batch = bi + 1; }); }
  }
  for (const p of planned) {
    if (p.check === 'sim-ok') { const w = accrual[lc(p.to)]; w.pending = (BigInt(w.pending) - p.amount).toString(); w.paidToday = (BigInt(w.paidToday) + p.amount).toString(); daily.paid = (BigInt(daily.paid) + p.amount).toString(); }
  }

  // output + persistence
  for (const t of trades) appendFileSync(F.ledger, JSON.stringify({ type: 'trade', at: new Date().toISOString(), ...t }) + '\n');
  for (const p of planned) appendFileSync(F.ledger, JSON.stringify({ type: 'payout-planned', at: new Date().toISOString(), to: p.to, amount: p.amount.toString(), antc: fmt(p.amount), check: p.check, sent: false }) + '\n');
  save(F.processed, [...processed].slice(-20000)); save(F.accrual, accrual); save(F.daily, daily); save(F.cursor, { next: (safeTip + 1n).toString(), at: new Date().toISOString() });

  const tot = (f) => trades.filter(f).reduce((s, t) => s + BigInt(t.feeOurs), 0n);
  console.log(`trades ${trades.length} · buys ${trades.filter((t) => t.side === 'buy').length} · sells ${trades.filter((t) => t.side === 'sell').length}`);
  for (const t of trades) console.log(`  ${t.side.padEnd(4)} blk ${t.block} fee→us ${fmt(t.feeOurs).padStart(10)} ANTc · rebate ${fmt(t.rebate).padStart(10)} · trader ${t.trader ? t.trader.slice(0, 8) + '…' + t.trader.slice(-4) : '—'.padEnd(13)} ${String(t.accountType || '').padEnd(12)} ${t.eligibility.padEnd(8)} ${t.status} · ${t.tx.slice(0, 12)}…`);
  console.log(`fee earned by us in window: ${fmt(tot(() => true))} ANTc · rebate-eligible (status ok): ${fmt(trades.filter((t) => t.status === 'ok').reduce((s, t) => s + BigInt(t.rebate), 0n))} ANTc`);
  console.log(`min payout $${C.MIN_PAYOUT_USD} = ${fmt(minPayout)} ANTc${antcUsd ? ' (ANTc $' + antcUsd.toFixed(2) + ')' : ' (fallback)'} · planned payouts: ${planned.length} in ${batches.length} batch tx(s) · global day cap left ${fmt(globalRoom)} ANTc`);
  for (const p of planned) console.log(`  → ${p.to} ${fmt(p.amount)} ANTc · batch ${p.batch || '-'} · ${p.check}${p.gas ? ' · gas ' + p.gas : ''} · NOT SENT (dry run)`);
  const accruing = Object.entries(accrual).filter(([, w]) => BigInt(w.pending) > 0n);
  console.log(`wallets accruing below threshold: ${accruing.length}`);
  const sum = { at: new Date().toISOString(), blocks: [from.toString(), safeTip.toString()], trades: trades.length, feeOursAntc: fmt(tot(() => true)),
    byStatus: trades.reduce((m, t) => (m[t.status] = (m[t.status] || 0) + 1, m), {}), byEligibility: trades.reduce((m, t) => (m[t.eligibility] = (m[t.eligibility] || 0) + 1, m), {}),
    minPayoutAntc: fmt(minPayout), antcUsd, batches: batches.length, plannedPayouts: planned.map((p) => ({ to: p.to, antc: fmt(p.amount), batch: p.batch || null, check: p.check })) };
  save(F.summary, sum);
}

(async () => {
  const lookback = parseFloat(arg('lookback', '20'));
  if (argv.includes('--watch')) { for (;;) { try { await pass(lookback); } catch (e) { console.error('pass failed:', e.shortMessage || e.message); } await sleep(60000); } }
  else await pass(lookback);
})().catch((e) => { console.error('bot failed:', e.shortMessage || e.message); process.exit(1); });

// Claim o1 creator fees (ANTc) for the agent wallet, then split ONLY the newly claimed ANTc 50/50:
//   50% → treasury wallet (hard-coded below)      50% → payout wallet (env PAYOUT_ADDRESS, must equal the pinned value below)
// No other recipient is possible. The key comes from the environment (never printed).
//
//   node claim-split.mjs              # DRY RUN: reads claimable fees, prepares the o1 claim, simulates claim + split. Nothing signed.
//   node claim-split.mjs --execute    # same plan, then signs and sends
//   node claim-split.mjs --auto       # scheduled run (scheduler.mjs): executes only above CLAIM_MIN_ANTC. Logs every run.
// Env: PAYOUT_ADDRESS, CLAIM_MIN_ANTC (default 0.5), BASE_RPC_URL.
// o1 API key needs scopes wallets:read + claims:prepare (docs.o1.exchange → Launchpad API → authentication).
import { encodeFunctionData, concatHex, erc20Abi, formatUnits, parseUnits, formatEther, getAddress } from 'viem';
import { Attribution } from 'ox/erc8021';
import { appendFileSync, mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { account, wallet, pub, api, CHAIN_ID } from './lib-o1.mjs';
import { receivedInReceipt } from './lib-claimed.mjs';

// ---------- pinned constants (change only by editing this file, reviewed) ----------
const AGENT_WALLET = '0x53C689F7c1cf61b1CC2BF7124b997c0F7D3c1d73';
const TREASURY_WALLET = '0x19aa2daa2b3cf41898eac02423773d7cd7b7ba58';   // project treasury. Look-alike addresses are rejected by the full-address check.
const PAYOUT_PIN = '0x8462EB544F39c498a85863fDA7752435E7fEec23';     // payout agent wallet
const ANTC = '0xb20000000000000000000016e38FD364d271Ba28', DEC = 8;
const SUFFIX = Attribution.toDataSuffix({ codes: ['bc_ofkgcsgc', 'bc_zbb142kp'] }); // app Builder Code + agent Builder Code (ERC-8021 multi-code)
const MIN_PAYOUT_ETH = parseUnits('0.0003', 18), ETH_TOPUP = parseUnits('0.0005', 18);
const TRANSFER_GAS = 120_000n; // ANTc transfer + Builder Code suffix uses well under this; unused gas is not charged

const argv = process.argv.slice(2);
const AUTO = argv.includes('--auto'), EXECUTE = argv.includes('--execute') || AUTO;
const MIN = parseUnits(process.env.CLAIM_MIN_ANTC || '0.5', DEC);
const LOG = path.join(path.dirname(fileURLToPath(import.meta.url)), 'state', 'claim-split.log.jsonl');
mkdirSync(path.dirname(LOG), { recursive: true });
const lc = (a) => (a || '').toLowerCase(), fmt = (v) => formatUnits(v, DEC);
const log = (o) => appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), mode: AUTO ? 'auto' : EXECUTE ? 'execute' : 'dry', ...o }) + '\n');
const stop = (msg, code = 1) => { console.log(msg); log({ result: 'stopped', msg }); process.exit(code); };

// ---------- recipients: exactly two, both full-address checked ----------
const me = account().address;
if (lc(me) !== lc(AGENT_WALLET)) stop(`key in .env is ${me}, expected the agent wallet ${AGENT_WALLET}`);
const payoutEnv = process.env.PAYOUT_ADDRESS || '';
let PAYOUT = null;
if (!PAYOUT_PIN) console.log('payout wallet: not pinned yet (PAYOUT_PIN empty) → payout leg shown as a placeholder, execute refused');
else if (lc(payoutEnv) !== lc(PAYOUT_PIN)) stop(`PAYOUT_ADDRESS (${payoutEnv || 'unset'}) does not match the pinned ${PAYOUT_PIN}`);
else PAYOUT = getAddress(PAYOUT_PIN);
for (const a of [TREASURY_WALLET, PAYOUT].filter(Boolean)) if ([lc(AGENT_WALLET), lc(ANTC)].includes(lc(a))) stop('bad recipient ' + a);
if (PAYOUT && lc(PAYOUT) === lc(TREASURY_WALLET)) stop('payout wallet must differ from the treasury wallet');

// ---------- one-off: split a past claim that was claimed but never split (04.12.2026 stale-RPC case) ----------
//   node claim-split.mjs --resplit <claimTxHash>            # dry run: shows what that claim delivered and the 50/50 split
//   node claim-split.mjs --resplit <claimTxHash> --execute  # sends the two transfers
// Splits exactly what that claim tx delivered to the agent wallet (its Transfer logs), to the same two pinned addresses.
// Refuses if the tx isn't a successful agent-wallet tx, delivered nothing, or the treasury already got ANTc after it.
const RESPLIT = argv.includes('--resplit') ? argv[argv.indexOf('--resplit') + 1] : null;
if (argv.includes('--resplit')) {
  if (AUTO) stop('--resplit is manual only');
  if (!/^0x[0-9a-fA-F]{64}$/.test(RESPLIT || '')) stop('--resplit needs a claim tx hash');
  if (!PAYOUT) stop('payout wallet not pinned');
  const tx = await pub.getTransaction({ hash: RESPLIT }), rc = await pub.getTransactionReceipt({ hash: RESPLIT });
  if (lc(tx.from) !== lc(me) || rc.status !== 'success') stop('not a successful tx sent by the agent wallet');
  const got = receivedInReceipt(rc, ANTC, me);
  if (got <= 0n) stop('that tx delivered no ANTc to the agent wallet');
  const TRANSFER_EVT = { type: 'event', name: 'Transfer', inputs: [{ indexed: true, name: 'from', type: 'address' }, { indexed: true, name: 'to', type: 'address' }, { indexed: false, name: 'value', type: 'uint256' }] };
  const later = await pub.getLogs({ address: ANTC, event: TRANSFER_EVT, args: { from: me, to: TREASURY_WALLET }, fromBlock: rc.blockNumber, toBlock: 'latest' });
  if (later.length) stop(`treasury already received ANTc from the agent after that claim (${later[0].transactionHash}) — looks split already, check manually`);
  const bal = await pub.readContract({ address: ANTC, abi: erc20Abi, functionName: 'balanceOf', args: [me] });
  if (bal < got) stop(`agent wallet holds ${fmt(bal)} ANTc, less than the claim's ${fmt(got)} — check manually`);
  const o = got / 2n, p = got - o;
  const tf = (to, amt) => ({ to: ANTC, data: concatHex([encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [to, amt] }), SUFFIX]) });
  console.log(`claim ${RESPLIT} (block ${rc.blockNumber}) delivered ${fmt(got)} ANTc · agent holds ${fmt(bal)} ANTc`);
  console.log(` split: ${fmt(o)} ANTc → treasury ${TREASURY_WALLET}\n split: ${fmt(p)} ANTc → payout ${PAYOUT}`);
  const sim = await pub.simulateCalls({ account: me, calls: [tf(TREASURY_WALLET, o), tf(PAYOUT, p)] });
  if (!sim.results.every((r) => r.status === 'success')) stop('simulation failed — not executing');
  log({ result: 'resplit-planned', claimTx: RESPLIT, got: fmt(got), treasury: fmt(o), payout: fmt(p) });
  if (!EXECUTE) stop('Dry run only. Add --execute to send.', 0);
  const w = wallet(), hashes = [];
  let nonce = await pub.getTransactionCount({ address: me, blockTag: 'pending' });
  for (const [to, amt] of [[TREASURY_WALLET, o], [PAYOUT, p]]) {
    const t = tf(to, amt);
    const hash = await w.sendTransaction({ to: t.to, data: t.data, value: 0n, nonce: nonce++, gas: TRANSFER_GAS });
    const r2 = await pub.waitForTransactionReceipt({ hash }); hashes.push(hash);
    console.log(`split ${fmt(amt)} ANTc → ${to}: https://basescan.org/tx/${hash} · ${r2.status}`);
    if (r2.status !== 'success') { log({ result: 'resplit-reverted', claimTx: RESPLIT, hashes }); stop('split transfer reverted'); }
  }
  log({ result: 'resplit-done', claimTx: RESPLIT, treasury: fmt(o), payout: fmt(p), hashes });
  console.log('done.');
  process.exit(0);
}

// ---------- 1. claimable fees (o1) ----------
const fc = await api(`/wallets/${me}/fee-claims?chain_id=${CHAIN_ID}&state=claimable&limit=50`);
const pos = (fc.data || []).filter((p) => lc(p.currency?.address) === lc(ANTC) && lc(p.recipient) === lc(me) && BigInt(p.claimable_raw || '0') > 0n);
const claimable = pos.reduce((s, p) => s + BigInt(p.claimable_raw), 0n);
const ethBal = await pub.getBalance({ address: me });
const antcBefore = await pub.readContract({ address: ANTC, abi: erc20Abi, functionName: 'balanceOf', args: [me] });
console.log(`agent wallet ${me}: ${fmt(antcBefore)} ANTc, ${formatEther(ethBal)} ETH`);
console.log(`claimable on o1: ${fmt(claimable)} ANTc in ${pos.length} position(s) · threshold ${fmt(MIN)} ANTc`);
for (const w of fc.meta?.warnings || []) console.log('o1 warning:', JSON.stringify(w));
if (claimable === 0n) stop('nothing to claim', 0);
if (claimable < MIN) stop(`below threshold (${fmt(claimable)} < ${fmt(MIN)}) — not claiming`, 0);

// ---------- 2. prepare claim (o1) and check every step ----------
const claims = pos.slice(0, 10).map((p) => ({ recipient: me, fee_escrow: p.fee_escrow_address, currency: p.currency.address, mode: 'to_recipient' }));
const plan = (await api('/claims/fees/prepare', { method: 'POST', body: { chain_id: CHAIN_ID, caller: me, claims }, headers: { 'Idempotency-Key': randomUUID() } })).data;
const escrows = new Set(pos.map((p) => lc(p.fee_escrow_address)));
for (const i of plan.issues || []) console.log(`o1 issue [${i.severity}] ${i.code}: ${i.detail || ''}`);
if ((plan.issues || []).some((i) => i.severity === 'blocking')) stop('o1 reports a blocking issue');
for (const s of plan.steps) {
  if (s.kind !== 'transaction') stop(`step ${s.id} needs a ${s.kind} signature — not supported`);
  const t = s.transaction;
  if (t.chain_id !== CHAIN_ID || lc(t.from) !== lc(me)) stop(`step ${s.id}: unexpected chain/from`);
  if (BigInt(t.value || '0') !== 0n) stop(`step ${s.id}: sends ETH — refused`);
  if (!escrows.has(lc(t.to))) console.log(`note: step ${s.id} targets ${t.to} (not a listed fee escrow) — check on basescan before executing`);
}
for (const c of plan.review?.claims || []) if (lc(c.recipient) !== lc(me) || (c.destination && lc(c.destination) !== lc(me))) stop('o1 claim would pay someone other than the agent wallet');

// ---------- 3. split plan (only what this claim brings in) ----------
const transfer = (to, amt) => ({ to: ANTC, data: concatHex([encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [to, amt] }), SUFFIX]) });
const treasuryAmt = claimable / 2n, payoutAmt = claimable - treasuryAmt;
const placeholder = '0x000000000000000000000000000000000000dEaD'; // dry-run simulation only, when payout isn't pinned
console.log('\n================ CLAIM + SPLIT PLAN ================');
for (const s of plan.steps) console.log(` claim ${s.id}: ${s.label} → ${s.transaction.to}${s.simulation ? ' · o1 sim ' + s.simulation.status : ''} (o1 calldata, unmodified)`);
console.log(` split: ${fmt(treasuryAmt)} ANTc → treasury ${TREASURY_WALLET}`);
console.log(` split: ${fmt(payoutAmt)} ANTc → payout ${PAYOUT || '(not pinned yet)'}`);
const pEth = PAYOUT ? await pub.getBalance({ address: PAYOUT }) : null;
if (PAYOUT && pEth < MIN_PAYOUT_ETH) console.log(` gas: payout wallet has ${formatEther(pEth)} ETH → send ~${formatEther(ETH_TOPUP)} ETH manually from your own wallet (not automated)`);

// full-chain simulation: claim tx(s) then both transfers, from the agent wallet, against current state
const calls = [...plan.steps.map((s) => ({ to: s.transaction.to, data: s.transaction.data })), transfer(TREASURY_WALLET, treasuryAmt), transfer(PAYOUT || placeholder, payoutAmt)];
const sim = await pub.simulateCalls({ account: me, calls });
sim.results.forEach((r, i) => console.log(`  sim ${i + 1}/${calls.length}: ${r.status}${r.status !== 'success' ? ' — ' + (r.error?.shortMessage || r.error?.message || '') : ''}`));
console.log('=====================================================');
const simOk = sim.results.every((r) => r.status === 'success');
log({ result: 'planned', claimable: fmt(claimable), treasury: fmt(treasuryAmt), payout: fmt(payoutAmt), payoutAddr: PAYOUT, simOk });
if (!simOk) stop('simulation failed — not executing');
if (!EXECUTE) stop('Dry run only. To sign and send: node claim-split.mjs --execute', 0);
if (!PAYOUT) stop('payout wallet not pinned — execute refused');

// ---------- 5. execute: claim, measure what actually arrived, split that ----------
// Nonces are tracked locally: a load-balanced RPC may answer from a node a block behind and hand out a used nonce.
const w = wallet(), done = new Set(), hashes = [];
let nonce = await pub.getTransactionCount({ address: me, blockTag: 'pending' });
let got = 0n;                                           // split only the newly claimed ANTc, never older balance
for (const s of plan.steps) {
  for (const d of s.depends_on || []) if (!done.has(d)) stop(`step ${s.id} depends on ${d}, not done`);
  let hash, rc;
  try {
    hash = await w.sendTransaction({ to: s.transaction.to, data: s.transaction.data, value: 0n, nonce: nonce++ });
    rc = await pub.waitForTransactionReceipt({ hash }); hashes.push(hash);
  } catch (e) { log({ result: 'claim-sent-unconfirmed', hash: hash || null, err: String(e?.shortMessage || e?.message || e).slice(0, 300) }); stop(`claim ${s.id}: send/confirm failed (${hash || 'not sent'}) — check basescan; ANTc may be in the agent wallet unsplit`); }
  console.log(`claim ${s.id}: https://basescan.org/tx/${hash} · ${rc.status}`);
  if (rc.status !== 'success') { log({ result: 'claim-reverted', hashes }); stop('claim reverted'); }
  got += receivedInReceipt(rc, ANTC, me);               // what the claim tx itself delivered (its Transfer logs), not a balance diff
  done.add(s.id);
}
if (got > claimable * 2n) { log({ result: "unexpected-amount", got: fmt(got), hashes }); stop(`more ANTc arrived than expected (${fmt(got)}) — not splitting, check manually`); }
if (got <= 0n) { log({ result: 'nothing-arrived', hashes }); stop('claim confirmed but no ANTc arrived — not splitting'); }
const o = got / 2n, p = got - o;
for (const [to, amt] of [[TREASURY_WALLET, o], [PAYOUT, p]]) {
  const t = transfer(to, amt);
  // explicit gas: no eth_estimateGas on a node that may not have seen the claim yet ("exceeds balance" right after it)
  const hash = await w.sendTransaction({ to: t.to, data: t.data, value: 0n, nonce: nonce++, gas: TRANSFER_GAS });
  const rc = await pub.waitForTransactionReceipt({ hash }); hashes.push(hash);
  console.log(`split ${fmt(amt)} ANTc → ${to}: https://basescan.org/tx/${hash} · ${rc.status}`);
  if (rc.status !== 'success') { log({ result: 'split-reverted', hashes }); stop('split transfer reverted'); }
}
log({ result: 'done', claimed: fmt(got), treasury: fmt(o), payout: fmt(p), hashes });
console.log('done.');

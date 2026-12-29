// The live dividend run on a fake chain with real balances: every failure we can think of, then the books must match.
import test from 'node:test';
import assert from 'node:assert/strict';
import { keccak256, toHex, pad, encodeAbiParameters, decodeFunctionData, erc20Abi, parseAbi } from 'viem';
import { runLive } from '../div-live.mjs';
import { divDue } from '../div-lib.mjs';
import { AGENT, PAYOUT, INFRA, DEAD, SVAG, ANTC, NATIVE, ZERO, FEE_ESCROW, CLANKER_ESCROW, KYBER_ROUTER, ESCROW_ABI } from '../div-chain.mjs';

const lc = (a) => a.toLowerCase(), DAY = 864e5, NOW = Date.UTC(2026, 11, 22, 13), T = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const CL = '0x913c992353dc81b7a8ba31496c484e9b6306bd2f6c509a649a38fdf5e1c953b2';
const SWAP = parseAbi(['function swap(address tin, address tout, uint256 amount)']);
const addr = (n) => '0x' + (0xabc0000 + n).toString(16).padStart(40, '1');
const ABI = [...erc20Abi, ...ESCROW_ABI, ...SWAP];
class Crash extends Error {}

function world({ tokens = 0, holders = 4, eth = 10n ** 16n, stranded = [] } = {}) {
  const bal = {}, add = (t, a, v) => { const k = lc(t) + lc(a); bal[k] = (bal[k] || 0n) + v; }, get = (t, a) => bal[lc(t) + lc(a)] || 0n;
  const owed = { [ZERO]: eth }, owed2 = {}; for (let i = 0; i < tokens; i++) owed[addr(9000 + i)] = 10n ** 18n;
  const allow = {}, mined = new Map(), nonces = {}, files = {}, pays = {};
  add(ANTC, AGENT, 777n); add(NATIVE, AGENT, 10n ** 15n);           // money that is not ours to spend
  add(ANTC, PAYOUT, 5_000_000n); add(SVAG, AGENT, 42n);
  const W = { bal: get, add, owed, owed2, mined, nonces, files, pays, allow, hooks: {}, sends: 0 };
  const log = (t, topics, data) => ({ address: t, topics, data, blockHash: pad('0x0'), blockNumber: 1n, logIndex: 0, transactionHash: pad('0x0'), transactionIndex: 0, removed: false });
  const tr = (t, from, to, v) => { if (get(t, from) < v) throw new Error('balance'); add(t, from, -v); add(t, to, v); return log(t, [T, pad(from), pad(to)], encodeAbiParameters([{ type: 'uint256' }], [v])); };
  const exec = (tx) => {
    const d = tx.data === '0x' ? null : decodeFunctionData({ abi: ABI, data: tx.data }), who = tx.from;
    if (d.functionName === 'claimTo') { const book = lc(tx.to) === lc(CLANKER_ESCROW) ? owed2 : owed, c = lc(d.args[0]), v = book[c] || 0n; if (!v) throw new Error('nothing owed'); book[c] = 0n; const t = c === ZERO ? NATIVE : c; add(t, who, v); return [log(tx.to, [CL, pad(who), pad(c), pad(who)], encodeAbiParameters([{ type: 'uint256' }], [v]))]; }
    if (d.functionName === 'approve') { allow[lc(tx.to)] = d.args[1]; return []; }
    if (d.functionName === 'swap') { const [tin, tout, v] = d.args; if (W.hooks.revertSwap?.(lc(tin))) throw new Error('slippage'); if (lc(tin) !== lc(NATIVE)) { if ((allow[lc(tin)] || 0n) < v) throw new Error('allowance'); allow[lc(tin)] -= v; } if (get(tin, who) < v) throw new Error('balance'); add(tin, who, -v); const o = lc(tout) === lc(SVAG) ? v * 10n ** 13n : lc(tin) === lc(NATIVE) ? v / 10n ** 9n : 1_000_000n; add(tout, KYBER_ROUTER, o); return [tr(tout, KYBER_ROUTER, who, o)]; }
    if (lc(d.args[0]) && lc(who) === lc(PAYOUT)) { pays[lc(d.args[0])] = (pays[lc(d.args[0])] || 0) + 1; }
    return [tr(tx.to, who, d.args[0], d.args[1])];
  };
  const wcOf = (address) => ({ account: { address }, chain: { id: 8453 }, prepareTransactionRequest: async (r) => r,
    signTransaction: async (r) => toHex(JSON.stringify({ from: address, to: r.to, data: r.data, value: String(r.value), nonce: r.nonce })) });
  const land = (raw) => { const h = keccak256(raw); if (mined.has(h)) return; const tx = JSON.parse(Buffer.from(raw.slice(2), 'hex').toString()); const k = lc(tx.from); if (tx.nonce !== (nonces[k] || 0)) throw new Error('nonce too low');
    nonces[k] = tx.nonce + 1; const snap = { ...bal }; let logs = [], status = 'success'; try { logs = exec(tx); } catch (e) { Object.assign(bal, snap); status = 'reverted'; } mined.set(h, { status, logs, gasUsed: 100000n, effectiveGasPrice: 10n ** 6n, l1Fee: '0x0' }); W.sends++; };
  W.land = land;
  const rpc = async () => { if (W.hooks.rpc?.()) throw new Error('429 rate limited'); };
  W.pub = {
    getBalance: async ({ address }) => { await rpc(); return W.hooks.staleEth?.() ? 0n : get(NATIVE, address); },
    readContract: async ({ address, functionName, args }) => { await rpc(); return functionName === 'allowance' ? allow[lc(address)] || 0n : get(address, args[0]); },
    getTransactionCount: async ({ address }) => { await rpc(); return nonces[lc(address)] || 0; },
    estimateGas: async ({ value }) => { await rpc(); if (value && (W.hooks.staleEth?.() || get(NATIVE, AGENT) < value)) throw new Error('The total cost exceeds the balance of the account.'); return 100000n; },
    simulateContract: async ({ args }) => { await rpc(); if (W.hooks.refuse?.(lc(args[0]))) { const e = new Error('policy'); e.name = 'ContractFunctionRevertedError'; throw e; } if (W.hooks.odd?.(lc(args[0]))) throw new Error('strange node answer'); return {}; },
    sendRawTransaction: async ({ serializedTransaction: raw }) => { const m = W.hooks.send?.(raw); if (m === 'lost') throw new Error('timeout'); land(raw); if (m === 'crash') { W.dead = true; throw new Crash('killed'); } if (m === 'lie') throw new Error('nonce too low'); return keccak256(raw); },
    getTransactionReceipt: async ({ hash }) => { if (W.dead) throw new Crash('killed'); await rpc(); const r = mined.get(hash); if (!r) { const e = new Error('nf'); e.name = 'TransactionReceiptNotFoundError'; throw e; } return r; },
  };
  const bals = {}; for (let i = 0; i < holders; i++) bals[addr(i)] = String((1n + BigInt(i)) * 10n ** 24n);
  files['snaps.json'] = [{ at: NOW - 3600e3, balances: bals }, { at: NOW - 60e3, balances: bals }];
  files['streaks.json'] = Object.fromEntries(Object.keys(bals).map((a) => [a, NOW - 5 * DAY]));
  if (stranded.length) { files['stranded.json'] = stranded; for (const s of stranded) add(s.tin, AGENT, BigInt(s.amount)); }
  W.lines = [];
  W.deps = { pub: W.pub, wc: wcOf(AGENT), payWc: wcOf(PAYOUT), now: () => W.now || NOW, sleep: async () => { if (W.dead) throw new Crash('killed'); }, out: (s) => W.lines.push(s),
    load: (n, d) => (n in files && files[n] !== null ? structuredClone(files[n]) : d), save: (n, v) => { if (W.dead) throw new Crash('killed'); files[n] = JSON.parse(JSON.stringify(v)); if (W.hooks.saved?.(n, v)) { W.dead = true; throw new Crash('killed'); } },
    readOwed: async () => [[FEE_ESCROW, owed], [CLANKER_ESCROW, owed2]].flatMap(([escrow, b]) => Object.entries(b).map(([c, v]) => [c, v, escrow])).filter(([, v]) => v > 0n).map(([c, amount, escrow]) => ({ escrow, currency: c, tin: c === ZERO ? NATIVE : c, amount, go: true })),
    swapTx: async (tin, tout, amount) => { if (W.hooks.noRoute?.(lc(tin))) throw new Error('no route'); const { encodeFunctionData } = await import('viem'); return { to: KYBER_ROUTER, data: encodeFunctionData({ abi: SWAP, functionName: 'swap', args: [tin, tout, amount] }), value: lc(tin) === lc(NATIVE) ? amount : 0n }; },
    antcUsd: async () => 145, quoteEth: async () => 1_000_000n };
  // start again and again like the scheduler, also after a kill
  W.finish = async (max = 60) => { for (let i = 1; i <= max; i++) { W.dead = false; let r; try { r = await runLive(W.deps); } catch (e) { r = 'retry'; if (!(e instanceof Crash) && !/429|rate/.test(e.message)) W.oops = e; } if (r !== 'retry') return { r, tries: i }; } throw new Error('never finished: ' + W.lines.slice(-5).join('\n')); };
  return W;
}
/** the books: everything claimed is accounted for, nobody paid twice, foreign money untouched */
function check(W, { holders = 4 } = {}) {
  const p = W.files['payouts.json'].payouts; assert.equal(p.length, 1); const e = p[0], total = BigInt(e.antc);
  assert.equal(e.claimed.reduce((s, c) => s + BigInt(c.antc), 0n), total);
  assert.equal(BigInt(e.burn.antc), total * 3000n / 10000n);
  assert.equal(W.bal(SVAG, DEAD), BigInt(e.burn.svag)); assert.equal(W.bal(SVAG, AGENT), 42n);
  assert.equal(W.bal(ANTC, INFRA), BigInt(e.infra.antc)); assert.equal(BigInt(e.infra.antc) + BigInt(e.infra.gas_antc), total * 2000n / 10000n);
  assert.equal(W.bal(ANTC, AGENT), 777n + BigInt(e.infra.gas_antc));
  assert.equal(W.bal(NATIVE, AGENT), 10n ** 15n);
  assert.equal(W.bal(ANTC, PAYOUT) + BigInt(e.holders.paid), 5_000_000n + BigInt(e.holders.to_payout.antc));
  assert.equal(e.holders.count, holders); for (const [a, n] of Object.entries(W.pays)) assert.equal(n, 1, a + ' paid twice');
  for (const t of e.holders.txs) assert.equal(W.bal(ANTC, t.to), BigInt(t.amount));
  assert.equal(W.files['run.json'], null);
}

test('a normal day', async () => { const W = world(); const f = await W.finish(); assert.deepEqual(f, { r: 'done', tries: 1 }); check(W); assert.equal(await runLive(W.deps), 'done'); check(W); });

test('22.12: the node does not see the claimed ETH yet → waits, same run', async () => {
  const W = world(); let n = 0; W.hooks.staleEth = () => W.owed[ZERO] === 0n && n++ < 8;
  assert.equal((await W.finish()).tries, 1); check(W);
});

test('today\'s real case: claimed at 12:01, swap failed → only that is finished, new fees wait for tomorrow', async () => {
  const W = world({ stranded: [{ currency: ZERO, tin: NATIVE, amount: '4327715844552927', tx: '0x6a01', at: NOW - 3600e3 }] });
  await W.finish(); check(W); assert.equal(W.files['payouts.json'].payouts[0].claimed.length, 1);
  assert.equal(W.owed[ZERO], 10n ** 16n); assert.deepEqual(W.files['stranded.json'], []);
});

test('120 different tokens, a third of the calls rate-limited', async () => {
  const W = world({ tokens: 120 }); let x = 7; W.hooks.rpc = () => (x = (x * 48271) % 2147483647) % 3 === 0;   // seeded random
  await W.finish(); check(W); assert.equal(W.files['payouts.json'].payouts[0].claimed.length, 121);
});

test('one token has no route: the others are paid the same day, it is kept and paid the next day', async () => {
  const W = world({ tokens: 3 }), bad = addr(9001); W.hooks.noRoute = (t) => t === bad;
  assert.equal((await W.finish()).tries, 6); check(W);
  assert.equal(W.files['stranded.json'].length, 1); assert.equal(W.files['stranded.json'][0].currency, bad);
  W.hooks = {}; W.now = NOW + DAY; W.files['snaps.json'].forEach((s) => { s.at += DAY; });
  await W.finish(); assert.equal(W.files['payouts.json'].payouts.length, 2); assert.equal(W.files['payouts.json'].payouts[1].claimed[0].currency, bad); assert.deepEqual(W.files['stranded.json'], []);
});

test('swap reverts a few times, then works', async () => { const W = world(); let n = 0; W.hooks.revertSwap = () => n++ < 4; await W.finish(); check(W); });

test('broadcast answers lie or get lost: nothing is sent twice', async () => {
  const W = world({ holders: 30 }); let n = 0; W.hooks.send = () => ['lie', 'lost', null][n++ % 3];
  await W.finish(); check(W, { holders: 30 });
});

test('killed at EVERY possible moment (after each broadcast and each save): always finishes, never pays twice', async () => {
  const ref = world({ tokens: 2 }); let sends = 0, saves = 0; ref.hooks.send = () => { sends++; }; ref.hooks.saved = () => { saves++; }; await ref.finish();
  assert.ok(sends > 10 && saves > 25);
  for (let k = 0; k < sends; k++) { const W = world({ tokens: 2 }); let n = 0; W.hooks.send = () => (n++ === k ? 'crash' : null); await W.finish(); check(W); assert.deepEqual(W.files['payouts.json'].payouts[0].holders.paid, ref.files['payouts.json'].payouts[0].holders.paid); }
  for (let k = 0; k < saves; k++) { const W = world({ tokens: 2 }); let n = 0; W.hooks.saved = () => n++ === k; await W.finish(); check(W); }
});

test('the trader worker takes our nonce in the payout wallet → paid with the next one, once', async () => {
  const W = world(); let n = 0;
  W.hooks.send = (raw) => { const tx = JSON.parse(Buffer.from(raw.slice(2), 'hex').toString()); if (lc(tx.from) === lc(PAYOUT) && n++ === 1) W.nonces[lc(PAYOUT)] = tx.nonce + 1; return null; };
  await W.finish(); check(W);
});

test('ANTc refuses a wallet → blocked, its share goes to tomorrow; an odd node answer never blocks, it is carried', async () => {
  const W = world(); W.hooks.refuse = (a) => a === addr(0); W.hooks.odd = (a) => a === addr(1);
  await W.finish(); check(W, { holders: 2 });
  assert.deepEqual(Object.keys(W.files['blocked.json']), [addr(0)]); assert.ok(BigInt(W.files['pot.json'].rest) > 0n); assert.ok(BigInt(W.files['carry.json'][addr(1)]) > 0n);
});

test('burn impossible for hours: holders and infra are paid at once, burn later', async () => {
  const W = world(); W.hooks.noRoute = (t) => t === lc(ANTC); let r = await runLive(W.deps);
  assert.equal(r, 'retry'); assert.ok(W.bal(ANTC, INFRA) > 0n); assert.equal(Object.keys(W.pays).length, 4);
  W.hooks = {}; await W.finish(); check(W);
});

test('nothing earned → nothing sent', async () => { const W = world({ eth: 0n }); assert.equal((await W.finish()).r, 'nothing'); assert.equal(W.sends, 0); });

test('when to start', () => {
  const at = (h) => Date.UTC(2026, 11, 22, h, 5), base = { hour: 12, open: false };
  assert.equal(divDue({ ...base, now: at(11) }), false); assert.equal(divDue({ ...base, now: at(12) }), true); assert.equal(divDue({ ...base, now: at(17) }), true);
  assert.equal(divDue({ ...base, now: at(13), doneDay: '2026-12-22' }), false); assert.equal(divDue({ ...base, now: at(13), paidDays: ['2026-12-22'] }), false);
  assert.equal(divDue({ ...base, now: at(3), open: true }), true); assert.equal(divDue({ ...base, now: at(13), open: true, nextTry: at(14) }), false);
});

test('fees from Clanker launches go into the same pot (25.12), the same currency in both escrows, also after a kill', async () => {
  for (const kill of [false, true]) {
    const W = world({ tokens: 2 }); W.owed2[ZERO] = 4n * 10n ** 15n; W.owed2[addr(9000)] = 3n * 10n ** 18n;
    let n = 0; if (kill) W.hooks.saved = (f) => f === 'run.json' && ++n % 7 === 0 && n < 60;
    const f = await W.finish(); assert.equal(f.r, 'done'); check(W);
    const c = W.files['payouts.json'].payouts[0].claimed; assert.equal(c.length, 5); assert.equal(c.filter((x) => x.launchpad === 'clanker').length, 2);
    assert.equal(c.filter((x) => x.currency === ZERO).reduce((s, x) => s + BigInt(x.amount), 0n), 14n * 10n ** 15n);
    assert.ok([...Object.values(W.owed), ...Object.values(W.owed2)].every((v) => v === 0n));
  }
});
test('a run saved before 25.12 (no escrow in it) goes on with o1; an unknown escrow is never called', async () => {
  const W = world({ tokens: 1 }); W.files['run.json'] = { date: '2026-12-22', at: NOW, tries: 0, gas: '0', items: [{ currency: ZERO, tin: NATIVE, claim: {}, sw: {} }, { currency: addr(9000), tin: addr(9000), escrow: addr(5), claim: {}, sw: {} }] };
  const f = await W.finish(); assert.equal(f.r, 'done'); assert.equal(W.files['payouts.json'].payouts[0].claimed.length, 1); assert.equal(W.owed[ZERO], 0n); assert.equal(W.owed[addr(9000)], 10n ** 18n);
});

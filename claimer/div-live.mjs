// $SVAG holder dividends: the LIVE run as a resumable list of steps (22.12.2026: "it must always finish").
// claim every currency → swap to ANTc → 30% buy + burn $SVAG · 50% payout wallet → holders · 20% infrastructure.
//
// Why it cannot lose money or pay twice:
//  • the whole run lives in run.json; every tx is signed first and its hash, nonce and raw bytes are SAVED BEFORE it is
//    broadcast. After a crash / restart / RPC error the next start asks the chain what happened to that exact tx:
//    mined → its result is used; never landed and its nonce is gone → only then the step is done again.
//  • amounts come from receipts of our own txs, never from balances, so other agent-wallet money is never touched.
//  • a node that lags (22.12: "exceeds the balance" 0.4 s after the claim) → wait for the balance, then try again.
// → 'done' | 'nothing' | 'retry' (the scheduler starts it again in 10 minutes, it goes on where it stopped)
import { concatHex, encodeFunctionData, erc20Abi, getAddress, keccak256, formatUnits } from 'viem';
import { splitPot, weights, allocate } from './div-lib.mjs';
import { AGENT, PAYOUT, INFRA, DEAD, SVAG, ANTC, ANTC_DEC, NATIVE, ZERO, FEE_ESCROW, ESCROWS, ESCROW_ABI, KYBER_ROUTER, SUFFIX, PAYOUT_SUFFIX, bal, transferData, received } from './div-chain.mjs';

const eq = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();
const A = (v) => formatUnits(BigInt(v), ANTC_DEC);
const msg = (e) => String(e?.shortMessage || e?.message || e).split('\n')[0].slice(0, 160);
const CLAIMED = '0x913c992353dc81b7a8ba31496c484e9b6306bd2f6c509a649a38fdf5e1c953b2';   // FeeEscrow: recipient, currency, destination · amount
export const claimedAmount = (rc, currency, escrow = FEE_ESCROW) => rc.logs.filter((l) => eq(l.address, escrow) && l.topics[0] === CLAIMED && eq('0x' + String(l.topics[1]).slice(26), AGENT) && eq('0x' + String(l.topics[2]).slice(26), currency))
  .reduce((s, l) => s + BigInt(l.data), 0n);
/** the contract itself said no (not a network error) */
export const isRevert = (e) => { for (let x = e; x; x = x.cause) if (/RevertedError$/.test(x.name || '')) return true; return false; };
export class StillPending extends Error {}

/** exactly-once transactions for one wallet. slot = a persisted object: { hash, raw, nonce, done } */
export function once({ wc, pub, pubs = [pub], suffix, persist, sleep, onGas = () => {} }) {
  const who = wc.account.address;
  let next = null;
  // receipt from any node; null = every node that answered says "unknown"; undefined = nobody could answer
  async function receipt(hash) {
    let known = 0;
    for (const p of pubs) { try { const rc = await p.getTransactionReceipt({ hash }); if (rc) return rc; known++; } catch (e) { if (/NotFound/.test(e?.name || '')) known++; } }
    return known === pubs.length ? null : undefined;
  }
  async function settle(slot) {
    let gone = 0;
    for (let i = 0; i < 90; i++) {
      const rc = await receipt(slot.hash);
      if (rc) return rc;
      if (i % 5 === 4) await pub.sendRawTransaction({ serializedTransaction: slot.raw }).catch(() => {});   // the same signed bytes: can only ever land once
      if (rc === null) {
        const used = await pub.getTransactionCount({ address: who, blockTag: 'latest' }).catch(() => 0);
        if (used > slot.nonce) { if (++gone >= 12) return null; } else gone = 0;   // another tx took this nonce: ours can never land
      }
      await sleep(i < 6 ? 500 : 3000);
    }
    throw new StillPending('tx still pending ' + slot.hash);
  }
  return async function run(slot, build, onOk = () => {}) {
    if (slot.done) return;
    let last = null;
    for (let t = 0; t < 6; t++) {
      if (!slot.hash) {
        try {
          const { to, data = '0x', value = 0n } = await build();
          const full = concatHex([data, suffix]);
          const gas = (await pub.estimateGas({ account: wc.account, to, data: full, value })) * 13n / 10n;
          const chainNonce = await pub.getTransactionCount({ address: who, blockTag: 'pending' });
          const nonce = next === null || chainNonce > next ? chainNonce : next;
          const raw = await wc.signTransaction(await wc.prepareTransactionRequest({ to, data: full, value, gas, nonce, chain: wc.chain }));
          Object.assign(slot, { hash: keccak256(raw), raw, nonce }); persist();   // WRITE-AHEAD
          next = nonce + 1;
        } catch (e) { last = e; if (e instanceof StillPending) throw e; await sleep([2000, 4000, 8000, 15000, 20000, 0][t]); continue; }   // nothing was signed: safe to try again
        await pub.sendRawTransaction({ serializedTransaction: slot.raw }).catch(() => {});   // the outcome is read from the chain, not from this answer
      }
      const rc = await settle(slot);
      if (rc) onGas(rc.gasUsed * rc.effectiveGasPrice + BigInt(rc.l1Fee || 0));
      if (rc?.status === 'success') { onOk(rc); slot.done = true; delete slot.raw; persist(); return; }
      last = new Error(rc ? 'tx reverted ' + slot.hash : 'nonce taken by another tx');
      if (!rc) next = slot.nonce + 1;
      slot.failed = [...(slot.failed || []), slot.hash].slice(-5); delete slot.hash; delete slot.raw; delete slot.nonce; persist();
      await sleep(3000);
    }
    throw last;
  };
}

/**
 * deps: { pub, pubs, wc, payWc, load, save, out, sleep, now, quoteEth(), readOwed() → [{ escrow, currency, tin, amount, go }], swapTx(tin, tout, amount) → { to, data, value }, antcUsd() }
 */
export async function runLive(deps) {
  const { pub, pubs = [pub], wc, payWc, load, save, out, sleep, now = Date.now } = deps;
  const dayOf = (t) => new Date(t).toISOString().slice(0, 10), today = dayOf(now());
  let run = load('run.json', null);
  const persist = () => save('run.json', run);
  if (!run) {
    if (load('payouts.json', { payouts: [] }).payouts.some((p) => p.date === today) || load('done.json', null)?.day === today) { out(`div: already done today (${today})`); return 'done'; }
    const waiting = load('stranded.json', []);
    // today's claim already happened (its swap failed) → finish exactly that; new escrow fees wait for tomorrow
    const again = waiting.some((x) => dayOf(x.at) === today);
    const owed = again ? [] : await deps.readOwed();
    if (again) out('div: today\'s fees are claimed already, finishing them');
    run = { date: today, at: now(), tries: 0, gas: '0',
      items: [...waiting.map((x) => ({ currency: x.currency, tin: x.tin, amount: x.amount, claimedAt: x.at, claim: { done: true, hash: x.tx }, sw: x.sw || {}, earlier: true })),
        ...owed.filter((o) => o.go).map((o) => ({ ...(o.escrow && !eq(o.escrow, FEE_ESCROW) ? { escrow: o.escrow } : {}), currency: o.currency, tin: o.tin, claim: {}, sw: {} }))] };
    if (!run.items.length) { save('done.json', { day: today }); out('div: nothing to pay today'); return 'nothing'; }
    persist();
  } else out(`div: going on with the run of ${run.date}`);
  // moved into the run → off the waiting list (also after a crash between the two writes)
  save('stranded.json', load('stranded.json', []).filter((x) => !run.items.some((i) => eq(i.claim.hash, x.tx))));

  const onGas = (g) => { run.gas = String(BigInt(run.gas) + g); };
  const tx = once({ wc, pub, pubs, suffix: SUFFIX, persist, sleep, onGas });
  const ptx = once({ wc: payWc, pub, pubs, suffix: PAYOUT_SUFFIX, persist, sleep });
  const waitFor = async (read, need, what) => {   // a node may lag behind our own last tx
    for (let i = 0; i < 20; i++) { if ((await read().catch(() => 0n)) >= need) return; await sleep(i < 5 ? 1000 : 3000); }
    throw new Error('not enough ' + what);
  };
  async function swapStep(sw, tin, tout, amount) {   // → raw amount received (from the receipt)
    if (sw.got) return BigInt(sw.got);
    const native = eq(tin, NATIVE);
    if (!native && !sw.swap?.hash) {
      const allowance = () => pub.readContract({ address: tin, abi: erc20Abi, functionName: 'allowance', args: [AGENT, KYBER_ROUTER] });
      if ((await allowance()) < amount) {
        sw.approve = sw.approve?.done ? {} : sw.approve || {};
        await tx(sw.approve, async () => ({ to: tin, data: encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [KYBER_ROUTER, amount] }) }));
        await waitFor(allowance, amount, 'allowance');
      }
    }
    await tx(sw.swap ||= {}, async () => { await waitFor(() => bal(pub, tin, AGENT), amount, 'balance for the swap'); return deps.swapTx(tin, tout, amount); }, (rc) => { sw.got = String(received(rc, tout, AGENT)); });
    return BigInt(sw.got);
  }

  // ---------- 1) every currency → ANTc ----------
  if (!run.split) {
    let bad = 0;
    for (const it of run.items) {
      if (it.antc) continue;
      const escrow = it.escrow || FEE_ESCROW, name = it.currency.slice(0, 8) + (it.escrow ? ' (Clanker)' : '');   // no escrow saved = o1
      try {
        if (!ESCROWS.some((e) => eq(e, escrow))) throw new Error('unknown fee escrow');
        if (!it.claim.done) await tx(it.claim, async () => ({ to: escrow, data: encodeFunctionData({ abi: ESCROW_ABI, functionName: 'claimTo', args: [getAddress(it.currency), AGENT] }) }),
          (rc) => { it.amount = String(claimedAmount(rc, it.currency, escrow) || (eq(it.currency, ZERO) ? 0n : received(rc, getAddress(it.currency), AGENT))); it.claimedAt = now(); });
        const amount = BigInt(it.amount);
        it.antc = String(eq(it.currency, ANTC) || amount === 0n ? amount : await swapStep(it.sw, it.tin, ANTC, amount));
        delete it.err; persist();
        out(`div: ${name} ${it.amount} → ${A(it.antc)} ANTc`);
      } catch (e) {
        if (e instanceof StillPending) { out(`div: ${name} ${msg(e)}`); return 'retry'; }
        it.err = msg(e); bad++; persist(); out(`div: ${name} ${it.claim.done ? 'claimed, swap' : 'claim'} not done yet: ${it.err}`);
      }
    }
    const got = run.items.reduce((s, i) => s + BigInt(i.antc || 0), 0n);
    run.tries++; persist();
    // one stubborn token must not hold everybody else: 6 tries (~1 h), then it waits for tomorrow. Nothing at all yet → 18 tries (~3 h)
    const fresh = run.items.some((i) => !i.antc && !i.earlier);   // only leftovers of earlier days fail → a shorter wait
    if (bad && run.tries < (got ? (fresh ? 6 : 3) : 18)) { out(`div: ${bad} of ${run.items.length} not done, trying again soon (${run.tries})`); return 'retry'; }
    const park = run.items.filter((i) => !i.antc && i.claim.done).map((i) => ({ currency: i.currency, tin: i.tin, amount: i.amount, tx: i.claim.hash, at: i.claimedAt, sw: i.sw }));
    if (park.length) { const cur = load('stranded.json', []); save('stranded.json', [...cur, ...park.filter((p) => !cur.some((c) => eq(c.tx, p.tx)))]); out(`div: ${park.length} currency(ies) wait for tomorrow: ${park.map((p) => p.currency).join(', ')}`); }
    if (got === 0n) { save('done.json', { day: run.date }); save('run.json', null); out('div: nothing could be swapped today, all of it is kept for tomorrow'); return 'nothing'; }
    const pot = load('pot.json', { rest: '0', burn: '0' }), s = splitPot(got);
    run.split = { antc: String(got), infra: String(s.infra), burn: String(s.burn + BigInt(pot.burn || 0)), move: String(s.holders + BigInt(pot.holdersKept || 0)), rest: String(pot.rest || 0) };
    run.items = run.items.filter((i) => i.antc);
    Object.assign(run, { burn: { sw: {}, send: {} }, move: {}, infra: {} });
    run.usd = await deps.antcUsd().catch(() => 0);
    persist();
  }

  // ---------- 2) the three parts: one failing never stops the others ----------
  const S = run.split, fails = [];
  const part = async (name, fn) => { try { await fn(); } catch (e) { fails.push(name); out(`div: ${name} not finished yet: ${msg(e)}`); if (e instanceof StillPending) throw e; } };
  try {
    await part('burn', async () => {
      if (run.burn.send.done) return;
      const svag = await swapStep(run.burn.sw, ANTC, SVAG, BigInt(S.burn));
      await tx(run.burn.send, async () => { await waitFor(() => bal(pub, SVAG, AGENT), svag, '$SVAG to burn'); return { to: SVAG, data: transferData(DEAD, svag) }; });
      out(`split burn: ${A(S.burn)} ANTc → ${formatUnits(svag, 18)} SVAG burned`);
    });
    await part('holders', async () => {
      if (!run.move.done) {
        await tx(run.move, async () => { await waitFor(() => bal(pub, ANTC, AGENT), BigInt(S.move), 'ANTc for holders'); return { to: ANTC, data: transferData(PAYOUT, BigInt(S.move)) }; });
        out(`split holders: ${A(S.move)} ANTc → payout wallet ${PAYOUT}`);
      }
      if (!run.plan) {
        const min = run.usd > 0 ? BigInt(Math.ceil(Number(process.env.DIV_MIN_USD || '0.01') / run.usd * 1e8)) : 20_000n;
        const w = weights(load('snaps.json', []), load('streaks.json', {}), now());
        const r = allocate(BigInt(S.move) + BigInt(S.rest), w, load('carry.json', {}), min);
        run.plan = { pay: r.pay.map((p) => ({ addr: p.addr, amount: String(p.amount), tx: {} })), carry: r.carry, rest: String(r.rest), holders: w.size }; persist();
      }
      let left = 0;
      for (const p of run.plan.pay) {
        if (p.tx.done || p.blocked || p.later) continue;
        try {
          if (!p.tx.hash) {
            const sim = () => pub.simulateContract({ account: PAYOUT, address: ANTC, abi: erc20Abi, functionName: 'transfer', args: [getAddress(p.addr), BigInt(p.amount)] });
            try { await sim(); } catch (e) {
              await waitFor(() => bal(pub, ANTC, PAYOUT), BigInt(p.amount), 'ANTc in the payout wallet');
              try { await sim(); } catch (e2) { if (!isRevert(e2)) throw e2; p.blocked = msg(e2); persist(); continue; }   // only a real refusal by ANTc blocks a wallet; a network error never does
            }
          }
          await ptx(p.tx, async () => ({ to: ANTC, data: transferData(p.addr, BigInt(p.amount)) }));
        } catch (e) {
          if (e instanceof StillPending) throw e;
          p.tries = (p.tries || 0) + 1;
          if (p.tries >= 12) { p.later = true; run.plan.carry[p.addr] = p.amount; persist(); out(`div: pay ${p.addr.slice(0, 8)} moved to tomorrow: ${msg(e)}`); continue; }   // one odd wallet never blocks the day; its share is kept
          persist(); left++; out(`div: pay ${p.addr.slice(0, 8)} not done yet: ${msg(e)}`); if (left >= 5) break;   // 5 failures = the network is down, come back later
        }
      }
      if (left) throw new Error('some holders still to pay');
    });
    await part('infra', async () => {
      if (run.infra.tx?.done) return;
      if (!run.infra.antc) {
        const per = await deps.quoteEth().catch(() => 0n);   // ANTc for 0.001 ETH: this run's gas stays in the agent wallet
        const gas = per * BigInt(run.gas) / 10n ** 15n, all = BigInt(S.infra);
        run.infra = { antc: String(all > gas ? all - gas : 0n), gas: String(gas > all ? all : gas), tx: {} }; persist();
      }
      const v = BigInt(run.infra.antc);
      if (v === 0n) { run.infra.tx.done = true; persist(); return; }
      await tx(run.infra.tx, async () => { await waitFor(() => bal(pub, ANTC, AGENT), v, 'ANTc for infra'); return { to: ANTC, data: transferData(INFRA, v) }; });
      out(`split infra: ${A(v)} ANTc → ${INFRA} (gas ${A(run.infra.gas)} ANTc kept)`);
    });
  } catch (e) { if (!(e instanceof StillPending)) throw e; }
  if (fails.length) { out(`div: still open: ${fails.join(', ')}`); return 'retry'; }

  // ---------- 3) books (absolute values from run.json, so writing them twice changes nothing) ----------
  const paid = run.plan.pay.filter((p) => p.tx.done), no = run.plan.pay.filter((p) => p.blocked);
  const sum = (l) => l.reduce((s, p) => s + BigInt(p.amount), 0n);
  const blocked = load('blocked.json', {}); for (const p of no) blocked[p.addr] = { at: now(), why: p.blocked };
  save('blocked.json', blocked); save('carry.json', run.plan.carry);
  save('pot.json', { rest: String(BigInt(run.plan.rest) + sum(no)), burn: '0', holdersKept: '0' });
  const ledger = load('payouts.json', { payouts: [] });
  if (!ledger.payouts.some((p) => p.date === run.date)) {
    ledger.payouts.push({ date: run.date, at: new Date(run.at).toISOString(), claimed: run.items.map((i) => ({ ...(i.escrow ? { launchpad: 'clanker' } : {}), currency: i.currency, amount: i.amount, tx: i.claim.hash, swap: i.sw.swap?.hash, antc: i.antc, ...(i.earlier ? { from_earlier: true } : {}) })),
      antc: S.antc, usd: Number((Number(S.antc) / 1e8 * (run.usd || 0)).toFixed(2)), infra: { antc: run.infra.antc, gas_antc: run.infra.gas, tx: run.infra.tx.hash || null },
      burn: { antc: S.burn, svag: run.burn.sw.got, swap: run.burn.sw.swap.hash, tx: run.burn.send.hash },
      holders: { paid: String(sum(paid)), count: paid.length, to_payout: { antc: S.move, tx: run.move.hash }, txs: paid.map((p) => ({ to: p.addr, amount: p.amount, tx: p.tx.hash })) } });
    save('payouts.json', ledger);
  }
  out(`split holders: ${A(sum(paid))} ANTc → ${paid.length} holders · ${Object.keys(run.plan.carry).length} wait for more${no.length ? ` · ${no.length} refused by ANTc` : ''}`);
  out(`div done: ${A(S.antc)} ANTc (≈ $${(Number(S.antc) / 1e8 * (run.usd || 0)).toFixed(2)})`);
  save('done.json', { day: run.date }); save('run-last.json', run); save('run.json', null);
  return 'done';
}

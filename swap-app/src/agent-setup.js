// ERC-8004 owner tool: ERC-8004 IdentityRegistry.setAgentWallet(agentId, newWallet, deadline, signature) from the owner's
// wallet (Base Account / any wallet via Privy or the direct fallback). Live reads, owner check, simulation, then send —
// through wallet.js, so the site Builder Code (bc_ofkgcsgc) is appended like on every other site tx.
import { encodeFunctionData, concatHex, isHex } from 'viem';
import { REGISTRY, AGENT_ID, NEW_WALLET, registryAbi } from './agent-setup-lib.js';

const $ = (s) => document.querySelector(s);
const el = { connect: $('#as-connect'), who: $('#as-who'), owner: $('#as-owner'), wallet: $('#as-wallet'), check: $('#as-check'),
  deadline: $('#as-deadline'), sig: $('#as-sig'), count: $('#as-count'), sim: $('#as-sim'), send: $('#as-send'), msg: $('#as-msg'),
  list: $('#as-wallets') };
const eq = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const say = (t, kind = '') => { el.msg.textContent = t; el.msg.className = 'msg ' + kind; };
let w = null, owner = null, current = null, simulated = null, busy = false;

$('#as-id').value = String(AGENT_ID);
$('#as-new').value = NEW_WALLET;

async function wallet() {
  if (w) return w;
  w = await import('./wallet.js');
  w.onChange(render);
  w.restore().then(render);
  return w;
}
async function refresh() {
  const m = await wallet();
  try {
    [owner, current] = await Promise.all([
      m.publicClient.readContract({ address: REGISTRY, abi: registryAbi, functionName: 'ownerOf', args: [AGENT_ID] }),
      m.publicClient.readContract({ address: REGISTRY, abi: registryAbi, functionName: 'getAgentWallet', args: [AGENT_ID] })]);
    el.owner.textContent = owner; el.wallet.textContent = current;
    el.wallet.className = eq(current, NEW_WALLET) ? 'ok' : '';
  } catch (e) { el.owner.textContent = el.wallet.textContent = 'read failed — retrying'; }
  render();
}
function inputs() {
  const d = (el.deadline.value || '').trim(), s = (el.sig.value || '').trim();
  const deadline = /^\d{9,11}$/.test(d) ? BigInt(d) : null;
  const signature = isHex(s) && s.length >= 132 ? s : null;
  return { deadline, signature };
}
function render() {
  const s = w ? w.state() : { address: null };
  el.who.textContent = s.address ? s.address : 'not connected';
  el.connect.textContent = s.address ? 'disconnect' : 'connect wallet';
  const isOwner = s.address && owner && eq(s.address, owner);
  el.check.textContent = !s.address ? '—' : isOwner ? '✓ connected wallet is the owner' : '✗ connected wallet is NOT the owner — refusing';
  el.check.className = !s.address ? '' : isOwner ? 'ok' : 'bad';
  const { deadline, signature } = inputs();
  const left = deadline ? Number(deadline) - Math.floor(Date.now() / 1000) : null;
  el.count.textContent = left === null ? 'paste the deadline' : left > 0 ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} left` : 'expired — ask for a new signature';
  el.count.className = left !== null && left <= 0 ? 'bad' : left !== null && left < 60 ? 'warn' : '';
  const ready = isOwner && deadline && signature && left > 0 && !busy;
  el.sim.disabled = !ready;
  el.send.disabled = !(ready && simulated && simulated.key === key());
}
const key = () => { const { deadline, signature } = inputs(); return `${deadline}:${signature}`; };
const calldata = () => { const { deadline, signature } = inputs(); return encodeFunctionData({ abi: registryAbi, functionName: 'setAgentWallet', args: [AGENT_ID, NEW_WALLET, deadline, signature] }); };

el.connect.onclick = async () => {
  const m = await wallet();
  if (m.state().address) { await m.leave(); render(); return; }
  say('opening login…');
  const r = await m.openLogin();
  say('');
  if (r.mode !== 'fallback') return;
  el.list.replaceChildren();
  for (const x of await m.fallbackWallets()) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'wbtn'; b.textContent = x.name;   // text only
    b.onclick = async () => { try { await m.connectFallback(x.id); el.list.replaceChildren(); render(); } catch (e) { say(e.shortMessage || e.message, 'bad'); } };
    el.list.appendChild(b);
  }
};
el.sim.onclick = async () => {
  const m = await wallet(); busy = true; render(); say('simulating…');
  try {
    const acct = m.state().address;
    const r = await m.publicClient.simulateCalls({ account: acct, calls: [{ to: REGISTRY, data: concatHex([calldata(), m.SITE_SUFFIX]) }] });
    const x = r.results[0];
    if (x.status !== 'success') { simulated = null; say('simulation FAILED — not sending: ' + ((x.error && (x.error.shortMessage || x.error.message)) || 'reverted').split('\n').slice(0, 2).join(' '), 'bad'); }
    else { simulated = { key: key() }; say(`simulation OK (gas ${x.gasUsed}) — press send and confirm in your wallet`, 'ok'); }
  } catch (e) { simulated = null; say('simulation error: ' + (e.shortMessage || e.message), 'bad'); }
  busy = false; render();
};
el.send.onclick = async () => {
  const m = await wallet(); busy = true; render(); say('confirm in your wallet…');
  try {
    const hash = await m.sendCall(REGISTRY, calldata());
    const a = document.createElement('a'); a.href = 'https://basescan.org/tx/' + hash; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = 'view on basescan ↗';
    el.msg.replaceChildren('done ✓ ', a); el.msg.className = 'msg ok'; simulated = null;
    await refresh();
  } catch (e) { say(/reject|denied|cancel/i.test(e.message || '') ? 'cancelled in wallet' : (e.shortMessage || e.message), 'bad'); }
  busy = false; render();
};
for (const i of [el.deadline, el.sig]) i.addEventListener('input', () => { simulated = null; render(); });
setInterval(render, 1000);
refresh(); setInterval(refresh, 10000);

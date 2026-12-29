// Wallet layer (loaded only when the swap zone needs it). Login/connect UI = Privy (lazy React island, ./privy.jsx):
// a wallet (MetaMask, Base Account / Coinbase Wallet, detected browser wallets incl. Rabby, WalletConnect) OR X (Privy
// embedded wallet). An external wallet always wins when both are there. Base (8453) only.
// Sends go through viem over the active wallet's own EIP-1193 provider, and EVERY transaction gets the site Builder Code
// (ERC-8021, bc_ofkgcsgc) attached HERE, per call: appended to the calldata for EOAs, or as the `dataSuffix` capability of
// wallet_sendCalls for smart wallets (so it lands at the end of the UserOperation callData) — see sendRaw.
import { createPublicClient, createWalletClient, custom, http, concatHex, encodeFunctionData, erc20Abi, getAddress, pad, toHex } from 'viem';
import { base } from 'viem/chains';
import { Attribution } from 'ox/erc8021';

export const SITE_BUILDER_CODE = 'bc_ofkgcsgc';
export const SITE_SUFFIX = Attribution.toDataSuffix({ codes: [SITE_BUILDER_CODE] });

const pub = createPublicClient({ chain: base, transport: http('https://mainnet.base.org'), pollingInterval: 1000 });
let P = null;            // Privy bridge
let active = null;       // active Privy wallet object (ConnectedWallet)
const listeners = new Set();

const SMART = new Set(['base_account', 'coinbase_wallet', 'coinbase_smart_wallet']); // wallets that estimate their own gas
// 20.12: one account can hold the person's own wallet AND the svagbot wallet (embedded, tied to their X); they pick
// which one the site uses (nav menu). Default: their own wallet first, else the svagbot one. The choice is kept per browser.
const PREF = 'svag:use';
let prefer = null; try { prefer = localStorage.getItem(PREF); } catch (e) {}
const own = (s) => (s.wallets || []).find((w) => w.address && w.walletClientType !== 'privy') || null;
const bot = (s) => (s.wallets || []).find((w) => w.address && w.walletClientType === 'privy') || null;
function pick(s) {
  if (prefer === 'svagbot' && bot(s)) return bot(s);
  return own(s) || bot(s);
}
// the wallets this account can use right now: [{ use: 'own' | 'svagbot', address, active }]
export function choices() {
  if (direct || !P) return [];
  const o = own(P.state), lo = !o && P.state.authenticated && P.state.ownLinked;   // linked but not connected here: switching reconnects it
  return [(o || lo) && { use: 'own', address: o ? o.address : lo }, bot(P.state) && { use: 'svagbot', address: bot(P.state).address }]
    .filter(Boolean).map((c) => ({ ...c, active: !!active && active.address === c.address }));
}
export function useWallet(use) {
  prefer = use === 'svagbot' ? 'svagbot' : 'own'; try { localStorage.setItem(PREF, prefer); } catch (e) {}
  if (P && !direct) { if (prefer === 'own' && !own(P.state) && P.state.ownLinked) P.connectExternal(); active = pick(P.state); notify(); }
  return state();
}
export async function linkWallet() { const p = await timeout(privy(), PRIVY_TIMEOUT_MS, 'privy not ready'); return p.linkWallet(); }
let privyMod = null, privyLoading = null, direct = false;   // direct = connected via the fallback (not Privy)
const notify = () => listeners.forEach((f) => f(state()));
function privy() {
  if (P) return Promise.resolve(P);
  return privyLoading ||= (async () => {
    privyMod = await import('./privy.jsx');
    const b = await privyMod.mountPrivy();                  // resolves only once Privy reports ready
    b.subscribe((s) => { if (!direct) { active = pick(s); notify(); } });
    if (!direct) active = pick(b.state);
    P = b; return P;
  })();
}
// ---- never leave the user stuck: Privy gets PRIVY_TIMEOUT_MS to become ready AND show its modal, else fallback ----
export const PRIVY_TIMEOUT_MS = 6000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const timeout = (p, ms, why) => Promise.race([p, sleep(ms).then(() => { throw new Error(why); })]);
async function waitFor(fn, ms, why) { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return; await sleep(150); } throw new Error(why); }
function diagnose(reason) {
  const s = privyMod && privyMod.bridge ? privyMod.bridge.state : null;
  const iframe = [...document.querySelectorAll('iframe')].some((f) => /auth\.privy\.io/.test(f.src));
  // one clear line the owner can copy from the console
  console.error(`[svag wallet] Privy login unavailable → using direct wallet connect. reason: ${reason} · origin: ${location.origin} · ` +
    `privy sdk loaded: ${!!privyMod} · privy ready: ${s ? s.ready : 'no'} · wallets ready: ${s ? s.walletsReady : 'no'} · auth.privy.io iframe: ${iframe ? 'present' : 'missing'} · ` +
    `fix: Privy dashboard → App settings → Domains → Allowed Origins must contain exactly ${location.origin}; also check that no extension/ad-blocker blocks auth.privy.io.`);
}

export function state() { return { address: active ? active.address : null, chainId: active ? Number(String(active.chainId || '').split(':')[1]) || null : null, kind: active ? active.walletClientType : null, direct,
  // Privy account: logged in, linked X ({ id, username, name, avatar }) and the embedded (svag bot) wallet address
  authed: !direct && !!(P && P.state.authenticated), x: !direct && P ? P.state.x : null, embedded: !direct && P ? P.state.embedded : null, choices: choices(), ready: !!(P && P.state.ready) }; }
export async function loginX() { const p = await timeout(privy(), PRIVY_TIMEOUT_MS, 'privy not ready'); active = null; const r = p.loginX(); notify(); return r; }
export async function linkX() { const p = await timeout(privy(), PRIVY_TIMEOUT_MS, 'privy not ready'); return p.linkX(); }
export async function ensureEmbedded() { const p = await timeout(privy(), PRIVY_TIMEOUT_MS, 'privy not ready'); return p.ensureEmbedded(); }
export async function accessToken() { const p = await timeout(privy(), PRIVY_TIMEOUT_MS, 'privy not ready'); return p.token(); }
// 20.12 svagbot top up: send ETH from the person's own wallet (connected through Privy's wallet picker) to their svagbot
// wallet. Same send path as swaps, so the site Builder Code rides along. → { hash, from }
const extOf = (s) => (s.wallets || []).find((w) => w.address && w.walletClientType !== 'privy') || null;
export async function fundFrom(to, value) {
  const p = await timeout(privy(), PRIVY_TIMEOUT_MS, 'privy not ready');
  let ext = extOf(p.state);
  if (!ext) {
    p.connectExternal();
    let seen = false; const t = Date.now();
    while (!(ext = extOf(p.state))) {
      const open = !!document.querySelector('#privy-modal-content'); if (open) seen = true;
      if ((seen && !open) || Date.now() - t > 180000) throw Object.assign(new Error('no wallet connected'), { code: 4001 });
      await sleep(200);
    }
  }
  if (Number(String(ext.chainId || '').split(':')[1]) !== base.id) await ext.switchChain(base.id);
  const { hash } = await sendRaw({ to, data: '0x', value }, ext);
  return { hash, from: ext.address };
}
export async function exportKey() { const p = await timeout(privy(), PRIVY_TIMEOUT_MS, 'privy not ready'); return p.exportKey(); }
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export async function restore() { try { await timeout(privy(), PRIVY_TIMEOUT_MS, 'privy not ready'); } catch (e) {} return state(); }
/** → { mode: 'privy' } when Privy's modal is on screen, or { mode: 'fallback', reason } — then call fallbackWallets() */
export async function openLogin() {
  const t0 = Date.now();
  try {
    const p = await timeout(privy(), PRIVY_TIMEOUT_MS, `Privy SDK not ready after ${PRIVY_TIMEOUT_MS / 1000}s`);
    await p.open();
    await waitFor(() => document.querySelector('#privy-modal-content'), Math.max(2000, PRIVY_TIMEOUT_MS - (Date.now() - t0)), 'Privy modal did not appear');
    return { mode: 'privy' };
  } catch (e) { diagnose(e.message); return { mode: 'fallback', reason: e.message }; }
}

// ---- fallback: direct EIP-6963 / window.ethereum wallets + Base Account SDK (no Privy involved) ----
const announced = new Map();
if (typeof window !== 'undefined') {
  window.addEventListener('eip6963:announceProvider', (e) => { if (e.detail && e.detail.info && e.detail.provider) announced.set(e.detail.info.uuid, e.detail); });
  window.dispatchEvent(new Event('eip6963:requestProvider'));
}
export async function fallbackWallets() {
  window.dispatchEvent(new Event('eip6963:requestProvider')); await sleep(250);
  const list = [...announced.values()].map((d) => ({ id: d.info.uuid, name: String(d.info.name || 'Wallet').slice(0, 40), icon: /^data:image\//.test(d.info.icon || '') ? d.info.icon : null, kind: 'injected' }));
  if (!list.length && window.ethereum) list.push({ id: 'window.ethereum', name: 'Browser wallet', icon: null, kind: 'injected' });
  list.push({ id: 'base_account', name: 'Base Account', icon: '/img/Base_square_blue.svg', kind: 'base_account' });
  return list;
}
export async function connectFallback(id) {
  let provider, kind = 'injected';
  if (id === 'base_account') {
    const { createBaseAccountSDK } = await import('@base-org/account');
    provider = createBaseAccountSDK({ appName: '$SVAG · svagbot.com', appLogoUrl: location.origin + '/img/icon-512.png', appChainIds: [base.id],
      preference: { telemetry: false, attribution: { dataSuffix: SITE_SUFFIX } } }).getProvider();
    kind = 'base_account';
  } else provider = id === 'window.ethereum' ? window.ethereum : announced.get(id)?.provider;
  if (!provider) throw new Error('wallet not found');
  const [addr] = await provider.request({ method: 'eth_requestAccounts' });
  const w = { address: getAddress(addr), walletClientType: kind, chainId: 'eip155:' + parseInt(await provider.request({ method: 'eth_chainId' }), 16),
    getEthereumProvider: async () => provider,
    async switchChain() {
      try { await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0x2105' }] }); }
      catch (e) {
        if (e && (e.code === 4902 || /unrecognized|not added/i.test(e.message || ''))) await provider.request({ method: 'wallet_addEthereumChain', params: [{ chainId: '0x2105', chainName: 'Base',
          nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: ['https://mainnet.base.org'], blockExplorerUrls: ['https://basescan.org'] }] });
        else throw e;
      }
      w.chainId = 'eip155:' + base.id;
    } };
  if (provider.on) {
    provider.on('accountsChanged', (a) => { if (!direct || active !== w) return; if (!a || !a.length) { active = null; direct = false; } else w.address = getAddress(a[0]); notify(); });
    provider.on('chainChanged', (c) => { w.chainId = 'eip155:' + parseInt(c, 16); notify(); });
  }
  direct = true; active = w; notify();
  return state();
}

export async function leave() {
  if (direct) { direct = false; active = null; notify(); return; }
  const p = await timeout(privy(), PRIVY_TIMEOUT_MS, 'privy not ready').catch(() => null);
  if (p) await p.logout();
  active = null; notify();
}
export async function ensureBase() { if (active && state().chainId !== base.id) await active.switchChain(base.id); }

export const balanceOf = async (token, owner) => token === 'native'
  ? pub.getBalance({ address: owner })
  : pub.readContract({ address: token, abi: erc20Abi, functionName: 'balanceOf', args: [owner] });
export const allowance = (token, owner, spender) => pub.readContract({ address: token, abi: erc20Abi, functionName: 'allowance', args: [owner, spender] });

// ---- Builder Code placement (base-docs specifications/builder-codes/for-app-developers + for-wallet-developers) ----
// Base attributes the suffix at the END of the tx `input` (EOA) or of each UserOperation `callData` (ERC-4337).
//  • EOA: we append the suffix to the calldata ourselves (= viem `dataSuffix` on sendTransaction) → last bytes of tx input.
//  • Smart wallet: the wallet wraps our call into its own userOp callData (executeBatch…), so a suffix we append to the
//    inner call ends up in the MIDDLE. Instead we send `wallet_sendCalls` with the `dataSuffix` capability and the inner
//    call WITHOUT our suffix; the wallet appends it to the userOp callData (no double append). The capability is sent as
//    required (no `optional`), so a wallet that doesn't support it rejects instead of silently dropping it → we then fall
//    back to today's path (eth_sendTransaction with the suffix appended to the calldata), so a code is never lost.
export const SUFFIX_CAPABILITY = { dataSuffix: { value: SITE_SUFFIX } };
const UNSUPPORTED = new Set([5700, 5710, 4200, -32601, -32602]);  // EIP-5792 unsupported capability / chain, EIP-1193 unsupported method, JSON-RPC method not found / bad params
export function isUnsupported(e) {
  for (let x = e; x; x = x.cause) {
    if (x.code === 4001 || /user (rejected|denied)|rejected the request/i.test(x.message || '')) return false;   // the user said no → never re-prompt
    if (UNSUPPORTED.has(x.code)) return true;
    if (/(not supported|unsupported|method not found|does not exist|not implemented|unknown method|does not support)/i.test(x.message || '')) return true;
  }
  return false;
}
// a deployed contract account (not an EIP-7702-delegated EOA, whose code starts 0xef0100) → smart wallet
async function isContractAccount(addr) {
  try { const c = await pub.getCode({ address: addr }); return !!c && c !== '0x' && !c.toLowerCase().startsWith('0xef0100'); } catch (e) { return false; }
}
export async function isSmartWallet(wallet) { return SMART.has(wallet.walletClientType) || isContractAccount(wallet.address); }

// Smart wallets choose their own gas limit = about the gas they saw used; the ANTc pools revert when gas left at their
// check is under ~250k, so many smart-wallet swaps failed (13.12). Fix: one extra no-op call AFTER the
// swap in the same batch (same single signature) to our soft gas pad 0xc6561f96…8f5b (28-byte contract, deployed 13.12
// by the agent wallet, tx 0xa5fc428b…): with plenty of gas it burns ~283k in a precompile (so the wallet budgets that),
// with little gas it just stops. Never reverts, holds nothing. The swap runs first and gets the headroom.
// (A plain precompile pad was tried first and failed: it ran out of gas itself and reverted the batch.)
// v1 soft pad 0xc6561f96…8f5b did nothing (the wallet estimates by success). v2 hybrid 0xb97b1066…0ab3 (tx 0x94d4bf02…):
// REQUIRES the burn when tx.gasprice < basefee (a gas estimate), so the wallet budgets it; on chain it only burns if
// >300k gas is left, else stops. Source + notes: apps/wallet-tools/gas-pad/deploy.mjs.
export const GAS_PAD_CALL = { to: '0xb97b1066e341ca04c366f75cf4e2b1a1c7bd0ab3', data: '0x', value: 0n };
const PAD_ENABLED = false;   // OFF 13.12 after the v2 live test (0 of 4)
const PAD_FOR = new Set(['0x6131b5fae19ea4f9d964eac0408e4408b66337b5', '0x1231deb6f5749ef6ce6943a275a1d3e7486f4eae']);   // KyberSwap router, LI.FI Diamond
// Real cause (13.12, measured on 9 failed userOps): the wallet's gas limit is the EXACT minimum at estimate time, so a
// few hundred gas of drift by inclusion trips the ANTc pools' gas-left guard. Fix: a gas FLOOR call BEFORE the swap in
// the same batch (one signature, one tx). Floor contract 0xb3d1…7220 (12 bytes, no storage/owner/funds, deployed 13.12
// by the agent wallet, tx 0x78606aff…): reverts unless gasleft() >= the 32-byte number we pass, burns nothing. The
// wallet's estimate must clear the floor, so the swap after it gets that headroom (+~25% in simulation of the failed
// swaps). Unused gas is not charged (EntryPoint v0.6). Source: apps/wallet-tools/gas-pad/deploy.mjs --floor.
export const GAS_FLOOR = '0xb3d1decacf97c1b6892c84b4f1d927ec150a7220';
const FLOOR_ENABLED = true;
export const floorCall = (swapGas) => ({ to: GAS_FLOOR, data: pad(toHex(swapGas * 85n / 100n)), value: 0n });   // swapGas = simulated gas ×1.35 + 50k → floor ≈ used ×1.15 + 42k

// build + submit one tx through the wallet's provider; the Builder Code is always attached (exported for the test)
// → { hash, viaCalls } ; viaCalls = sent as wallet_sendCalls (status already final), else a plain tx hash
export async function sendRaw({ to, data, value = 0n, gas }, wallet = active, { smart } = {}) {
  if (!wallet) throw new Error('connect a wallet first');
  const provider = await wallet.getEthereumProvider();
  const wc = createWalletClient({ account: wallet.address, chain: base, transport: custom(provider) });
  if (smart === undefined) smart = await isSmartWallet(wallet);
  if (smart) {
    let id = null;
    const calls = [{ to, data, value }];
    if (FLOOR_ENABLED && gas && PAD_FOR.has(String(to).toLowerCase())) calls.unshift(floorCall(BigInt(gas)));
    if (PAD_ENABLED && PAD_FOR.has(String(to).toLowerCase())) calls.push(GAS_PAD_CALL);
    try { ({ id } = await wc.sendCalls({ calls, capabilities: SUFFIX_CAPABILITY })); }
    catch (e) { if (!isUnsupported(e)) throw e; }
    if (id) {
      const st = await wc.waitForCallsStatus({ id, timeout: 600_000, pollingInterval: 1500 });
      const hash = st.receipts && st.receipts.length ? st.receipts[st.receipts.length - 1].transactionHash : null;
      // smart wallets pick their own gas limit; on the ANTc pools it is sometimes too tight on the first try → caller may retry
      if (st.status !== 'success') throw Object.assign(new Error('transaction reverted'), { smartRevert: true });
      if (!hash) throw new Error('wallet returned no transaction hash');
      return { hash, viaCalls: true };
    }
  }
  const hash = await wc.sendTransaction({ to, data: concatHex([data, SITE_SUFFIX]), value, ...(gas && !smart ? { gas } : {}) });
  return { hash, viaCalls: false };
}
async function send(tx) {
  await ensureBase();
  const { hash, viaCalls } = await sendRaw(tx);
  if (viaCalls) return hash;   // wallet_getCallsStatus already reported success (= the userOp itself succeeded)
  const receipt = await pub.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error('transaction reverted');
  return hash;
}
// exact-amount approval only (never unlimited)
export const approveExact = (token, spender, amount) =>
  send({ to: token, data: encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [spender, amount] }) });
export const sendSwap = (to, data, value, gas) => send({ to, data, value, gas });
// generic one-call helpers (agent-setup page): same send path → Builder Code suffix always appended
export const sendCall = (to, data) => send({ to, data });
export const publicClient = pub;

// Simulate the EXACT tx we are about to ask the user to sign (same calldata incl. Builder Code suffix, same value, from
// the user's account) against the current chain state with eth_simulateV1. If the token needs an allowance, the exact
// approve is simulated first in the same batch. → { ok, reason, gas (with buffer), needsApproval }
export async function simulateSwap({ account, to, data, value, token, amount }) {
  let needsApproval = false;
  if (token) needsApproval = (await allowance(token, account, to)) < amount;
  const calls = [];
  if (needsApproval) calls.push({ to: token, data: encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [to, amount] }) });
  calls.push({ to, data: concatHex([data, SITE_SUFFIX]), value });
  const r = await pub.simulateCalls({ account, calls });
  const last = r.results[r.results.length - 1];
  const bad = r.results.find((x) => x.status !== 'success');
  if (bad) return { ok: false, needsApproval, reason: ((bad.error && (bad.error.shortMessage || bad.error.message)) || 'reverted').split('\n')[0].slice(0, 140) };
  return { ok: true, needsApproval, gas: last.gasUsed * 135n / 100n + 50000n };
}

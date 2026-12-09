// Read-only live dry run of the off-schedule decision (no keys, nothing signed, no child process).
// node test/live-dry.mjs        (claimable comes from o1 only if O1_API_KEY is in the environment; never printed)
import { createPublicClient, http } from 'viem';
import { base } from 'viem/chains';
import { parseConfig, gate, fundsCheck, readReserve, readClaimable, AGENT_WALLET, fmtA } from '../offschedule.mjs';
const pub = createPublicClient({ chain: base, transport: http(process.env.BASE_RPC_URL || 'https://mainnet.base.org') });
const cfg = parseConfig(process.env), now = Date.now();
const r = await readReserve({ pub, url: process.env.RESERVE_URL, now, maxAgeMs: cfg.signalMaxAgeMs });
const eth = await pub.getBalance({ address: AGENT_WALLET });
console.log(`payout balance ${fmtA(r.balance)} ANTc · reserve used ${fmtA(r.reserve)} ANTc [${r.src}] · agent ETH ${Number(eth) / 1e18}`);
const g = gate({ now, cfg, state: { lastRunAt: 0, day: null, runs: 0 }, running: false, reserve: r.reserve });
console.log('gate:', g.go ? 'GO (reserve below ' + fmtA(cfg.minReserve) + ')' : 'skip — ' + g.why);
let claimable = null;
if (process.env.O1_API_KEY) {
  const api = async (p) => { const res = await fetch('https://api.launch.o1.exchange/v1' + p, { headers: { 'x-api-key': process.env.O1_API_KEY, accept: 'application/json' } }); if (!res.ok) throw new Error('o1 HTTP ' + res.status); return res.json(); };
  claimable = await readClaimable({ api });
  console.log(`claimable ${fmtA(claimable)} ANTc`);
} else console.log('claimable: not read (no O1_API_KEY in this environment)');
const f = claimable === null ? null : fundsCheck({ cfg, claimable, eth });
console.log('funds:', f ? (f.go ? 'ok' : 'skip — ' + f.why) : `gas ${eth >= cfg.minEth ? 'ok' : 'LOW'}, claimable unknown`);
console.log('decision:', g.go && f?.go ? 'WOULD RUN claim-split --auto now (dry run: not started)' : g.go ? 'would run if claimable ≥ ' + fmtA(cfg.minClaim) + ' ANTc' : 'no run');

// Writes api/payouts-seed.json: every ANTc payout from the payout wallet up to now, read from Base logs. Run before
// build:api (npm run seed && npm run build:api). A stale or missing-days seed is safe: the rest is read live.
import fs from 'node:fs';
const F = new URL('./api/payouts-seed.json', import.meta.url); if (!fs.existsSync(F)) fs.writeFileSync(F, JSON.stringify({ to: '62589999', wallets: [], logs: [] }));
const { payouts, _index } = await import('./api/endpoints/earn.mjs');
await payouts(); const { to, logs } = _index(), n = new Map(), noTime = logs.filter((l) => !l.at).length;
if (noTime) throw new Error(noTime + ' payouts without a time, seed not written');
const w = (a) => { if (!n.has(a)) n.set(a, n.size); return n.get(a); }, out = { to: String(to), wallets: [], logs: logs.map((l) => [w(l.to), String(l.value), Number(l.block), l.tx, l.logIndex, l.at]) };
out.wallets = [...n.keys()]; fs.writeFileSync(F, JSON.stringify(out)); console.log('seed: ' + logs.length + ' payouts to block ' + to + ', sum ' + logs.reduce((s, l) => s + l.value, 0n));

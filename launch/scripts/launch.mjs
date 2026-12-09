// Usage:
//   npm run launch                 -> prepare + show full plan, NO signing (dry run)
//   npm run launch -- --execute    -> prepare, check the plan, then sign & send from the agent wallet
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { api, account, wallet, pub, eth, CHAIN_ID } from './lib.mjs';

const EXECUTE = process.argv.includes('--execute');
const cfgPath = new URL('../token.json', import.meta.url);
const t = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
const me = account().address;

const imgFile = path.resolve(path.dirname(cfgPath.pathname), t.image);
const ext = path.extname(imgFile).toLowerCase();
const mime = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' }[ext];
if (!mime) throw new Error('Image must be png/jpg/webp/gif');
const img = fs.readFileSync(imgFile);
if (img.length > 2 * 1024 * 1024) throw new Error('Image must be <= 2 MB');

const body = {
  chain_id: CHAIN_ID,
  creator: me,
  market: t.market || 'standard',
  quote_address: t.quote || '0x0000000000000000000000000000000000000000',
  token: {
    name: t.name, symbol: t.symbol, description: t.description || '',
    website: t.website || undefined, x: t.x || undefined, telegram: t.telegram || undefined,
    editable_metadata: !!t.editable_metadata, extra_metadata: [],
    image_base64: img.toString('base64'), image_type: mime,
  },
};
if (t.dev_buy_eth && Number(t.dev_buy_eth) > 0) {
  body.dev_buy = {
    funding_token: '0x0000000000000000000000000000000000000000',
    amount_in_raw: (BigInt(Math.round(Number(t.dev_buy_eth) * 1e9)) * 10n ** 9n).toString(),
    slippage_bps: t.slippage_bps || 500,
  };
}

async function prepare() {
  const r = await api('/launches/prepare', { method: 'POST', body, headers: { 'Idempotency-Key': randomUUID() } });
  return r.data;
}

let plan = await prepare();
const bal = await pub.getBalance({ address: me });
const totalValue = plan.steps.filter(s => s.kind === 'transaction').reduce((a, s) => a + BigInt(s.transaction.value || '0'), 0n);

console.log('================ LAUNCH PLAN ================');
console.log('Token:            ', t.name, `($${t.symbol})`);
console.log('Creator wallet:   ', me, `| balance ${eth(bal)}`);
console.log('Predicted address:', plan.predicted_token_address);
console.log('Image:            ', plan.image_url);
if (plan.creation_fee) console.log('Creation fee:     ', JSON.stringify(plan.creation_fee));
if (body.dev_buy) console.log('Dev buy:          ', t.dev_buy_eth, 'ETH');
console.log('Total ETH sent (excl. gas):', eth(totalValue));
console.log('Review:', JSON.stringify(plan.review));
for (const i of plan.issues || []) console.log(`ISSUE [${i.severity}] ${i.code}: ${i.detail || ''}`);
console.log('Steps:');
for (const s of plan.steps) console.log(` - ${s.id} [${s.kind}] ${s.label}`, s.depends_on?.length ? `after ${s.depends_on.join(',')}` : '', s.simulation ? `sim=${s.simulation.status}` : '', s.kind === 'transaction' ? `to=${s.transaction.to} value=${eth(s.transaction.value || '0')}` : '');
console.log('============================================');

if ((plan.issues || []).some(i => i.severity === 'blocking')) { console.log('Blocking issue: not launching.'); process.exit(1); }
if (totalValue > bal) { console.log('Not enough ETH in the wallet for this plan (plus gas). Top it up first.'); process.exit(1); }
if (!EXECUTE) { console.log('Dry run only. To sign and send: npm run launch -- --execute'); process.exit(0); }

const w = wallet();
async function run(steps) {
  const done = new Set(); let lastHash;
  for (const s of steps) {
    for (const d of s.depends_on || []) if (!done.has(d)) throw new Error(`Step ${s.id} depends on ${d}, which is not done`);
    if (s.kind !== 'transaction') throw new Error(`Step ${s.id} needs a ${s.kind} signature; not supported for this launch type`);
    const tx = s.transaction;
    if (tx.chain_id !== CHAIN_ID || tx.from.toLowerCase() !== me.toLowerCase()) throw new Error(`Step ${s.id} has unexpected chain/from`);
    console.log(`Sending ${s.id} (${s.label})...`);
    const hash = await w.sendTransaction({ to: tx.to, data: tx.data, value: BigInt(tx.value || '0') });
    console.log('  tx:', `https://basescan.org/tx/${hash}`);
    const rc = await pub.waitForTransactionReceipt({ hash });
    if (rc.status !== 'success') throw new Error(`Step ${s.id} reverted: ${hash}`);
    done.add(s.id); lastHash = hash;
  }
  return lastHash;
}

let last = await run(plan.steps);
if (plan.requires_reprepare) {
  console.log('Approvals done, preparing the final launch transaction...');
  plan = await prepare();
  last = await run(plan.steps);
}
console.log('\nLaunched! Token:', plan.predicted_token_address);
console.log('Basescan: https://basescan.org/token/' + plan.predicted_token_address);
try {
  for (let i = 0; i < 10; i++) {
    const st = await api(`/transactions/${CHAIN_ID}/${last}`);
    if (st.data) { console.log('o1 indexer:', JSON.stringify({ chain: st.data.chain?.status, indexing: st.data.indexing?.status })); if (st.data.indexing?.status === 'complete') break; }
    await new Promise(r => setTimeout(r, 6000));
  }
} catch (e) { console.log('(indexer check skipped:', e.message, ')'); }

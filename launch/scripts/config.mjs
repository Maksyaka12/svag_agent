// Shows which paired assets (quote_address) and creation fees are live on Base.
import { api, CHAIN_ID } from './lib.mjs';
const r = await api(`/config?chain_id=${CHAIN_ID}&market=all&include=chains,suites,quotes&active_only=true`);
const d = r.data || {};
console.log('Quotes (use address as "quote" in token.json):');
for (const q of d.quotes || []) console.log(' -', q.symbol, q.address, q.selectable === false ? '(not selectable)' : '');
console.log('\nSuites:');
for (const s of d.suites || []) console.log(' -', s.suite_id || s.id, s.launch_product || '', s.active_for_creation ? 'active' : 'inactive', s.creation_fee ? JSON.stringify(s.creation_fee) : '');
if (process.argv.includes('--raw')) console.log(JSON.stringify(r, null, 2));

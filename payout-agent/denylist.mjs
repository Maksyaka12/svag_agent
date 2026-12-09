// P1 sanctions screening: build state/denylist.json from the official OFAC SDN list (US Treasury).
// Takes every EVM address OFAC lists as "Digital Currency Address - <ETH|USDT|USDC|…> 0x…".
// Run daily (the worker also refreshes it itself). If the list is older than DENYLIST_MAX_AGE_H, live payouts stop (fail closed).
//   node denylist.mjs
import { writeFileSync, readFileSync, renameSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SDN_URL = process.env.OFAC_SDN_URL || 'https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/SDN.CSV';
const STATE = process.env.STATE_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), 'state');
export const DENYLIST_FILE = path.join(STATE, 'denylist.json');

export function parseSdn(text) {
  const set = new Set();
  for (const m of text.matchAll(/Digital Currency Address - [A-Z0-9]+ (0x[0-9a-fA-F]{40})\b/g)) set.add(m[1].toLowerCase());
  return [...set].sort();
}

export async function refreshDenylist() {
  const res = await fetch(SDN_URL, { signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error('OFAC download failed: HTTP ' + res.status);
  const text = await res.text();
  const addresses = parseSdn(text);
  if (addresses.length < 50) throw new Error(`OFAC list looks wrong (${addresses.length} EVM addresses) — keeping the old one`);
  mkdirSync(STATE, { recursive: true });
  const out = { source: SDN_URL, fetchedAt: new Date().toISOString(), count: addresses.length, addresses };
  writeFileSync(DENYLIST_FILE + '.tmp', JSON.stringify(out, null, 1)); renameSync(DENYLIST_FILE + '.tmp', DENYLIST_FILE);
  return out;
}

// → { set, ageH } ; ageH = Infinity when missing or in the old bare-array format
export function loadDenylist() {
  try {
    const j = JSON.parse(readFileSync(DENYLIST_FILE, 'utf8'));
    if (Array.isArray(j)) return { set: new Set(j.map((a) => a.toLowerCase())), ageH: Infinity };
    return { set: new Set(j.addresses), ageH: (Date.now() - Date.parse(j.fetchedAt)) / 36e5 };
  } catch (e) { return { set: new Set(), ageH: Infinity }; }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  refreshDenylist().then((d) => console.log(`denylist: ${d.count} EVM addresses from OFAC SDN · ${d.fetchedAt}`))
    .catch((e) => { console.error(e.message); process.exit(1); });
}

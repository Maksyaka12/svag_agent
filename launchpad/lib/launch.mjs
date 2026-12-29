// o1 Tax launch with our flat 0.2%. prepare() never sends.
import { randomUUID } from 'node:crypto';
import { O1_TAX_FACTORY, MAX_SERVER_TX_WEI } from './limits.mjs';
const API = 'https://api.launch.o1.exchange/v1';
export const OUR_CUT = 200000n;                 // 0.2% in o1 units (1% = 1000000)
export const SCALE = 100000000n;                // shares: 100% = 1e8
export const INTEGRATOR = '0x53C689F7c1cf61b1CC2BF7124b997c0F7D3c1d73'; // agent wallet
const ETH = '0x0000000000000000000000000000000000000000';

// o1 cut = clamp(tax * 10%, 0.5%, 1%) (live policy, config 45). Re-read from /config before real use.
export function o1Cut(tax, p = { share: 10000000n, min: 500000n, max: 1000000n }) {
  const c = (tax * p.share) / SCALE; return c < p.min ? p.min : c > p.max ? p.max : c;
}
// creator / holders / burn split the user picked is over what is left after o1 and us. Returns o1 share fields.
// 22.12: buy and sell tax may differ. o1 has ONE set of shares for both sides, so ours is 0.2% on average over a buy + a
// sell (equal sides → exactly 0.2% each, as before).
export function taxShares(taxPct, { holders = 0, burn = 0, sellTaxPct = taxPct, policy } = {}) {   // policy: the launchpad's own cut (23.12, Clanker)
  const tax = BigInt(Math.round(taxPct * 1e6)), sell = BigInt(Math.round((sellTaxPct ?? taxPct) * 1e6));
  for (const t of [tax, sell]) if (t < 1000000n || t > 10000000n) throw new Error('tax must be 1–10%');
  const rest = tax - o1Cut(tax, policy) + sell - o1Cut(sell, policy);
  if (rest <= 2n * OUR_CUT) throw new Error('tax too low for our 0.2%');
  const integrator = (2n * OUR_CUT * SCALE + rest - 1n) / rest;     // round up so we never get less than 0.2%
  const left = SCALE - integrator;
  const h = (left * BigInt(Math.round(holders * 100))) / 10000n, b = (left * BigInt(Math.round(burn * 100))) / 10000n;
  return { tax, sell, integrator, creator: left - h - b, holders: h, burn: b };
}
// o1 allows one prepare per minute per creator: on 429 wait Retry-After (or 65 s) and retry, up to 3 times.
async function o1(path, init = {}, tries = 3) {
  const r = await fetch(API + path, { ...init, headers: { 'x-api-key': process.env.O1_API_KEY, 'content-type': 'application/json', ...(init.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (r.status === 429 && tries > 1) { const w = Math.min(120, Number(r.headers.get('retry-after')) || 65); await new Promise((ok) => setTimeout(ok, w * 1000)); return o1(path, init, tries - 1); }
  if (!r.ok) throw new Error(`o1 ${r.status}: ${JSON.stringify(j).slice(0, 400)}`);
  return j.data ?? j;
}
// spec: { creator, name, symbol, image_base64, image_type, taxPct=1.5, holders=0, burn=0, feeRecipient=creator, quote=ETH, market='standard', devBuyWei=0n,
//   22.12: sellTaxPct, description, website, xLink, telegram, editable=false, extraMetadata=[{key,value}], minHolding=10000, antiSnipe=true }
export async function prepare(spec) {
  const s = taxShares(spec.taxPct ?? 1.5, spec);
  const body = { chain_id: 8453, creator: spec.creator, market: spec.market || 'standard', quote_address: spec.quote || ETH, launch_product: 'tax',
    token: { name: spec.name, symbol: spec.symbol, description: spec.description || '', website: spec.website || '', x: spec.xLink || '', telegram: spec.telegram || '',
      editable_metadata: spec.editable === true, extra_metadata: spec.extraMetadata || [], image_base64: spec.image_base64, image_type: spec.image_type },
    tax: { format: 'inclusive', buy_tax_rate: String(s.tax), sell_tax_rate: String(s.sell), creator_allocation_share: String(s.creator), burn_allocation_share: String(s.burn),
      dividend_allocation_share: String(s.holders), integrator_allocation_share: String(s.integrator), minimum_dividend_holding_raw: s.holders > 0n ? String(BigInt(Math.round(spec.minHolding || 10000)) * 10n ** 18n) : '0',
      creator_fee_recipient: spec.feeRecipient || spec.creator, integrator_fee_recipient: INTEGRATOR, anti_snipe_enabled: spec.antiSnipe !== false } };
  if (spec.devBuyWei && spec.devBuyWei > 0n) body.dev_buy = { funding_token: ETH, amount_in_raw: spec.devBuyWei.toString(), slippage_bps: 500 };
  const plan = await o1('/launches/prepare', { method: 'POST', body: JSON.stringify(body), headers: { 'Idempotency-Key': randomUUID() } });
  const txs = plan.steps.filter((x) => x.kind === 'transaction');
  if (plan.steps.length !== txs.length) throw new Error('plan needs a non-tx step');
  for (const t of txs) {
    if (t.transaction.to.toLowerCase() !== O1_TAX_FACTORY.toLowerCase()) throw new Error('unexpected target ' + t.transaction.to);
    if (BigInt(t.transaction.value || 0) > MAX_SERVER_TX_WEI) throw new Error('value over server cap');
  }
  const blocking = (plan.issues || []).filter((i) => i.severity === 'blocking');
  if (blocking.length) throw new Error('o1 blocking: ' + blocking.map((i) => i.code).join(','));
  const r = plan.review?.ordinary_tax_preview?.buy;
  return { plan, txs, predicted: plan.predicted_token_address, rates: r, shares: s };
}

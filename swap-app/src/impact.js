/** 23.12: an aggregator that has no price yet for a brand-new token reports "99.99% impact" on a fair quote. Above 50% the
 *  impact is counted again from the pool price the page shows (px = { tok, quote } in USD, sides as numbers of coins). */
export function realImpact(impact, px, buy, inN, outN) {
  if (!(impact > 0.5) || !px || !(px.tok > 0) || !(px.quote > 0) || !(inN > 0) || !(outN > 0)) return impact;
  return Math.max(0, 1 - (outN * (buy ? px.tok : px.quote)) / (inN * (buy ? px.quote : px.tok)));
}

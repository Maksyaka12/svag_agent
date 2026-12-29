// Clanker V5 launches in o1's own record shape (23.12.2026), so the engine, the cards, the token page and the swap card
// work the same for both launchpads. Source: Clanker's public index (no key); the launch block comes from the receipt.
export const CLANKER = 'https://www.clanker.world/api/tokens', ZERO = '0x' + '0'.repeat(40);
const TOKENS = { [ZERO]: ['ETH', 18], '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913': ['USDC', 6], '0x4200000000000000000000000000000000000006': ['WETH', 18] };
const s = (v) => (v == null ? undefined : String(v)), lc = (a) => String(a || '').toLowerCase();

/** index row + market row + facts read on Base → an o1-shaped record (throws when the row is not a V5 tax token) */
export function toRecord(row, mk, { block, quoteDec, quoteUsd }) {
  const x = row.extensions?.tax; if (!x || !/^0x[0-9a-f]{64}$/i.test(row.pool_address || '')) throw new Error('not a Clanker V5 token');
  const ca = lc(row.contract_address), qa = lc(row.pool_config?.pairedToken || ZERO), p = x.admittedPolicy || {}, pf = p.protocolFeeConfiguration || {}, as = p.antiSnipeConfiguration || {}, sp = x.split || {};
  const known = TOKENS[qa], qdec = known?.[1] ?? quoteDec ?? 18, sym = known?.[0] || row.pair_asset?.symbol || row.pair || '?';
  const quote = { address: qa, symbol: sym, decimals: qdec }, m = mk?.market || {};
  // 25.12: before the first trade there is no swap to read a price from → the launch's own start (market cap in the pair asset)
  const cap0 = +row.starting_market_cap || (quoteUsd ? (+m.marketCap || 0) / quoteUsd : 0), px0 = cap0 / ((Number(row.supply) || 1e27) / 1e18);
  const start = cap0 > 0 ? { price: { quote: px0, usd: px0 * (quoteUsd || 0) }, market_cap: { quote: cap0, usd: cap0 * (quoteUsd || 0) } } : { price: {}, market_cap: {} };
  return {
    chain_id: 8453, launchpad: 'clanker', market: 'tax',
    token: { address: ca, name: row.name, symbol: row.symbol, decimals: 18, image_url: row.img_url || null, description: row.description || '', total_supply_raw: s(row.supply) },
    launch: {
      creator_address: lc(x.originalCreator || row.admin), creator_fee_recipient: lc(x.creatorFeeRecipient || row.admin), pool_id: lc(row.pool_address), quote,
      features: { editable_metadata: !!x.metadataEditable }, created_at: row.deployed_at || row.created_at, onchain: { block_number: block },
      contracts: { factory_address: row.factory_address, hook_address: x.hook, fee_escrow_address: x.feeEscrow },
      tax: {
        configuration: { buy_tax_rate: s(x.fees?.buyTaxRate), sell_tax_rate: s(x.fees?.sellTaxRate), creator_allocation_share: s(sp.creatorAllocationShare || 0), burn_allocation_share: s(sp.burnAllocationShare || 0),
          dividend_allocation_share: s(sp.dividendAllocationShare || 0), integrator_allocation_share: s(sp.integratorAllocationShare || 0), minimum_dividend_holding_raw: s(x.minimumDividendHolding || 0) },
        protocol: { protocol_tax_share: s(pf.protocolTaxShare), minimum_protocol_fee_rate: s(pf.minimumProtocolFeeRate), maximum_protocol_fee_rate: s(pf.maximumProtocolFeeRate) },
        integrator_fee_recipient: lc(x.integratorFeeRecipient), dividend_address: x.dividendContract || ZERO, anti_snipe_enabled: !!x.antiSnipeEnabled,
      },
    },
    // v4 sorts the two currencies by address
    pool: { pool_id: lc(row.pool_address), token_is_currency0: BigInt(ca) < BigInt(qa), hook_address: x.hook,
      anti_snipe: { enabled: !!x.antiSnipeEnabled, window_seconds: +as.windowSeconds || 0, start_total_bps: (+as.startTotalFeeRate || 0) / 1e4 } },
    market_data: { ...start, liquidity: quoteUsd && m.liquidityUsd != null ? { quote: m.liquidityUsd / quoteUsd, usd: m.liquidityUsd } : null, quote_price: { usd: quoteUsd || 0 }, activity: {}, unique_traders_24h: m.buyers24h != null ? Math.max(m.buyers24h, m.sellers24h || 0) : null, fee_revenue: [] },
  };
}

/** Clanker has no fee totals in its API: the launch's own formula over the traded volume (same split as o1). Anti-snipe extra goes to Clanker, not counted. */
export function feesOf(d, volRaw) {
  const c = d.launch.tax.configuration, p = d.launch.tax.protocol, rate = (+c.buy_tax_rate + +c.sell_tax_rate) / 2;
  const proto = Math.min(+p.maximum_protocol_fee_rate, Math.max(+p.minimum_protocol_fee_rate, rate * +p.protocol_tax_share / 1e8)), v = BigInt(volRaw);
const part = (r, share) => String(v * BigInt(Math.round(r * 2)) * BigInt(share) / 2n / 10n ** 16n);
  return { currency_address: d.launch.quote.address, creator_raw: part(rate - proto, c.creator_allocation_share), protocol_raw: part(proto, 1e8) };
}

export function makeClanker({ getJson, rpc, quoteUsd }) {
  const facts = {}, lists = {};
  const word = async (to, sel) => parseInt(await rpc('eth_call', [{ to, data: sel }, 'latest']), 16);
  async function record(ca, tx) {
    ca = lc(ca); const row = ((await getJson(`${CLANKER}?limit=5&q=${ca}`)).data || []).find((r) => lc(r.contract_address) === ca && r.chain_id === 8453);
    if (!row) throw new Error('not in the Clanker index yet');
    const qa = lc(row.pool_config?.pairedToken || ZERO), f = (facts[ca] ??= {});
    f.block ??= parseInt((await rpc('eth_getTransactionReceipt', [tx || row.tx_hash])).blockNumber, 16);
    if (!TOKENS[qa]) f.dec ??= await word(qa, '0x313ce567');   // decimals()
    const [mk, usd] = await Promise.all([getJson(`${CLANKER}/${ca}/market?chainId=8453`).catch(() => null), quoteUsd(qa).catch(() => 0)]);
    return toRecord(row, mk, { block: f.block, quoteDec: f.dec, quoteUsd: usd });
  }
  /** the last trades / the holders in the shape the token page reads */
  async function list(kind, ca, d) {
    ca = lc(ca); const k = kind + ca, c = lists[k]; if (c && Date.now() - c.at < (kind === 'trades' ? 12_000 : 60_000)) return c.j;
    const u = `${CLANKER}/${ca}/${kind}?chainId=8453`; let j;
    if (kind === 'trades') { const px = d.market_data.quote_price.usd, qdec = d.launch.quote.decimals;
      j = { data: ((await getJson(u)).trades || []).map((t) => ({ timestamp: new Date(t.timestamp * 1000).toISOString(), side: t.side, actor: t.maker, onchain: { transaction_hash: t.txHash },
        amounts: { token_raw: rawOf(t.amount, 18), quote_raw: rawOf(px ? t.valueUsd / px : 0, qdec) }, fees: {} })) }; }
    else { const h = await getJson(u), usd = d.market_data.price.usd || 0; j = { summary: { total_holders: h.count, top_10_percent: h.top10Percent }, data: (h.holders || []).map((x) => ({ address: x.address, balance: x.amount, supply_percent: x.percent, value_usd: x.amount * usd })) }; }
    if (Object.keys(lists).length > 500) for (const x in lists) delete lists[x];
    lists[k] = { at: Date.now(), j }; return j;
  }
  return { record, list };
}
const rawOf = (n, dec) => String(BigInt(Math.round((+n || 0) * 1e9)) * 10n ** BigInt(dec) / 1000000000n);

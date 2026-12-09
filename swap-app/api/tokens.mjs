// Pinned constants for the agent API (svagbot.com/api/v1 + /mcp). Same addresses as the swap zone (src/swap.js,
// src/routes.js) — never taken from an upstream API. Base mainnet, chain id 8453 (base-docs network-information).
import { Attribution } from 'ox/erc8021';

export const CHAIN_ID = 8453;
export const NATIVE = '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE';
export const SVAG = '0xb200000000000000000000c6BFaaf26aAd50f901';
export const TOKENS = {
  ETH: { sym: 'ETH', addr: NATIVE, dec: 18, native: true },
  USDC: { sym: 'USDC', addr: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', dec: 6 },
  ANTc: { sym: 'ANTc', addr: '0xb20000000000000000000016e38FD364d271Ba28', dec: 8 },
  SVAG: { sym: 'SVAG', addr: SVAG, dec: 18 },
};
export const OTHER = ['ETH', 'USDC', 'ANTc'];            // what $SVAG can be traded against here
export const POOL_ID = '0xfc93768ac628364eaec1494d560f4749b20576165c18bdde9c61f623abdef66b';   // SVAG/ANTc v4 pool (DexScreener listing)
export const PAYOUT_WALLET = '0x8462EB544F39c498a85863fDA7752435E7fEec23';   // pays ANTc to traders (ERC-8004 agent #1231937)
export const PAYOUT_START_BLOCK = 62590000n;              // first payout transfer is block 62590656 (26.11.2026 15:55 UTC; Base ~5 blocks/s)
// ERC-8021 site Builder Code: API swaps carry the SAME code as svagbot.com, so the worker treats them as site trades
export const SITE_BUILDER_CODE = 'bc_ofkgcsgc';
export const SITE_SUFFIX = Attribution.toDataSuffix({ codes: [SITE_BUILDER_CODE] });
export const ELIGIBILITY = 'tokenized stocks are only available in eligible jurisdictions outside of the U.S.';

export const tokenInfo = (t) => ({ symbol: t.sym, address: t.addr, decimals: t.dec, ...(t.native ? { native: true } : {}) });

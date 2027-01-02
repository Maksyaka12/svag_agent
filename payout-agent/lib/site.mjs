// Site-trade detection for the site bonus (pure, no I/O — unit-tested).
// A trade counts as a SITE trade only if, in the same tx as our pool's Swap log (the worker calls this per Swap log):
//   EOA path:   tx.to is a router pinned in the site swap (apps/swap-app/src/routes.js: KyberSwap / LI.FI Diamond; OpenOcean
//               kept for site trades made on the earlier route)
//               AND tx.input carries our ERC-8021 site code bc_ofkgcsgc (decoded codes, or the legacy exact suffix).
//   4337 path:  tx.to is an ERC-4337 EntryPoint (v0.6–v0.9, bundler tx) AND one UserOperation in handleOps has
//               sender == the trader, its callData calls a pinned router, and carries our site code — either at the end
//               of the userOp callData (wallet-level dataSuffix, base-docs builder-codes/for-app-developers) or INSIDE it
//               (the site appends the suffix to the inner call's data, which ABI-encoding pads, so it is not at the end).
// base-docs: "Match on the decoded codes rather than the raw bytes, because a wallet can add its own code next to yours."
// Spoofing is possible (anyone can append our code) but unprofitable: the trader pays 1% of the ANTc leg to the hook,
// the bonus is at most 0.375%.
import { decodeFunctionData } from 'viem';
import { entryPoint06Abi, entryPoint06Address, entryPoint07Abi, entryPoint07Address, entryPoint08Abi, entryPoint08Address,
  entryPoint09Abi, entryPoint09Address } from 'viem/account-abstraction';
import { Attribution } from 'ox/erc8021';

const lc = (a) => (a || '').toLowerCase();
export const SITE_CODE = 'bc_ofkgcsgc';
export const SITE_SUFFIX = lc(Attribution.toDataSuffix({ codes: [SITE_CODE] })).slice(2);
// must match apps/swap-app/src/routes.js (KYBER_ROUTER, OO_ROUTER = earlier site trades, LIFI_DIAMOND)
export const SITE_ROUTERS = ['0x6131B5fae19EA4f9D964eAc0408E4408b66337b5', '0x6352a56caadC4F1E25CD6c75970Fa768A3304e64',
  '0x1231DEB6f5749EF6cE6943a275A1D3E7486F4EaE'].map(lc);
export const ENTRYPOINTS = new Map([
  [lc(entryPoint06Address), entryPoint06Abi], [lc(entryPoint07Address), entryPoint07Abi],
  [lc(entryPoint08Address), entryPoint08Abi], [lc(entryPoint09Address), entryPoint09Abi],
]);

export function codesOf(data) {
  try { return Attribution.fromData(data)?.codes ?? []; } catch (e) { return []; }
}
const hasSiteCode = (hex) => codesOf(hex).includes(SITE_CODE) || lc(hex).endsWith(SITE_SUFFIX);
const callsRouter = (hex) => SITE_ROUTERS.some((r) => lc(hex).includes(r.slice(2)));

// → { site, why, codes }. `trader` (checksummed or lower) is required for the 4337 path.
export function siteCheck(tx, { trader = null } = {}) {
  const input = lc(tx.input || '0x'), to = lc(tx.to), codes = codesOf(input);
  if (SITE_ROUTERS.includes(to)) {
    const ok = hasSiteCode(input);
    return { site: ok, why: ok ? 'router+code' : 'router-no-code', codes };
  }
  const abi = ENTRYPOINTS.get(to);
  if (abi) {
    let ops = null;
    try {
      const d = decodeFunctionData({ abi, data: input });
      if (d.functionName === 'handleOps') ops = d.args[0];
      else if (d.functionName === 'handleAggregatedOps') ops = d.args[0].flatMap((g) => g.userOps);
    } catch (e) {}
    if (!ops) return { site: false, why: 'entrypoint-undecoded', codes };
    let best = 'entrypoint-no-code';
    for (const op of ops) {
      const cd = lc(op.callData);
      const code = hasSiteCode(cd) || cd.includes(SITE_SUFFIX);
      if (!code) continue;
      if (!callsRouter(cd)) { best = 'entrypoint-code-no-router'; continue; }
      if (!trader || lc(op.sender) !== lc(trader)) { best = 'entrypoint-code-other-sender'; continue; }
      return { site: true, why: 'entrypoint+router+code', codes: codesOf(cd).length ? codesOf(cd) : [SITE_CODE] };
    }
    return { site: false, why: best, codes };
  }
  return { site: false, why: hasSiteCode(input) ? 'code-other-to' : 'no-code', codes };
}

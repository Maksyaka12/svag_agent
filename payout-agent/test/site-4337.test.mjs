// Site detection across the Builder Code format change (01.12): smart-wallet site swaps used to carry bc_ofkgcsgc INSIDE
// the userOp callData (site appended it to the inner router call); now the site sends wallet_sendCalls with the
// `dataSuffix` capability, so the wallet puts it at the END of the userOp callData (base-docs builder-codes). Both must be
// site trades. New-format userOps are produced by the SITE's own send path (apps/swap-app/src/wallet.js sendRaw) against
// a spec-following mock wallet (apps/swap-app/test/spec-wallet.mjs). Offline. lib/site.mjs is unchanged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { siteCheck, SITE_SUFFIX } from '../lib/site.mjs';
import { sendRaw } from '../../swap-app/src/wallet.js';
import { KYBER_ROUTER, OO_ROUTER } from '../../swap-app/src/routes.js';
import { smartWallet, bundleTx } from '../../swap-app/test/spec-wallet.mjs';

const SMART_WALLET = '0x4c91D3BEd372C11795b9Ce9a9017dFE447Bf050a';
const OTHER = '0x2222222222222222222222222222222222222222';
const swapData = '0xe21fd0e9' + '00'.repeat(4 * 32 - 4) + 'ff'.repeat(4);   // router-call-shaped bytes; the router address is what siteCheck pins

test('OLD format, real tx 0x7a07… (smart wallet, suffix inside the inner call + wallet trailer at the end) = site', () => {
  const [f] = JSON.parse(readFileSync(new URL('./fixtures/site-4337.json', import.meta.url), 'utf8'));
  assert.equal(f.tx, '0x7a07f879922999ec0194db4f2e621e44912bdc130e7d7713185ef3bd4a65e383');
  assert.ok(!f.input.toLowerCase().endsWith(SITE_SUFFIX), 'suffix not at the end (why Base Dashboard missed it)');
  assert.deepEqual(siteCheck({ to: f.to, input: f.input }, { trader: SMART_WALLET }), { site: true, why: 'entrypoint+router+code', codes: ['bc_ofkgcsgc'] });
  assert.equal(siteCheck({ to: f.to, input: f.input }, { trader: OTHER }).site, false);
});

for (const [name, opts, router] of [['spec wallet, Kyber', {}, KYBER_ROUTER], ['spec wallet, OpenOcean', {}, OO_ROUTER],
  ['wallet adds its own code next to ours', { mode: 'walletCode' }, KYBER_ROUTER], ['Coinbase Wallet kind', { kind: 'coinbase_wallet' }, KYBER_ROUTER]]) {
  test(`NEW format (suffix at the end of the userOp callData), ${name} = site`, async () => {
    const sw = smartWallet(SMART_WALLET, opts);
    await sendRaw({ to: router, data: swapData, value: 1n }, sw.wallet);
    const op = sw.userOps[0];
    assert.ok(op.callData.toLowerCase().endsWith(SITE_SUFFIX));
    const r = siteCheck(bundleTx([op]), { trader: SMART_WALLET });
    assert.equal(r.site, true); assert.equal(r.why, 'entrypoint+router+code'); assert.ok(r.codes.includes('bc_ofkgcsgc'));
    // still strict: other sender, or a bundle with someone else's op only, is not a site trade for this trader
    assert.equal(siteCheck(bundleTx([op]), { trader: OTHER }).site, false);
  });
}

test('NEW format, wallet without the capability → fallback tx (suffix appended to the router call) = site, like today', async () => {
  const sw = smartWallet(SMART_WALLET, { mode: 'noCapability' });
  await sendRaw({ to: KYBER_ROUTER, data: swapData }, sw.wallet);
  // an EOA-style send from a smart wallet ends up wrapped by the wallet → simulate the wrap the old way
  assert.ok(sw.sentTx[0].data.toLowerCase().endsWith(SITE_SUFFIX));
  assert.equal(siteCheck({ to: KYBER_ROUTER, input: sw.sentTx[0].data }).site, true);
});

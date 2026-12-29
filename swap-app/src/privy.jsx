// Privy React island. Login: ONE "connect wallet" button, two ways in: a wallet OR X.
//  • wallet login → the user trades from their own wallet; the svag bot page offers "link your X" (linkTwitter).
//  • X login → Privy's embedded wallet (created on login, = the wallet the svag bot launcher keeps for that X id); the user
//    trades and launches from it.
// No email / phone / other socials. Mounted into a detached <div>; talks to vanilla JS through a tiny bridge.
// Transactions do NOT go through Privy's React hooks: wallet.js sends them via viem over the wallet's own EIP-1193
// provider and attaches the site Builder Code itself (EOA: appended to calldata; smart wallet: wallet_sendCalls
// `dataSuffix` capability). Privy's dataSuffix plugin is not used, so the suffix is never added twice.
import { createRoot } from 'react-dom/client';
import { useEffect } from 'react';
import { PrivyProvider, usePrivy, useWallets, useExportWallet, useLinkAccount, useSigners, getAccessToken } from '@privy-io/react-auth';
import { base } from 'viem/chains';

export const PRIVY_APP_ID = 'cmwxyia1j00sd0jlalw2pqbhj'; // public client-side app id

let snap = { ready: false, authenticated: false, wallets: [], x: null, embedded: null };
let api = null;
let linking = null;
let ensuring = null, preferred = null, lastUser = null; const signerTried = new Set();   // what the last link attempt was (x | wallet), for the error message
const subs = new Set();

// the user's X (twitter) account and Privy embedded wallet address, from the Privy user object
function fromUser(user) {
  const tw = user && user.twitter;
  const x = tw ? { id: tw.subject, username: tw.username, name: tw.name, avatar: tw.profilePictureUrl ? tw.profilePictureUrl.replace('_normal', '_200x200') : null } : null;
  // 21.12: a person may have two svagbot wallets (old site bug); show the one the launcher uses (from /me), else the first
  const embs = user ? (user.linkedAccounts || []).filter((a) => a.type === 'wallet' && a.walletClientType === 'privy' && a.chainType !== 'solana') : [];
  const emb = (preferred && embs.find((a) => a.address.toLowerCase() === preferred)) || embs[0];
  // 20.12: the person's own wallet linked to this account (it may not be connected in this browser right now)
  const ext = user && (user.linkedAccounts || []).find((a) => a.type === 'wallet' && a.walletClientType !== 'privy' && a.chainType !== 'solana');
  return { x, embedded: emb ? emb.address : null, ownLinked: ext ? ext.address : null };
}

function Bridge() {
  const { ready, authenticated, user, login, logout, connectWallet, refreshUser } = usePrivy();
  // 20.12: linking an X that already has its own svagbot account (signed in with X before) fails with
  // linked_to_another_user → tell the page, it offers "sign in with X instead"
  const { linkTwitter, linkWallet } = useLinkAccount({ onError: (err) => window.dispatchEvent(new CustomEvent('svag:link-error', { detail: String(err) + ' ' + (linking || '') })) });
  const { wallets, ready: walletsReady } = useWallets();
  const { addSigners } = useSigners();
  const { exportWallet } = useExportWallet();
  useEffect(() => {
    api = { login, logout, connectWallet, linkTwitter, linkWallet, exportWallet, addSigners, refreshUser };
    lastUser = authenticated ? user : null;
    snap = { ready, walletsReady, authenticated, wallets, ...fromUser(lastUser) };
    subs.forEach((f) => f(snap));
  }, [ready, walletsReady, authenticated, user, wallets, login, logout, connectWallet, linkTwitter, linkWallet, exportWallet, addSigners, refreshUser]);
  return null;
}

let mounted = null;
export function mountPrivy() {
  if (mounted) return mounted;
  mounted = new Promise((resolve) => {
    const host = document.createElement('div'); host.id = 'privy-root'; document.body.appendChild(host);
    createRoot(host).render(
      <PrivyProvider appId={PRIVY_APP_ID} config={{
        loginMethods: ['wallet', 'twitter'],
        appearance: {
          theme: 'dark', accentColor: '#0066FF', logo: location.origin + '/img/privy-logo.png',
          showWalletLoginFirst: true, walletChainType: 'ethereum-only',
          walletList: ['metamask', 'base_account', 'coinbase_wallet', 'detected_ethereum_wallets', 'wallet_connect'],
        },
        // 21.12: the browser never creates the svagbot wallet itself (such a wallet has no server signer, so the bot can't
        // launch from it: 401). Our launcher makes it (GET /me) with the signer; ensureEmbedded() asks it and refreshes.
        embeddedWallets: { ethereum: { createOnLogin: 'off' } },
        defaultChain: base, supportedChains: [base],
      }}>
        <Bridge />
      </PrivyProvider>,
    );
    const done = (s) => { if (s.ready) { subs.delete(done); resolve(bridge); } };
    subs.add(done);
  });
  return mounted;
}

export const bridge = {
  get state() { return snap; },
  subscribe(f) { subs.add(f); return () => subs.delete(f); },
  // logged in but no wallet attached (external one disconnected) → just connect one; otherwise the login modal
  open() { return snap.authenticated ? api.connectWallet() : api.login(); },
  async logout() { for (const w of snap.wallets) { if (w.walletClientType === 'privy') continue; try { w.disconnect(); } catch (e) {} } await api.logout(); },
  // svag bot page: link X to a wallet login (Privy redirects to X and back); then make the svag bot wallet if missing
  linkX() { linking = 'x'; return api.linkTwitter(); },
  // 20.12: X login → add the person's own wallet to the same account (then they can switch between the two on the site)
  linkWallet() { linking = 'wallet'; return api.linkWallet(); },
  // 20.12: X already belongs to another svagbot account → sign out of the wallet login and sign in with that X
  async loginX() { await this.logout(); return api.login({ loginMethods: ['twitter'] }); },
  // 21.12: the svagbot wallet comes from our launcher (GET /me makes it with our server signer). A wallet made earlier by the
  // browser has no signer → /me says needs_signer and we add ours once (Privy asks the person to confirm if it must).
  async ensureEmbedded() {
    if (ensuring) return ensuring;
    ensuring = (async () => {
      const tok = await getAccessToken(); if (!tok) return snap.embedded;
      const r = await fetch('/api/launcher/me', { headers: { authorization: 'Bearer ' + tok } }); if (!r.ok) return snap.embedded;
      const me = await r.json();
      if (me.wallet && preferred !== me.wallet.toLowerCase()) { preferred = me.wallet.toLowerCase(); snap = { ...snap, ...fromUser(lastUser) }; subs.forEach((f) => f(snap)); }
      if (me.needs_signer && me.signer && me.wallet && !signerTried.has(me.wallet.toLowerCase())) {
        signerTried.add(me.wallet.toLowerCase());
        try { await api.addSigners({ address: me.wallet, signers: [{ signerId: me.signer.signerId, policyIds: me.signer.policyIds }] }); window.dispatchEvent(new CustomEvent('svag:wallet-ready', { detail: me.wallet })); }
        catch (e) { window.dispatchEvent(new CustomEvent('svag:wallet-setup-failed', { detail: String(e && e.message || e) })); }
      }
      if (!snap.embedded && me.wallet) await api.refreshUser().catch(() => {});
      return snap.embedded || me.wallet || null;
    })().finally(() => { setTimeout(() => { ensuring = null; }, 20000); });
    return ensuring;
  },
  exportKey() { return api.exportWallet(snap.embedded ? { address: snap.embedded } : undefined); },
  // 20.12: Privy access token for the launcher's public port (/me, /me/claim); it checks the token with Privy server-side
  token() { return getAccessToken(); },
  // 20.12: top up the svagbot wallet from the person's own wallet → Privy's wallet picker (MetaMask, Coinbase, WalletConnect…)
  connectExternal() { return api.connectWallet(); },
};

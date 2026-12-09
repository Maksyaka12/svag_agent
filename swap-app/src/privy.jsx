// Privy React island: WALLET login only (owner rule: no email/social, no embedded wallets) + wallet list. Mounted into a detached <div>; talks to vanilla JS through a
// tiny bridge (subscribe / open / logout). Transactions do NOT go through Privy's React hooks: wallet.js sends them via
// viem over the wallet's own EIP-1193 provider and attaches the site Builder Code itself (EOA: appended to calldata; smart
// wallet: wallet_sendCalls `dataSuffix` capability). Privy's dataSuffix plugin is not used: it only applies to Privy's own
// embedded / Privy smart wallets (both off here), and it would risk adding the suffix twice.
import { createRoot } from 'react-dom/client';
import { useEffect } from 'react';
import { PrivyProvider, usePrivy, useWallets } from '@privy-io/react-auth';
import { base } from 'viem/chains';

export const PRIVY_APP_ID = 'cmwxyia1j00sd0jlalw2pqbhj'; // public client-side app id

let snap = { ready: false, authenticated: false, wallets: [] };
let api = null;
const subs = new Set();

function Bridge() {
  const { ready, authenticated, login, logout, connectWallet } = usePrivy();
  const { wallets, ready: walletsReady } = useWallets();
  useEffect(() => {
    api = { login, logout, connectWallet };
    snap = { ready, walletsReady, authenticated, wallets };   // login works once Privy is ready; the wallet list fills in when walletsReady
    subs.forEach((f) => f(snap));
  }, [ready, walletsReady, authenticated, wallets, login, logout, connectWallet]);
  return null;
}

let mounted = null;
export function mountPrivy() {
  if (mounted) return mounted;
  mounted = new Promise((resolve) => {
    const host = document.createElement('div'); host.id = 'privy-root'; document.body.appendChild(host);
    createRoot(host).render(
      <PrivyProvider appId={PRIVY_APP_ID} config={{
        loginMethods: ['wallet'],
        appearance: {
          theme: 'dark', accentColor: '#0066FF', logo: location.origin + '/img/privy-logo.png',
          showWalletLoginFirst: true, walletChainType: 'ethereum-only',
          walletList: ['metamask', 'base_account', 'coinbase_wallet', 'detected_ethereum_wallets', 'wallet_connect'],
        },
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
  // logged in but the wallet was disconnected → just connect one; otherwise the login (wallet) modal
  open() { return snap.authenticated ? api.connectWallet() : api.login(); },
  async logout() { for (const w of snap.wallets) { try { w.disconnect(); } catch (e) {} } await api.logout(); },
};

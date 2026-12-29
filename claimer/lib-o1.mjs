// copy of launch/scripts/lib.mjs for the hosted claimer: env comes from host variables (no .env, no dotenv)
import { fileURLToPath } from 'node:url';
import { createPublicClient, createWalletClient, http, fallback, formatEther } from 'viem';
import { base } from 'viem/chains';
import { privateKeyToAccount } from 'viem/accounts';

export const API = 'https://api.launch.o1.exchange/v1';
export const CHAIN_ID = 8453;
export const RPC = process.env.BASE_RPC_URL || 'https://mainnet.base.org';
// slow retries (same signed tx, so a resend is safe) + Base's second official endpoint as fallback.
const T = (u) => http(u, { retryCount: 6, retryDelay: 2000, timeout: 20_000 });
export const transport = () => fallback([T(RPC), T('https://mainnet-preconf.base.org')]);
export const pub = createPublicClient({ chain: base, transport: transport() });

export function account() {
  let pk = (process.env.WALLET_PRIVATE_KEY || '').trim();
  if (!pk) throw new Error('No WALLET_PRIVATE_KEY in .env. Run: npm run wallet');
  if (!pk.startsWith('0x')) pk = '0x' + pk;
  return privateKeyToAccount(pk);
}
export function wallet() {
  return createWalletClient({ account: account(), chain: base, transport: transport() });
}
export async function api(path, { method = 'GET', body, headers = {} } = {}) {
  const key = process.env.O1_API_KEY;
  if (!key) throw new Error('No O1_API_KEY in .env (create one at https://launch.o1.exchange/developers)');
  const res = await fetch(API + path, {
    method,
    headers: { 'x-api-key': key, 'content-type': 'application/json', accept: 'application/json', ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = { raw: text }; }
  if (!res.ok) {
    const err = new Error(`o1 API ${method} ${path} -> HTTP ${res.status}: ${JSON.stringify(json.error || json).slice(0, 800)}`);
    err.status = res.status; err.body = json; throw err;
  }
  return json;
}
export const eth = (wei) => `${formatEther(BigInt(wei))} ETH`;

// Read-only Base RPC for the API (allowance, eth_call simulation, payout logs). No keys, never signs.
// base-docs: the public endpoints are rate limited and "not suitable for production apps" → BASE_RPC (a provider URL,
// Vercel env) goes first; the public endpoints are only the fallback.
import { createPublicClient, http, fallback } from 'viem';
import { base } from 'viem/chains';

let client = null;
export function rpc() {
  if (client) return client;
  const urls = [process.env.BASE_RPC, 'https://base-rpc.publicnode.com', 'https://mainnet.base.org'].filter(Boolean);
  client = createPublicClient({ chain: base, transport: fallback(urls.map((u) => http(u, { timeout: 8000, retryCount: 1 }))) });
  return client;
}
// max eth_getLogs block range we use per request (publicnode caps ranges at 50,000)
export const LOG_CHUNK = 40000n;

// Creates the agent wallet once and stores the private key ONLY in .env (never printed).
import fs from 'node:fs';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
const ENV = new URL("../../.env", import.meta.url);
let env = fs.existsSync(ENV) ? fs.readFileSync(ENV, 'utf8') : '';
const m = env.match(/^WALLET_PRIVATE_KEY=(0x[0-9a-fA-F]{64})$/m);
if (m) {
  console.log('Wallet already exists. Address:', privateKeyToAccount(m[1]).address);
} else {
  const pk = generatePrivateKey();
  env = env.replace(/^WALLET_PRIVATE_KEY=.*\n?/m, '');
  env += (env && !env.endsWith('\n') ? '\n' : '') + `WALLET_PRIVATE_KEY=${pk}\n`;
  if (!/^O1_API_KEY=/m.test(env)) env += 'O1_API_KEY=\n';
  fs.writeFileSync(ENV, env, { mode: 0o600 });
  fs.chmodSync(ENV, 0o600);
  console.log('New agent wallet created. Address (send ETH on Base here):', privateKeyToAccount(pk).address);
  console.log('Private key saved to .env only. Back it up somewhere safe; never paste it anywhere.');
}

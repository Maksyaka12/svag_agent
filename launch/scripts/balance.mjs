import { account, pub, eth } from './lib.mjs';
const a = account().address;
console.log('Address:', a);
console.log('Balance on Base:', eth(await pub.getBalance({ address: a })));

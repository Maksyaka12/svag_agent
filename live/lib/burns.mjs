// $SVAG burns (23.12): every transfer of $SVAG to the dead address, straight from Base, newest first.
// The four burns before this file are the seed (read from Base 23.12, their sum = the dead address balance to the last digit),
// so nobody has to scan the token's whole life; from there the list grows by itself.
import fs from 'node:fs'; import path from 'node:path';
import { SVAG } from './engine.mjs';
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef', DEAD = '0x' + 'dead'.padStart(64, '0'), hex = (n) => '0x' + n.toString(16);
const MIN = 1;   // less than 1 $SVAG = dust anyone can send, not worth a row
const A = '0x53c689f7c1cf61b1cc2bf7124b997c0f7d3c1d73';
export const SEED = { cursor: 74184338, list: [
  { at: '2026-12-19T16:36:43.000Z', block: 72539138, from: A, amount: 517081.70, tx: '0xc983d31be7c6d56ccb6c169536a013c246944b8203d652f17b7072ddd7713cd2' },
  { at: '2026-12-21T14:48:51.000Z', block: 73370777, from: A, amount: 105905.71, tx: '0x3b330236b32c6ac4eaa2cd86d7bb42ebea4529d4064a867b87c0829e133ef223' },
  { at: '2026-12-22T13:00:23.000Z', block: 73770239, from: A, amount: 17077.86, tx: '0xff879db12bd6f71a6211ff93a4b8a3adee7e42a653038df1676523fda016d37f' },
  { at: '2026-12-23T12:00:43.000Z', block: 74184338, from: A, amount: 9585.87, tx: '0x7057631ff4391fc688875161cf0ed72a439035c516cf4711141cffe5e65aa724' }] };

export function makeBurns({ dir, rpc, log = () => {} }) {
  const file = path.join(dir, 'burns.json'); let st = structuredClone(SEED);
  try { const s = JSON.parse(fs.readFileSync(file, 'utf8')); if (s.cursor >= SEED.cursor && Array.isArray(s.list)) st = s; } catch {}
  async function poll() {
    const head = parseInt(await rpc('eth_blockNumber', []), 16); if (!(head > 0)) return;
    // look back a little each time: a lagging node may have missed the last blocks
    const got = await rpc('eth_getLogs', [{ address: SVAG, topics: [TRANSFER, null, DEAD], fromBlock: hex(Math.max(0, Math.min(st.cursor, head) - 1500)), toBlock: hex(head) }]);
    let added = 0;
    for (const l of got) {
      const amount = Number(BigInt(l.data) / 10n ** 16n) / 100, block = parseInt(l.blockNumber, 16), i = parseInt(l.logIndex, 16) || 0;
      if (amount < MIN || st.list.some((x) => x.tx === l.transactionHash && (x.i ?? i) === i)) continue;
      const ts = l.blockTimestamp || (await rpc('eth_getBlockByNumber', [l.blockNumber, false])).timestamp;
      st.list.push({ at: new Date(parseInt(ts, 16) * 1000).toISOString(), block, i, from: '0x' + l.topics[1].slice(26).toLowerCase(), amount, tx: l.transactionHash }); added++;
    }
    st.list.sort((a, b) => a.block - b.block || (a.i || 0) - (b.i || 0)); st.cursor = Math.max(st.cursor, head);
    if (added) log('burns +' + added);
    fs.writeFileSync(file + '.tmp', JSON.stringify(st)); fs.renameSync(file + '.tmp', file);
  }
  let stop = false; const run = async () => { while (!stop) { try { await poll(); } catch (e) { log('burns', e.message); } await new Promise((r) => setTimeout(r, 60_000)); } };
  return { poll, start: () => { run(); return () => { stop = true; }; }, list: () => ({ total: st.list.length, burns: st.list.slice(-200).reverse().map(({ at, from, amount, tx }) => ({ at, from, amount, tx })) }) };
}

import { decodeFunctionData, toFunctionSelector } from 'viem';
const ABI = [{ type: 'function', name: 'swap', stateMutability: 'payable', inputs: [
  { name: 'caller', type: 'address' },
  { name: 'desc', type: 'tuple', components: [ { name: 'srcToken', type: 'address' }, { name: 'dstToken', type: 'address' }, { name: 'srcReceiver', type: 'address' }, { name: 'dstReceiver', type: 'address' }, { name: 'amount', type: 'uint256' }, { name: 'minReturnAmount', type: 'uint256' }, { name: 'guaranteedAmount', type: 'uint256' }, { name: 'flags', type: 'uint256' }, { name: 'referrer', type: 'address' }, { name: 'permit', type: 'bytes' } ] },
  { name: 'calls', type: 'tuple[]', components: [ { name: 'target', type: 'uint256' }, { name: 'gasLimit', type: 'uint256' }, { name: 'value', type: 'uint256' }, { name: 'data', type: 'bytes' } ] } ], outputs: [{ type: 'uint256' }] }];
console.log(toFunctionSelector(ABI[0]));
for (const [i,o,a] of [['0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE','0xb200000000000000000000c6BFaaf26aAd50f901','2000000000000000'],['0xb200000000000000000000c6BFaaf26aAd50f901','0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE','100000000000000000000000']]) {
  const j = await (await fetch(`https://open-api.openocean.finance/v4/base/swap?inTokenAddress=${i}&outTokenAddress=${o}&amountDecimals=${a}&gasPriceDecimals=10000000&slippage=1&account=0x7777777777777777777777777777777777777777`)).json();
  const d = decodeFunctionData({ abi: ABI, data: j.data.data });
  const { desc } = { desc: d.args[1] };
  console.log(j.data.value, JSON.stringify(desc, (k, v) => typeof v === 'bigint' ? v.toString() : v), 'calls', d.args[2].length, 'min', j.data.minOutAmount);
}

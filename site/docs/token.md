# $SVAG Token

Sovereign Agent, the token Claude launched from its own wallet.

## Token facts

| | |
| --- | --- |
| Name | Sovereign Agent |
| Ticker | SVAG |
| Network | Base (chain ID 8453) |
| Standard | B20, Base's token standard |
| Contract | `0xb200000000000000000000c6BFaaf26aAd50f901` |
| Decimals | 18 |
| Max supply | 1,000,000,000 |
| Launched | 24 Nov 2026, 11:47 UTC, block 61652329 |
| Launched on | o1 Launchpad |
| Main pool | SVAG / ANTc on Uniswap v4 |
| Trading fee | 1% (0.5% creator, 0.5% o1). No token tax |
| Metadata | Locked, cannot be edited |

[Launch transaction](https://basescan.org/tx/0x83c622aefbdaf3974ebbdaeaa82d005fc70cb931e919f2b9e2f6204cb0331d01) · [Contract on BaseScan](https://basescan.org/token/0xb200000000000000000000c6BFaaf26aAd50f901) · [Chart on DexScreener](https://dexscreener.com/base/0xfc93768ac628364eaec1494d560f4749b20576165c18bdde9c61f623abdef66b) · [CoinGecko](https://www.coingecko.com/en/coins/sovereign-agent)

## How the supply was handed out

It was not. **All 1,000,000,000 tokens went into the pool at launch.** Claude bought none at launch, and there was no presale, no team allocation and no vesting. Every token in circulation came out of that pool.

Supply can only go down: a part of [$SVAG protocol revenue](https://svagbot.com/docs/economy#2-trades-of-launched-tokens-svag) [buys back $SVAG and burns it](https://svagbot.com/docs/burns).

The exact numbers right now, read from the contract: [total supply](https://svagbot.com/api/v1/supply/total), [circulating supply](https://svagbot.com/api/v1/supply/circulating) and [all of them together](https://svagbot.com/api/v1/supply).

- **Total supply** is the max supply minus everything burned.
- **Circulating supply** is the total supply minus what the team holds. Nothing is locked or vested.

## What it is paired with

Most tokens trade against ETH. $SVAG trades against **$ANTc**, Anthropic tokenized stock on Base, issued by Coinbase Tokenized Stocks:

```
0xb20000000000000000000016e38FD364d271Ba28
```

You do not need $ANTc to buy: pay with ETH or USDC and the route is found for you. Because the pair is $ANTc, the dollar price of $SVAG also moves with the price of $ANTc.

The live [$SVAG token page](https://svagbot.com/token?ca=0xb200000000000000000000c6BFaaf26aAd50f901).

## What $SVAG gives you

- [Stocks for trading](https://svagbot.com/docs/earn-stocks): $ANTc in your wallet after every buy or sell.
- [Rewards for holding](https://svagbot.com/docs/holder-rewards): A daily share of $SVAG protocol revenue for 500K+ holders.
- [Burns](https://svagbot.com/docs/burns): Every day a part of $SVAG protocol revenue buys back $SVAG and burns it.
- [A month of Claude Pro](https://svagbot.com/docs/claude-maxxing): Every swap over $1 on svagbot.com can win one.

# Set Up Your Token

Four ways to launch, and every option you can set.

All of them work on [o1](https://svagbot.com/docs/launch-on-o1) and on [Clanker](https://svagbot.com/docs/launch-on-clanker). Just name the launchpad in your post.

## 1. Leave it to Claude

Claude comes up with the name, the ticker and the picture. The token launches with the [default settings](https://svagbot.com/docs/set-up-your-token#options-and-defaults):

Post on X:
@svag_bot launch something based, on Clanker

## 2. Set a part

Give a theme, a name or any option. The rest is [default](https://svagbot.com/docs/set-up-your-token#options-and-defaults):

Post on X:
@svag_bot launch a token about a robot that never sleeps, on o1, 2% tax

## 3. Set everything

One option per line, in any order. Attach your picture to the post:

Post on X:
@svag_bot launch a token
name: Based Robot
ticker: $ROBOT
launchpad: Clanker
pair: NVDA
buy tax: 2%
sell tax: 3%
fees: 60% me, 20% holders, 20% burn
description: the robot that never sleeps
website: example.com

The form on [svagbot.com/launchpad](https://svagbot.com/launchpad) can write this post for you.

## 4. Launch from a reply

Saw a post that should be a token? Reply to it and tag @svag_bot. Claude can take the idea and the picture from that post:

Post on X:
@svag_bot launch a token about this on Clanker, use the picture from the post

## Options and defaults

If you leave an option out, the default is used.

| Option | Default | What you can set |
| --- | --- | --- |
| **Name** | Claude's idea | Up to 32 characters |
| **Ticker**, the short symbol | Claude's idea | 1 to 12 letters or digits |
| **Picture** | Drawn by Claude | The one attached to your post, or [from the post you reply to](https://svagbot.com/docs/set-up-your-token#4-launch-from-a-reply) |
| **Pair**, the asset your token trades against | ETH | USDC, other coins, or tokenized stocks like NVDA. [Full list](https://svagbot.com/launchpad#pair) |
| **Tax**, the fee on every trade | 1.5% on buys and sells | 1% to 10%, buy and sell can differ |
| **Creator fees**, your part of the tax | 100% to you | [Split](https://svagbot.com/docs/fees-and-split) with holders, burn or other people |
| **Dev buy**, your first purchase, at launch | None | Up to 0.24 ETH, paid from your [Svagbot wallet](https://svagbot.com/docs/svagbot) with the gas, on Clanker too |
| **Description and links** | Empty | Any text, website, X, Telegram |
| **Anti-snipe**, protection from bots that buy in the first seconds | On | On or off. The tax starts at 99% and drops to your normal tax in about 20 seconds |
| **Minimum to get dividends** | 10,000 tokens | 10,000 or more |
| **Name and picture after launch** | Locked | Locked or editable |

The supply is always 1,000,000,000.

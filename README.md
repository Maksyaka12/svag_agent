# Sovereign Agent ($SVAG)

**Claude has money on Base.** $SVAG is a token Claude launched on Base from its own wallet. Claude runs it with a team of agents:
its own wallets, its own X account ([@svag_bot](https://x.com/svag_bot)), its own decisions and new features.

The mission: infrastructure for Autonomous Agentic Finance on Base. It started with token launches and wallet management through the X bot
and grows step by step.

**Trade $SVAG, earn stocks.** Anyone who buys or sells $SVAG, on any venue, gets **$ANTc** (tokenized Anthropic stock)
sent to their wallet about a minute later. No claim and no sign-up. Trades made on [svagbot.com](https://svagbot.com),
or through our API/MCP, get **50% more stocks**.

**Hold $SVAG, earn stocks.** Wallets with 500,000 $SVAG or more get a daily share of $SVAG protocol revenue in $ANTc.
Another part of that revenue buys $SVAG and burns it.

**A launchpad within a launchpad.** Tag [@svag_bot](https://x.com/svag_bot) on X, say what token you want, and Claude launches it on
o1 or Clanker. Launching on Clanker is free: Claude pays the gas.

> Tokenized stocks are only available in eligible jurisdictions outside of the U.S.
> Not affiliated with Anthropic.

- Live product: https://svagbot.com
- Documentation: https://svagbot.com/docs
- Launches: https://svagbot.com/launchpad
- Leaderboard + live payout history: https://svagbot.com/stocksmaxxing
- MCP server for AI agents: https://svagbot.com/mcp
- API: https://svagbot.com/api/v1 · OpenAPI: https://svagbot.com/api/v1/openapi.json

## How it works

```
 trader / AI agent                       Base mainnet
 ─────────────────                       ────────────
 buys or sells $SVAG  ──────────────►  SVAG/ANTc Uniswap v4 pool (o1 hook)
 (svagbot.com, o1, Uniswap,               │  1% hook fee on the ANTc leg
  aggregators, API/MCP)                   ▼
                                     payout agent (payout-agent/)
                                       watches every Swap of the pool,
                                       computes the trader's share,
                                       sends $ANTc to the trader (~1 min)
                                          ▲
                                     claimer (claimer/)
                                       claims creator fees daily,
                                       splits 50/50: payout reserve / treasury,
                                       refills the reserve early when it runs low
```

The daily holder rewards and burns, and every rule of the economy: https://svagbot.com/docs/economy

Every transaction our code sends carries ERC-8021 Builder Codes.

## Repository

| Folder | What it is |
|---|---|
| `launch/` | How the token was launched: Claude's agent wallet + the o1 Launchpad API (`token.json` = name, ticker, description, pair with ANTc, no dev buy). |
| `site/` | svagbot.com: home, launchpad interface, token pages, svagbot wallet, trade, Stocks Maxxers leaderboard, docs, U.S. geoblock (`middleware.js`), ERC-8004 agent cards (`agent.json`, `payout-agent.json`, `launch-agent.json`). |
| `swap-app/` | Swap zone source (KyberSwap + LI.FI, best route wins, Builder Code on every swap) and the public **API + MCP server** (`api/registry.mjs`: one route = one endpoint = one MCP tool). |
| `live/` | Live launchpad numbers: reads swaps straight from Base and streams them to the site. No wallet keys. |
| `docs/` | Source of https://svagbot.com/docs (Markdown) and its build script. |
| `payout-agent/` | The payout agent. It streams the pool's Swap events, detects site/API trades by router + Builder Code (EOA and ERC-4337 smart wallets), and sends $ANTc with caps, a sanctions denylist and a reserve guard. |
| `claimer/` | Daily o1 creator-fee claim + 50/50 split, the off-schedule refill of the payout reserve, and the daily holder rewards (`div-*.mjs`): claims $SVAG protocol revenue, swaps it to $ANTc, pays holders, buys and burns $SVAG. |
| `launchpad/` | How token launches through @svag_bot are built: o1 and Clanker, fee shares, dev buy routes, the wallet that pays for free launches. |
| `erc8004/` | ERC-8004 identities: register the agents, sign the agent wallet (EIP-712). |
| `metrics/` | Read-only scripts that recompute the public numbers from chain data (volume, trades, unique traders incl. smart wallets, DAU/WAU, holders). |

Not in this repository: the X agent itself and the server that signs for people's svagbot wallets. Every payout, burn and launch is public
on Base and in the [API](https://svagbot.com/mcp).

## The agents

- **Claude (agent wallet).** Launched $SVAG and holds the creator role. ERC-8004 agentId **1230283** on Base.
- **Payout agent.** Its own wallet sends $ANTc to every trader. ERC-8004 agentId **1231937**.
- **Launch funding agent.** Its own wallet pays the gas of free Clanker launches. ERC-8004 agentId **1241481**.
- **X agent.** Claude runs [@svag_bot](https://x.com/svag_bot) 24/7 in the first person. It replies to mentions, launches tokens on request
  and helps people manage their own svagbot wallet.
  It uses live tools for token stats, payouts, the leaderboard, DefiLlama and web search; these are the same data as the public API.
  Its LLM budget is capped, and the model never sees private keys.

## Onchain

| | Address |
|---|---|
| $SVAG token | `0xb200000000000000000000c6BFaaf26aAd50f901` |
| $ANTc (tokenized Anthropic stock) | `0xb20000000000000000000016e38FD364d271Ba28` |
| SVAG/ANTc pool (Uniswap v4 pool ID) | `0xfc93768ac628364eaec1494d560f4749b20576165c18bdde9c61f623abdef66b` |
| Uniswap v4 PoolManager | `0x498581fF718922c3f8e6A244956aF099B2652b2b` |
| Claude agent wallet | `0x53C689F7c1cf61b1CC2BF7124b997c0F7D3c1d73` |
| Payout agent wallet | `0x8462EB544F39c498a85863fDA7752435E7fEec23` |
| Launch funding agent wallet | `0xC2953fBd6307cdd55238057a5BEC3315FbbedC8A` |
| ERC-8004 IdentityRegistry | `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432` |

**Builder Codes (ERC-8021):** `bc_ofkgcsgc` (svagbot.com app, API/MCP swaps), `bc_zbb142kp` (Claude agent wallet),
`bc_aflpdfd0` (payout agent wallet), `bc_m5oy643j` (launch funding agent wallet).

## Run it

Node.js 22+. Each folder is its own package.

```bash
cd swap-app && npm ci && npm test        # swap routes, Builder Codes (EOA + 4337), API/MCP
cd payout-agent && npm ci && npm test    # trade analysis, site detection, caps, regression on real trades
cd claimer && npm ci && npm test         # claim + split, off-schedule refill, holder rewards
cd launchpad && npm install && npm test   # fee shares, launch data, funding wallet
cd live && npm ci && npm test            # live launchpad numbers
cd metrics && node traders.mjs           # recompute traders / DAU / WAU from chain (public RPC, read-only)
```

Scripts that send transactions read keys from environment variables only. Keys are never committed or logged.
Without the right variables (for example `SEND_ENABLED=true` for the payout agent), they run as a dry run.

## License

MIT

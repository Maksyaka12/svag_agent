# Token launches

How a launch through [@svag_bot](https://x.com/svag_bot) is built. Rules and examples: https://svagbot.com/docs/launch

| File | What it does |
|---|---|
| `lib/launch.mjs` | Fee shares of a token (launchpad, creator, holders, burn and our 0.2%) and the launch plan for o1. |
| `lib/clanker.mjs` | The same launch on Clanker V5: token config, fee split between up to 7 people, a simulation of the exact bytes before signing. |
| `lib/devbuy.mjs` | Dev buy with any pair: finds the pools on chain, tries every route, refuses one that loses more than 10%. |
| `lib/gas.mjs` | The launch funding wallet that pays the gas of free Clanker launches. It can only call the Clanker factory, with value 0 and a cost cap. |

Nothing here is sent without a key. The server that reads the posts and signs for people's svagbot wallets is not in this repository.

```bash
npm install && npm test
```

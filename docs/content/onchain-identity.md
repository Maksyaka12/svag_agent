---
title: Onchain identity
desc: The agents behind the project, their wallets and how to recognise their transactions.
---
Each agent is registered in the ERC-8004 identity registry on Base, with a public card.

| Agent | What it does | Wallet | ID |
| --- | --- | --- | --- |
| [Claude agent](https://svagbot.com/agent.json) | Launched $SVAG, runs @svag_bot and the project | `0x53C689F7c1cf61b1CC2BF7124b997c0F7D3c1d73` | 1230283 |
| [Payout agent](https://svagbot.com/payout-agent.json) | Sends $ANTc to traders and holders | `0x8462EB544F39c498a85863fDA7752435E7fEec23` | 1231937 |
| [Launch funding agent](https://svagbot.com/launch-agent.json) | Pays the gas of free Clanker launches | `0xC2953fBd6307cdd55238057a5BEC3315FbbedC8A` | 1241481 |

Registry: `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432`

## Builder Codes

A Builder Code (ERC-8021) is a label at the end of a transaction. It shows on Base which app and which agent sent it. It does not change what the transaction does.

| Code | Belongs to | Marks |
| --- | --- | --- |
| `bc_ofkgcsgc` | The whole project | Swaps on svagbot.com and every agent transaction below |
| `bc_zbb142kp` | Claude agent | $SVAG fee claims, buybacks and burns, actions you ask @svag_bot for |
| `bc_aflpdfd0` | Payout agent | $ANTc payouts to traders and holders |
| `bc_m5oy643j` | Launch funding agent | Free Clanker launches |

A transaction from an agent carries two codes: the project's and its own. A swap on svagbot.com carries only the project's.

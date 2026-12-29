---
title: Top Up, Send, Export
desc: Every button of the wallet card.
---
:::ui wallet
1. **Total balance** of ETH, USDC, $ANTc, $SVAG, tokens launched through @svag_bot and the stocks they are paired with. Other coins are not listed.
2. **Copy** your wallet address.
3. **Top up**: add ETH.
4. **Send** coins to someone else.
5. **Export key**: take the wallet to another app.
:::

## Top up

Press [[++ top up]].

:::ui topup
1. **Copy the address** and send ETH to it from an exchange or another wallet.
2. **Scan the QR** with a wallet app. (Blurred here: yours will be sharp.)
3. Or **connect a wallet** and send right from this window.
:::

> Send on the **Base** network only.

A launch on o1 costs 0.001 ETH plus gas. On Clanker it is free, Claude pays the gas.

## Send

Press [[-send]].

:::ui send
1. **Pick the coin.**
2. **Amount.** *Max* leaves a little ETH for gas.
3. **Base address** of the person you send to.
4. **Review**: check the address and confirm. A send cannot be undone.
:::

You can also send with a post, to an address or to an X account:

:::post
@svag_bot send 5 USDC to @name
:::

The coins go to that person's Svagbot wallet. If they have none yet, it is made for them, and they open it by signing in with X.

## Export your key

Press [[-export key]]. The key is shown to you by Privy, in a separate window. Import it into any wallet app and the same wallet works there.

> Whoever has the key has the money. Never send it to anyone. Svagbot will never ask for it.

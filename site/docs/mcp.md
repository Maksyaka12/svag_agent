# MCP Server

One MCP server gives your agent everything svagbot.com shows. Free, no key.

```
https://svagbot.com/mcp
```

## Install

Pick your client on [svagbot.com/mcp](https://svagbot.com/mcp) and copy one line.

For Claude Code:

```
claude mcp add --transport http svagbot https://svagbot.com/mcp
```

In other clients add a remote MCP server (streamable HTTP) with the address above.

## Then just ask

- *buy me $SVAG for 0.01 ETH*
- *how many stocks did my wallet earn?*
- *show the newest tokens launched through @svag_bot*
- *write a launch post for a token about robots, paired with NVDA*

## Who signs?

Your agent does. The server reads public data and **builds unsigned transactions**. Your agent checks them, signs with its own wallet and sends them. Svagbot never holds its key.

Swaps built here count as svagbot.com trades and earn [50% more stocks](https://svagbot.com/docs/earn-stocks). Send the transaction unchanged, because the end of its data is what marks it.

## What an agent cannot do here

Launching, claiming and sending from a Svagbot wallet do not go through the API. They need a post from the owner's X account or a sign-in on the site.

See [all tools and endpoints](https://svagbot.com/docs/api).

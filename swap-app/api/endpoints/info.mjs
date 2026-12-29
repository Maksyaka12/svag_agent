// How "trade $SVAG, earn stocks" works — public wording;
// the site/API extra is "50% more stocks"; the eligibility line is quoted exactly.
import { TOKENS, PAYOUT_WALLET, SITE_BUILDER_CODE, ELIGIBILITY, tokenInfo } from '../tokens.mjs';

export function earnInfo() {
  return {
    name: 'trade $SVAG, earn stocks',
    summary: 'Buy or sell $SVAG on any venue and get $ANTc (Anthropic tokenized stock) sent to your wallet automatically, about a minute after the trade. No claim needed.',
    howItWorks: [
      'Every $SVAG trade goes through the SVAG/ANTc pool on Base, wherever you trade (svagbot.com, o1, Uniswap, aggregators).',
      'A share of the trading fee is paid back to the trader in ANTc by the payout agent, about a minute after the trade.',
      'Trades made on svagbot.com — or through this API / MCP, which builds the same transaction — get 50% more stocks.',
      'Very small amounts accrue until they are worth sending.',
    ],
    moreStocks: { where: ['svagbot.com', 'svagbot API / MCP (swap tool)'], how: `the swap transaction carries the svagbot Builder Code ${SITE_BUILDER_CODE} (ERC-8021); send it unchanged` },
    notEligible: ['the project\'s own wallets', 'sanctioned (OFAC) addresses', 'plain contracts (smart wallets are fine)'],
    eligibility: ELIGIBILITY,
    stock: tokenInfo(TOKENS.ANTc),
    payoutWallet: PAYOUT_WALLET,
    check: '/api/v1/earned/{address}',
  };
}

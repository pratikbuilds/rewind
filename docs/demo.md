# Rewind demo

[Watch the 62-second walkthrough](rewind-demo.mp4)

**Your wallet remembers every trade. Rewind shows how it turned out and alerts you when the price comes back.**

This recording uses an Android emulator, Solana Mobile’s Fake Wallet and a local instance of the Rewind backend. The app verifies a wallet signature, switches to an example with sample transactions, then sets a real alert against live CoinGecko quotes.

| Time   | What to look for                                                                                                      |
| ------ | --------------------------------------------------------------------------------------------------------------------- |
| 0–9s   | Try the record and see an alert preview without requesting notification permission.                                   |
| 9–17s  | Approve a sign-in message in Fake Wallet and return to Rewind.                                                        |
| 17–28s | Open the sample record, turn to a day and compare the month with holding.                                             |
| 28–35s | Inspect the December 1 sample swap. The USDC is worth $42.84 more than keeping the original 3 SOL at snapshot prices. |
| 35–39s | Save a SOL alert at the historical closing price of $72.41.                                                           |
| 39–52s | Check the live price, liquidity, holder count and concentration controls.                                             |
| 52–62s | Replay the month in chronological order.                                                                              |

The alert is stored locally. Delivery depends on Android background scheduling. The video shows creation and persistence in the app, without simulating a price crossing.

# Rewind

**Would I have been better off holding?**

Rewind turns a Solana wallet into a record you can play. Spin it to revisit a trade, see how it compares with keeping the original token, then ask your phone to let you know if the price comes back.

[Android releases](https://github.com/pratikbuilds/rewind/releases) · [Watch the one-minute demo](https://github.com/pratikbuilds/rewind/raw/refs/heads/main/docs/rewind-demo.mp4) · [Run locally](#run-locally) · [Demo walkthrough](docs/demo.md) · [Data by CoinGecko API](https://www.coingecko.com/en/api)

|                       Replay a month                       |                       Compare a swap                       |                        Choose an alert                         |                      Watch a level                      |
| :--------------------------------------------------------: | :--------------------------------------------------------: | :------------------------------------------------------------: | :-----------------------------------------------------: |
| ![Record with trade outcomes](docs/screenshots/record.png) | ![A swap compared with holding](docs/screenshots/swap.png) | ![Interactive onboarding preview](docs/screenshots/alerts.png) | ![An alert at a past price](docs/screenshots/watch.png) |

## Try it in a minute

1. Tap **Connect and sign**. Approve the sign-in message in your Solana wallet. You can also watch a public Mainnet address without signing.
2. If your wallet is quiet, open the **Example wallet**. Its transactions are illustrative and its prices come from a dated CoinGecko snapshot.
3. Turn the record to select a day. Tap **Moments** to return to the month. Open a best or worst call to compare both sides of the swap.
4. Tap **Alert me** on a transaction or open **Alerts** beside your wallet. Choose a price, liquidity level, holder count or top-ten holder share. Permission is requested when you create an alert.
5. Add the Rewind Android widget to see your current holdings and recent calls on your home screen.

## How CoinGecko API is used

The Bun backend looks up assets by Solana mint. It reads wallet trades, transfers, balances and P&L, then joins those records with current prices, historical candles, volume, pools and token artwork. Daily sentiment adds context to past buys. Token info and top holders power the alert checks.

For each priced swap, Rewind compares the current value of what you received with what you would have if you kept the original tokens. The monthly comparison sums the net token movements at those prices. It excludes fees and skips swaps without enough pricing data. This estimates the difference from holding and does not measure realized profit. Individual best and worst calls exclude known pools with less than $1,000 in tracked liquidity.

[Data by CoinGecko API](https://www.coingecko.com/en/api). Helius optionally supplies native SOL transfers, staking and Seeker account details.

## How Solana Mobile is used

Built from the Solana Mobile Expo Kit template for the December 2026 Long Tail hackathon. Rewind uses Seeker Connect and Mobile Wallet Adapter. Each sign-in creates a fresh challenge. Rewind verifies the signed message, address and session locally. Reading wallet history requires no transaction. A notification can open Jupiter, where you review any swap separately.

On compatible accounts, Rewind shows the .skr name, Seeker Genesis Token and SKR staking information when available. The record uses touch gestures, replay audio and Android haptics.

## Data and privacy

- Rewind reads up to 90 days of Mainnet history. Busy wallets and unavailable data sources can leave gaps. Dates use UTC.
- Saved wallets and alert thresholds stay on the device. The API receives public addresses and token mints to fetch data. The widget can show your selected wallet and balance on your home screen.
- Alerts use live quotes even when exploring sample transactions. Rewind checks every minute while open. Android schedules background checks at intervals of at least 15 minutes and may delay them. A brief crossing between checks can be missed.

## Run locally

Use Bun, Node.js, JDK 17, the Android SDK and an emulator or Android phone with a compatible wallet. The [Solana Mobile Fake Wallet](https://github.com/solana-mobile/mobile-wallet-adapter/releases) works for emulator testing.

```sh
bun install --frozen-lockfile
cp backend/.env.example backend/.env
# Set COINGECKO_PRO_API_KEY in backend/.env. Helius is optional.
bun run backend
```

In a second terminal, with the device attached, run the following.

```sh
adb reverse tcp:8787 tcp:8787
bun run android
```

Use `bun run dev` for later development sessions. Run `bun run ci` to check TypeScript, lint, formatting and tests.

## Build a signed APK

Deploy the [backend](backend/README.md) with the secrets supplied at runtime. Set `EXPO_PUBLIC_REWIND_API_URL` to its HTTPS origin, then run `bun run release`. The script checks the service, builds ARM64 and x86-64, signs the APK and verifies the certificate. The APK and SHA-256 file are in `dist/`.

The first release creates a local signing key and password in the ignored `.signing/` folder unless you set `REWIND_SIGNING_DIR`. Back up both files securely for future updates. Never commit them, include them in a Docker image or put provider keys in public Expo variables.

The app is in [features/rewind](features/rewind). The [shared model](shared/rewind-model.ts) contains comparison and alert calculations. See [backend/.env.example](backend/.env.example) for server configuration.

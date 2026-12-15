<p align="center">
  <img src="docs/images/banner.png" alt="Rewind. Are you actually up? See what you made, what you lost and what you sold too early." width="100%">
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Android-101012?style=flat-square&logo=android&logoColor=74ECC7" alt="Android">
  <img src="https://img.shields.io/badge/Solana_Mainnet-101012?style=flat-square&logo=solana&logoColor=C9B6FF" alt="Solana Mainnet">
  <a href="https://www.coingecko.com/en/api"><img src="https://img.shields.io/badge/Data_by_CoinGecko_API-101012?style=flat-square&logo=coingecko&logoColor=74ECC7" alt="Data by CoinGecko API"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-Apache_2.0-101012?style=flat-square&labelColor=101012&color=C9B6FF" alt="Apache 2.0 license"></a>
</p>

Rewind is an Android app that goes through a Solana wallet's trades and tells you what each sale made or lost. Each month is a record you can spin, with a mark on every day the wallet did something. If you sold JUP at $0.239 and want to know when it's back there, set an alert from that trade.

You can connect your own wallet, watch anyone else's by address, or open the example wallet if you only want to look around.

## Screens

|                                                The month                                                |                                   One sale                                    |                                             Replay                                             |                                           Alerts                                            |
| :-----------------------------------------------------------------------------------------------------: | :---------------------------------------------------------------------------: | :--------------------------------------------------------------------------------------------: | :-----------------------------------------------------------------------------------------: |
| <img src="docs/images/record.png" alt="December with its profit, best exit and worst exit" width="175"> | <img src="docs/images/sale.png" alt="A JUP sale that made $3.26" width="175"> | <img src="docs/images/replay.png" alt="Playing the month back one move at a time" width="175"> | <img src="docs/images/alerts.png" alt="Setting an alert at an old trade price" width="175"> |
|                                 What you made, your best and worst exit                                 |               What went in, what came out, and the price since                |                               Every move in order, one at a time                               |                          Price, liquidity, holders or top 10 share                          |

The screenshots use the example wallet. Its trades are made up.

### On your home screen

<p align="center">
  <img src="docs/images/widgets.png" alt="Three Rewind widgets: the month's record, the closest alert and a calendar of sales" width="100%">
</p>

There are seven widgets. You can see three of them above. The one that got away picks a token you sold that kept climbing, and Whale's last move follows the wallets you watch. Trade memory brings back something you once bought, with its price since. Holdings shows your balance next to your best and worst exit. Add them from **Home screen widgets** at the bottom of Moments.

## Profit

Each sale is matched against the average price of the buys before it, using the prices the swaps actually traded at. Fees aren't included.

Rewind reads up to 90 days of history, so it can't know what you paid for a token you bought earlier or received as a transfer. Those sales are left out of the profit instead of being guessed. Very busy wallets can have gaps, and all dates are in UTC.

## Run it

There's no published APK yet, so you'll need to build it. You need [Bun](https://bun.sh), Node.js, JDK 17, the Android SDK, and a phone or emulator with a Solana wallet app ([Fake Wallet](https://github.com/solana-mobile/mobile-wallet-adapter/releases) works on an emulator). The backend also needs a CoinGecko Pro or Analyst key.

```sh
bun install --frozen-lockfile
cp backend/.env.example backend/.env   # add COINGECKO_PRO_API_KEY
bun run backend
```

Then, in a second terminal with the device attached:

```sh
adb reverse tcp:8787 tcp:8787
bun run android
```

After the first build, `bun run dev` is enough. `bun run ci` runs the type check, lint, formatting and tests.

<details>
<summary><b>Build a signed APK</b></summary>
<br>

Deploy the [backend](backend/README.md) first and give it the keys at runtime. Set `EXPO_PUBLIC_REWIND_API_URL` to its HTTPS address, then run `bun run release`. The script checks that the service is up, builds for ARM64 and x86-64, signs the APK and verifies the certificate. You'll find the APK and its SHA-256 file in `dist/`.

The first release makes a signing key and password in `.signing/`, which git ignores (set `REWIND_SIGNING_DIR` to keep them elsewhere). Back up both files, because Android won't install an update signed with a different key. Never commit them or copy them into a Docker image, and don't put provider keys in `EXPO_PUBLIC_` variables, since those ship inside the app.

</details>

## Under the hood

The app is Expo and React Native, and it gets its data through a small Hono server on Bun, so the provider keys never reach the phone.

| Where                                              | What's there                                      |
| -------------------------------------------------- | ------------------------------------------------- |
| [`features/rewind`](features/rewind)               | The app: record, sheets, alerts and widgets       |
| [`shared/rewind-model.ts`](shared/rewind-model.ts) | Profit and alert calculations                     |
| [`backend`](backend)                               | The API, with its own [README](backend/README.md) |

**CoinGecko** supplies nearly everything you see: the wallet's trades, transfers and balances, plus current prices, daily candles, pools, token art and the holder counts behind alerts. **Helius** is optional and adds native SOL transfers, staking and Seeker account details.

**Solana Mobile**: sign-in uses Seeker Connect and Mobile Wallet Adapter. Your wallet signs a fresh message each time and Rewind verifies it on the phone. If the account has a .skr name, a Seeker Genesis Token or staked SKR, Rewind shows those too. It started from the Solana Mobile Expo Kit template, for the December 2026 Long Tail hackathon.

## Privacy and alerts

- Rewind never asks for a transaction. Connecting takes one signed message, and if you tap through from an alert to Jupiter, you approve any swap there.
- Your saved wallets and alerts stay on the phone. The backend only receives public addresses and token mints.
- Widgets can put your trades and balance on your home screen, where other people might see them.
- Alerts are checked every minute while Rewind is open. When it's closed, Android runs the check every 15 minutes at best, so a quick spike can come and go unnoticed.

## License

[Apache 2.0](LICENSE)

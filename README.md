<p align="center">
  <img src="docs/images/banner.png" alt="Rewind your Solana wallet. See what happened on any day, week or month. Watch any wallet and set price alerts." width="100%">
</p>

<p align="center">
  <a href="https://github.com/pratikbuilds/rewind/releases/latest/download/Rewind.apk"><b>Download the Android app</b></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Android-101012?style=flat-square&logo=android&logoColor=74ECC7" alt="Android">
  <img src="https://img.shields.io/badge/Solana_Mainnet-101012?style=flat-square&logo=solana&logoColor=C9B6FF" alt="Solana Mainnet">
  <a href="https://www.coingecko.com/en/api"><img src="https://img.shields.io/badge/Data_by_CoinGecko_API-101012?style=flat-square&logo=coingecko&logoColor=74ECC7" alt="Data by CoinGecko API"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-Apache_2.0-101012?style=flat-square&labelColor=101012&color=C9B6FF" alt="Apache 2.0 license"></a>
</p>

Wallet apps show what you have now. Rewind is an Android app that shows what happened: turn the record back to any day and see what your wallet did. It works for wallets you can't connect too, so you can follow any wallet by its address or .skr domain.

## Look back

<img src="docs/images/look-back.png" alt="A full month on the record, the past 7 days and the whole month day by day" width="100%">

Each turn of the record is a month, and every mark is a day with activity. Stop on a day to see its swaps, transfers and staking, or open the past 7 days or the whole month for a quick look. Tap any move to see what the tokens were worth then and what they're worth today.

## Watch any wallet

<img src="docs/images/watch.png" alt="Adding ariell.skr by its domain, a list of named wallets, and one wallet's record" width="100%">

Type a .skr domain or paste an address, give it a name, and it's in your list. Nothing needs to be connected or signed. Keep up to 12 wallets and switch between them from the top of the screen.

## Get price alerts

<img src="docs/images/alerts.png" alt="A price alert, the alerts being watched, and choosing a price" width="100%">

Pick a price for any Solana token, or go back to an old swap and use the price you got. You can also set alerts for liquidity, holder count and how much the top 10 holders own.

## On your home screen

<img src="docs/images/widgets.png" alt="Three Rewind widgets: this month's record, the closest alert and a calendar" width="100%">

Seven widgets, including this month's record, your closest alert and the latest swap from a wallet you watch. Add them from **Home screen widgets** at the bottom of Moments.

## Try it

[Download the APK](https://github.com/pratikbuilds/rewind/releases/latest/download/Rewind.apk) on your Android phone and open it. Android may ask you to allow installs from your browser. Then connect your wallet, or tap **Skip to the example** to look around a made-up one without connecting anything.

### Build it yourself

You'll need [Bun](https://bun.sh), Node.js, JDK 17, the Android SDK, a CoinGecko Pro or Analyst key, and a phone or emulator. To sign in you also need a Solana wallet app ([Fake Wallet](https://github.com/solana-mobile/mobile-wallet-adapter/releases) works on an emulator).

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

Deploy the [backend](backend/README.md) first and give it the keys at runtime. Set `EXPO_PUBLIC_REWIND_API_URL` to its HTTPS address, then run `bun run release`. The script checks that the service is up, builds for 32-bit and 64-bit ARM and x86-64, signs the APK and verifies the certificate. You'll find the APK and its SHA-256 file in `dist/`.

The first release makes a signing key and password in `.signing/`, which git ignores (set `REWIND_SIGNING_DIR` to keep them elsewhere). Back up both files, because Android won't install an update signed with a different key. Never commit them or copy them into a Docker image, and don't put provider keys in `EXPO_PUBLIC_` variables, since those ship inside the app.

</details>

## Good to know

- **Rewind can't move your funds.** Connecting takes one signed message, and it never asks for a transaction.
- **Your wallet list and alerts stay on your phone.** The backend only receives public addresses and token mints.
- **History goes back 90 days**, in UTC. Very busy wallets are only read in part, and the app says so when that happens.
- **Alerts can be late.** Rewind checks every minute while it's open. When it's closed, Android runs the check every 15 minutes at best, so a quick spike can be missed.
- **Profit on a sale is an estimate.** It uses the average price of your earlier buys and leaves out fees. Tokens you bought before those 90 days, or received as a transfer, aren't counted.

## How it's made

The app is Expo and React Native. It gets its data through a small Hono server on Bun, so the provider keys never reach the phone.

- [`features/rewind`](features/rewind) is the app: the record, sheets, alerts and widgets.
- [`shared/rewind-model.ts`](shared/rewind-model.ts) does the calculations.
- [`backend`](backend) is the API, with its own [README](backend/README.md).

**CoinGecko API** supplies the trades, transfers and balances, along with prices, daily candles, pools, token art and the holder counts behind alerts. **Helius** is optional, and adds native SOL transfers, staking and Seeker account details.

**Solana Mobile** handles sign-in through Seeker Connect and Mobile Wallet Adapter. Rewind checks the signed message on the phone, and shows a .skr name, Seeker Genesis Token or staked SKR if the wallet has one. The project began from the Solana Mobile Expo Kit template, for the December 2026 Long Tail hackathon.

The screenshots use a made-up example wallet, sample addresses and Raydium's public pool account.

## License

[Apache 2.0](LICENSE)

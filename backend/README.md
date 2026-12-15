# Rewind API

A small read-only service that holds the data keys and gives the app normalized wallet and market data. It is a [Hono](https://hono.dev) app that runs on [Bun](https://bun.sh).

## Run it

```sh
cp backend/.env.example backend/.env   # then add your keys
bun install                             # from the repository root; the backend is a workspace
bun run backend                         # from the repository root
```

`bun run backend:dev` restarts on every save. The server listens on `http://127.0.0.1:8787` by default.

| Variable                | Needed   | Purpose                                                                                                                                                                                                                                                                        |
| ----------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `COINGECKO_PRO_API_KEY` | Yes      | Wallet history, prices, charts, pools and token artwork.                                                                                                                                                                                                                       |
| `HELIUS_RPC_URL`        | Optional | Your Helius RPC URL with its key (`https://mainnet.helius-rpc.com/?api-key=...`). Adds native SOL transfers and staking, which CoinGecko doesn't index. `HELIUS_API_KEY` is read too.                                                                                          |
| `PORT`                  | Optional | Defaults to `8787`. Most hosts set it for you.                                                                                                                                                                                                                                 |
| `HOST`                  | Optional | Defaults to `127.0.0.1`. Use `0.0.0.0` when deployed.                                                                                                                                                                                                                          |
| `TRUST_PROXY`           | Optional | Set it behind a host's proxy, so rate limits count each caller. `1` uses the last `X-Forwarded-For` entry. A header name uses that header: Railway needs `x-real-ip`. Without it, everyone behind the proxy shares one limit. Leave unset when the server is reached directly. |

Without a CoinGecko key the server still starts. `/health` reports which keys are present and the data routes answer `503`.

## Endpoints

| Route                            | Returns                                                                                                                                                                                                                                                                                                                                                     |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /health`                    | `{ "status": "ready", "coingecko": true, "helius": false }`                                                                                                                                                                                                                                                                                                 |
| `GET /api/seeker/:address`       | Seeker Genesis Token mints, `.skr` name, and SKR staked with rewards earned. Read from Solana through Helius, so it needs the Helius key.                                                                                                                                                                                                                   |
| `GET /api/name?name=`            | The wallet address behind a `.skr` name, or `null` if nobody has it. Read through Helius, so it needs the Helius key.                                                                                                                                                                                                                                       |
| `GET /api/mood`                  | CoinGecko's daily fear and greed reading for the past 90 days, by UTC day.                                                                                                                                                                                                                                                                                  |
| `GET /api/latest/:address`       | The wallet's newest swap of the past 30 days, with the tokens in it. Two CoinGecko requests.                                                                                                                                                                                                                                                                |
| `GET /api/holdings/:address`     | What the wallet holds now with each holding's value, from CoinGecko's wallet balances. Holdings in CoinGecko's Tokenized Stocks category are marked.                                                                                                                                                                                                        |
| `GET /api/wallet/:address?part=` | One part of a wallet's history with the assets involved: `newest` (the latest page of swaps and token transfers), `recent` (the past 30 days of them, the default), `older` (days 30 to 90) or `native` (SOL transfers and staking). The app asks for all four at once, shows the latest moves when `newest` arrives and adds up profit once `recent` does. |
| `GET /api/asset/:mint`           | Thirty daily candles and the pools where the asset trades, most traded first.                                                                                                                                                                                                                                                                               |
| `GET /api/icon/:mint`            | The token's image, proxied from CoinGecko and cached.                                                                                                                                                                                                                                                                                                       |
| `GET /api/quotes?mints=`         | Live price, 24-hour change, liquidity and holder figures for 1 to 30 tokens, for alerts.                                                                                                                                                                                                                                                                    |

Wallet and asset responses are cached in memory for 60 seconds, quotes for 30 seconds and holder figures for ten minutes. Addresses are validated before any upstream request.

Wallet history is read in 15-day slices on fixed UTC days. A slice that ended over an hour ago is kept for six hours, so reopening a wallet reads only its newest days and today's prices again.

At most 24 CoinGecko requests are open at once. A `429` or server error is tried twice more. If a rate limit outlasts that, every request fails at once for five seconds.

Each caller gets 30 wallet requests a minute (opening a wallet takes five, home-screen widgets included), 300 icons, and 120 of everything else together. Past that the API answers `429` with `Retry-After`. Counts and caches live in memory, so each running copy of the server keeps its own.

The service keeps no alert state. Alerts live on the device, which asks for quotes and decides for itself what was crossed.

```sh
curl http://127.0.0.1:8787/health
curl http://127.0.0.1:8787/api/asset/So11111111111111111111111111111111111111112
curl 'http://127.0.0.1:8787/api/quotes?mints=So11111111111111111111111111111111111111112'
```

## Layout

| File                  | Responsibility                                                           |
| --------------------- | ------------------------------------------------------------------------ |
| `src/index.ts`        | Starts the server.                                                       |
| `src/app.ts`          | The Hono app: routes, validation and error handling.                     |
| `src/config.ts`       | Every environment variable the service reads.                            |
| `src/helius.ts`       | The only code that calls Helius. Reads native SOL transfers and staking. |
| `src/coingecko.ts`    | The only code that calls CoinGecko.                                      |
| `src/wallet.ts`       | Builds a wallet's record.                                                |
| `src/history.ts`      | Paging through history windows and grouping rows into events.            |
| `src/asset.ts`        | Daily chart and pools for one asset.                                     |
| `src/quotes.ts`       | Live price, liquidity and holder figures for the tokens being watched.   |
| `src/daily-market.ts` | Turns CoinGecko's coin OHLC and volume into daily candles.               |
| `src/icons.ts`        | Token artwork, limited to CoinGecko's image hosts.                       |
| `src/cache.ts`        | A bounded in-memory cache.                                               |
| `src/rate-limit.ts`   | Requests a minute for each caller.                                       |
| `src/address.ts`      | Solana address validation.                                               |

Response types live in [`shared/rewind-model.ts`](../shared/rewind-model.ts), which the app imports too.

## Deploy

The service needs the `backend/` and `shared/` folders and Bun. With Docker, build from the repository root:

```sh
docker build -f backend/Dockerfile -t rewind-api .
docker run -p 8787:8787 -e COINGECKO_PRO_API_KEY=... rewind-api
```

On a host that runs a start command instead (Railway, Render, Fly), use the repository root as the working directory, `cd backend && bun install --production && bun src/index.ts` as the command, and set `HOST=0.0.0.0`, `TRUST_PROXY` (see above) and the keys as environment variables. On Railway you can use the Dockerfile instead, with `RAILWAY_DOCKERFILE_PATH=backend/Dockerfile`.

Then point the app at it by setting `EXPO_PUBLIC_REWIND_API_URL` to the deployed HTTPS URL before building.

The API has no authentication. Rate limits are per caller, so they slow one abuser down but don't cap total CoinGecko use.

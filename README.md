# BinoDex Signals

Read-only market analysis terminal for the web and Telegram Mini App. The project displays technical signals; it does not execute trades.

## Features
- Live Forex and OTC market data through the server-side BinoDex WebSocket gateway.
- UP / DOWN / WAIT technical signals with stale-data protection.
- Manual signal generation for the selected asset and expiry; confirmed signals are locked to avoid tick-by-tick flicker.
- Candlestick chart built from received WebSocket quotes.
- Indicator breakdown, signal forward-test journal, and market scanner.
- Responsive Telegram Mini App layout and Telegram WebApp lifecycle integration.
- Server-side validation of Telegram `initData` using the bot token and a 24-hour freshness limit.

## Important limitations
- Read-only mode: no broker demo or real orders are sent.
- The market WebSocket is used only for quote data; it is not an order-placement API.
- Signal strength is indicator agreement, not a measured probability of winning.
- The forward-test journal is an observation tool, not a guarantee of future performance.
- Only instruments actually received from the upstream feed can be analyzed; a selector entry alone does not prove that an asset is available.

## Gateway safeguards
- Browser WebSocket connections are capped globally and per source IP.
- Each client is limited to 40 messages per 10-second window and 20 subscriptions.
- The gateway caps the combined active subscription set and disconnects slow consumers whose send buffer grows beyond 1 MiB.
- WebSocket messages must be JSON objects; malformed envelopes are rejected.
- The gateway remains a public, read-only market-data endpoint. These limits reduce accidental or abusive load but are not a substitute for authenticated access if private data or trading actions are added.

## Run
`npm install`
`npm start`

## Telegram setup
1. Create a bot with [@BotFather](https://t.me/BotFather).
2. In Render, set `TELEGRAM_BOT_TOKEN` on the BinoDex backend service. Keep the token private.
3. In BotFather, open `/mybots` → select the bot → **Bot Settings** → **Configure Mini App** (or **Menu Button**, depending on the BotFather flow).
4. Set the Mini App URL to `https://binodex-ai-trading.onrender.com/`.
5. Open the bot in Telegram and launch the Mini App.

The Mini App can display the read-only signal terminal without Telegram authentication configured, but server-verified Telegram identity is enabled only after `TELEGRAM_BOT_TOKEN` is set in Render.

## API
- `GET /api/health` — market gateway status.
- `POST /api/telegram/auth` — validates raw Telegram WebApp `initData`; never trusts `initDataUnsafe`.

The server exposes the static website and market-data WebSocket gateway.

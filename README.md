# BinoDex Signals

Read-only market analysis terminal and Telegram bot. The project displays technical signals; it does not execute trades.

## Features
- Live Forex and OTC market data through the server-side BinoDex WebSocket gateway.
- UP / DOWN / WAIT technical signals with stale-data protection.
- Manual signal generation for the selected asset and expiry; confirmed signals are locked to avoid tick-by-tick flicker.
- Candlestick chart built from received WebSocket quotes.
- Indicator breakdown, signal forward-test journal, and market scanner.
- Telegram bot commands: /start, /help, /terminal, /signal, /status, and /markets.
- Telegram Mini App launch button and server-side validation of Telegram `initData`.
- Responsive Telegram Mini App layout and Telegram WebApp lifecycle integration.

## Important limitations
- Read-only mode: no broker demo or real orders are sent.
- The market WebSocket is used only for quote data; it is not an order-placement API.
- Signal strength is indicator agreement, not a measured probability of winning.
- The forward-test journal is an observation tool, not a guarantee of future performance.
- Only instruments actually received from the upstream feed can be analyzed; a selector entry alone does not prove that an asset is available.

## Run
`npm install`
`npm start`

## Telegram setup
The configured Telegram bot username is [@BinoDexSignalsBot](https://t.me/BinoDexSignalsBot).

1. Open [@BinoDexSignalsBot](https://t.me/BinoDexSignalsBot) and create or manage its token with [@BotFather](https://t.me/BotFather).
2. In Render, set `TELEGRAM_BOT_TOKEN` on the BinoDex backend service. The bot uses long polling and starts automatically after deploy.
3. Optionally set `TELEGRAM_MINI_APP_URL` to the public terminal URL. Default: `https://binodex-ai-market-terminal.onrender.com/`.
4. In BotFather, configure the bot's Mini App / Menu Button and use the same terminal URL.
5. Open the bot and send `/start`. The command menu also exposes /terminal, /status, /markets, and /help.

Keep the bot token private. Do not commit it to GitHub or paste it into source files.

The Mini App validates Telegram identity through `POST /api/telegram/auth`; the backend requires `TELEGRAM_BOT_TOKEN` and verifies the raw Telegram `initData`. The bot can respond to commands without the Mini App being configured, but its launch button requires a valid public URL and BotFather Mini App configuration.

## API
- `GET /api/health` — market gateway status.
- `GET /api/markets` — only actually observed market quotes and freshness.
- `POST /api/telegram/auth` — validates raw Telegram WebApp `initData`; never trusts `initDataUnsafe`.

The server exposes the static website and market-data WebSocket gateway.

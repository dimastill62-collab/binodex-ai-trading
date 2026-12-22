# BinoDex Signals

BinoDex market analysis and a local paper-trading simulator, available as a website and Telegram Mini App.

## Features
- Live Forex and OTC market data through the server-side WebSocket gateway.
- UP / DOWN / WAIT technical signals with stale-data protection.
- Responsive Telegram Mini App layout and Telegram WebApp lifecycle integration.
- Server-side validation of Telegram `initData` using the bot token and a 24-hour freshness limit.
- Local paper-trading simulator: uses fresh WS ticks and immutable signal snapshots, with virtual balance, expiry settlement, per-session trade/loss caps, frozen session settings, a stale-feed entry block (20 seconds), and a stop control.
- The simulator is not connected to the BinoDex account: it does not send broker demo or real orders. Its 80% payout is a model assumption shown for simulation only; the virtual balance resets on page reload.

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

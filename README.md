# BinoDex Signals

A signals-only market analysis website for BinoDex quotes.

## Features
- Live market data through the server-side WebSocket gateway.
- UP / DOWN / WAIT technical signals for Forex and OTC instruments.
- Signal freshness checks: stale quotes force the direction to WAIT.
- Multi-market scanning and automatic reconnection.
- Read-only interface. No broker account connection, order execution, or auto-trading.

## Run
`npm install`
`npm start`

The server exposes the static website and the market-data WebSocket gateway.

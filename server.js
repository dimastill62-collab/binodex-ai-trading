"use strict";

const crypto = require("node:crypto");
const http = require("node:http");
const path = require("node:path");
const express = require("express");
const WebSocket = require("ws");
const telegramBot = require("./telegram-bot");
const { createScanner } = require("./background-signal-scanner");
const { FX_REFERENCE_CURRENCIES, buildFxReferenceQuotes } = require("./reference-quote-core");

const PORT = Number(process.env.PORT) || 3000;
const UPSTREAM_URL = process.env.BINARIUM_MARKET_WS_URL || "";
const ALLOWED_INTERVALS = new Set(["5s", "10s", "15s", "30s", "45s", "1m", "5m", "15m", "30m", "1h"]);
const SYMBOL_PATTERN = /^[A-Z0-9._-]{1,24}(?:\/[A-Z0-9._-]{1,12})?(-OTC)?$/;
const BINARIUM_QUOTES_VERIFIED = process.env.BINARIUM_QUOTES_VERIFIED === "true";
const BACKGROUND_SCANNER_ENABLED = BINARIUM_QUOTES_VERIFIED && process.env.BINARIUM_BACKGROUND_SCANNER_ENABLED !== "false";
const backgroundScanner = createScanner();
const telegramSubscribers = new Map();

const app = express();
app.disable("x-powered-by");

// Telegram Mini App is hosted separately from the market gateway.
// Allow only the production Mini App origin to call the identity endpoint.
const MINI_APP_ORIGIN = process.env.BINARIUM_MINI_APP_ORIGIN || "https://binodex-ai-market-terminal.onrender.com";
app.use((req, res, next) => {
  const origin = req.get("Origin");
  if (origin === MINI_APP_ORIGIN) {
    res.set("Access-Control-Allow-Origin", MINI_APP_ORIGIN);
    res.set("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.set("Access-Control-Allow-Headers", "Content-Type");
    res.set("Access-Control-Max-Age", "600");
    res.vary("Origin");
  }
  if (req.method === "OPTIONS" && req.path === "/api/telegram/auth") {
    return origin === MINI_APP_ORIGIN ? res.sendStatus(204) : res.sendStatus(403);
  }
  next();
});
app.use(express.json({ limit: "16kb" }));
app.post("/api/telegram/webhook", (req, res) => {
  const expected = telegramBot.webhookSecret;
  const received = req.get("X-Telegram-Bot-Api-Secret-Token") || "";
  if (!expected || received !== expected) return res.sendStatus(403);
  res.sendStatus(200);
  void telegramBot.handleWebhookUpdate(req.body);
});
app.use(express.static(path.join(__dirname), { extensions: ["html"] }));

const server = http.createServer(app);
const clients = new Set();
const subscriptions = new Map();
const marketHistory = new Map();
const MAX_HISTORY_PER_MARKET = 2500;
// Keep the most recently requested market set across browser tab disconnects.
// Start with a baseline market basket so the upstream feed is warm before any browser connects.
// Candidate symbols only; availability must be confirmed against the configured Binarium quote source.
const DEFAULT_SYMBOLS = ["EUR/USD","GBP/USD","AUD/USD","NZD/USD","USD/JPY","USD/CHF","USD/CAD","EUR/GBP","EUR/JPY","EUR/CHF","EUR/CAD","EUR/AUD","EUR/NZD","GBP/JPY","GBP/CHF","GBP/CAD","GBP/AUD","GBP/NZD","AUD/JPY","AUD/CHF","AUD/CAD","AUD/NZD","CAD/JPY","CAD/CHF","NZD/JPY","NZD/CHF","NZD/CAD","CHF/JPY","USD/SGD","USD/THB","USD/TRY","USD/ZAR","USD/MXN"];
const DEFAULT_OTC_SYMBOLS = [...DEFAULT_SYMBOLS];
const DEFAULT_OTHER_ASSETS = ["BTC","ETH","SOL","BNB","XRP","ZEC","DOGE","ADA","HYPE","LINK","TON","AVAX","SUI","NEAR","INJ","AIGENSYN","LTC","PIEVERSE","PLAY","SAGA","SKYAI","DOT","KITE","TRUTH","SAHARA","XLM","PUMP","AAVE","ENA","PAXG","TAO","TIA","FIL","TRX","WLD","UNI","ONDO","VVV","B","SIREN","UB","Q","1000PEPE","1000SHIB","NVDA","AAPL","GOOGL","TSLA","MSFT","AMZN","META","PLTR","MSTR","AMD","AVGO","TSM","CRCL","INTC","MU","EWJ","HOOD","BABA","EWY","QCOM","COIN","QQQ","SPY","XAU","XAG","COPPER","XPT","CL","NATGAS","BZ","XPD","SPX","NDX","DJI","COMP","RUT","SOX","OEX","DJT","DJU"];
let retainedSubscriptions = [
  ...DEFAULT_SYMBOLS.map(symbol => ({ symbol, interval: "5s", otc: false })),
  ...DEFAULT_OTC_SYMBOLS.map(symbol => ({ symbol, interval: "5s", otc: true })),
  ...DEFAULT_OTHER_ASSETS.map(symbol => ({ symbol, interval: "5s", otc: true }))
];
let upstream = null;
let upstreamState = "disconnected";
// Avoid sending duplicate SUBSCRIBE packets when the default basket and browser basket overlap.
let sentUpstreamSubscriptions = new Set();
let reconnectTimer = null;
let reconnectDelay = 1000;
let manuallyClosing = false;
let lastUpstreamMessageAt = null;
let lastTickAt = null;
let upstreamFrameCount = 0;
let tickFrameCount = 0;
let diagnosticFramesLogged = 0;
const observedMarketSymbols = new Set();

// Bound in-memory quote history on the always-on gateway. Keep a rolling
// six-hour window; old, unsubscribed symbols are removed instead of growing
// the process heap indefinitely during long-running sessions.
const MARKET_HISTORY_RETENTION_MS = 6 * 60 * 60 * 1000;
const marketHistoryCleanup = setInterval(() => {
  const cutoff = Date.now() - MARKET_HISTORY_RETENTION_MS;
  for (const [key, rows] of marketHistory) {
    if (!rows.length) {
      marketHistory.delete(key);
      observedMarketSymbols.delete(key);
      continue;
    }
    const latest = rows[rows.length - 1];
    if (!Number.isFinite(latest.timestampMs) || latest.timestampMs < cutoff) {
      marketHistory.delete(key);
      observedMarketSymbols.delete(key);
      continue;
    }
    let firstFresh = 0;
    while (firstFresh < rows.length - 1 && rows[firstFresh].timestampMs < cutoff) firstFresh += 1;
    if (firstFresh > 0) rows.splice(0, firstFresh);
  }
}, 10 * 60 * 1000);
marketHistoryCleanup.unref();

// Keep the browser status current and recover half-open upstream sockets.
const upstreamWatchdog = setInterval(() => {
  if (!upstream || upstream.readyState !== WebSocket.OPEN) return;
  const silenceMs = lastUpstreamMessageAt ? Date.now() - lastUpstreamMessageAt : 0;
  if (upstreamState === "connected" && silenceMs > 65000) {
    console.warn("[UPSTREAM] no Engine.IO frames for", silenceMs, "ms; forcing reconnect");
    upstreamState = "stale";
    broadcast({ ...status(), message: "Upstream heartbeat timed out; reconnecting." });
    upstream.close(4002, "Upstream heartbeat timeout");
    return;
  }
  broadcast(status());
}, 10000);

const MAX_WS_BUFFERED_BYTES = 1024 * 1024;

function sendJson(socket, payload) {
  if (socket.readyState !== WebSocket.OPEN) return false;
  // A slow browser must not let queued market ticks grow the server heap.
  if (socket.bufferedAmount > MAX_WS_BUFFERED_BYTES) {
    console.warn("[WS] closing slow consumer", socket.bufferedAmount);
    socket.close(1013, "Client cannot keep up with live feed");
    return false;
  }
  try {
    socket.send(JSON.stringify(payload), (error) => {
      if (error) console.warn("[WS] send failed", error.message);
    });
    return true;
  } catch (error) {
    console.warn("[WS] send failed", error.message);
    return false;
  }
}

function status() {
  return {
    type: "status",
    source: UPSTREAM_URL ? "configured-upstream-unverified" : "external-reference-feed",
    upstreamConfigured: Boolean(UPSTREAM_URL),
    referenceFeedState,
    referenceLastUpdateAt,
    referenceLastError,
    referenceSource: "Exchangerate.dev (FX · free · approx. 15 min delayed) + Yahoo Finance (crypto · unofficial)",
    referenceProviders: {
      fx: { state: fxReferenceFeedState, lastUpdateAt: fxReferenceLastUpdateAt, lastError: fxReferenceLastError, source: "Exchangerate.dev · free indicative · approx. 15 min delayed", officialBinarium: false },
      crypto: { state: cryptoReferenceFeedState, lastUpdateAt: cryptoReferenceLastUpdateAt, lastError: cryptoReferenceLastError, source: "Yahoo Finance · unofficial reference only", officialBinarium: false }
    },
    state: upstreamState,
    connectedClients: clients.size,
    activeSubscriptions: subscriptions.size,
    execution: "disabled",
    lastUpstreamMessageAt,
    upstreamMessageAgeMs: lastUpstreamMessageAt ? Math.max(0, Date.now() - lastUpstreamMessageAt) : null,
    lastTickAt,
    tickAgeMs: lastTickAt ? Math.max(0, Date.now() - lastTickAt) : null,
    upstreamFrameCount,
    tickFrameCount,
    observedMarkets: marketHistory.size,
    backgroundScanner: { enabled: BACKGROUND_SCANNER_ENABLED, quotesVerified: BINARIUM_QUOTES_VERIFIED, ...backgroundScanner.snapshot() }
  };
}

function broadcast(payload) {
  for (const client of clients) sendJson(client, payload);
}

function desiredSubscriptions() {
  const unique = new Map();
  for (const sub of retainedSubscriptions) unique.set([sub.symbol, sub.interval, sub.otc].join("|"), sub);
  for (const entry of subscriptions.values()) {
    const list = Array.isArray(entry) ? entry : [entry];
    for (const sub of list) unique.set([sub.symbol, sub.interval, sub.otc].join("|"), sub);
  }
  return [...unique.values()];
}

function sendUpstreamSubscription(sub) {
  if (!upstream || upstream.readyState !== WebSocket.OPEN || upstreamState !== "connected") return;
  const key = [sub.symbol, sub.interval, sub.otc].join("|");
  if (sentUpstreamSubscriptions.has(key)) return;
  const packet = "42/graphic," + JSON.stringify(["graphic", {
    method: "SUBSCRIBE",
    symbol: sub.symbol,
    interval: sub.interval,
    otc: sub.otc
  }]);
  upstream.send(packet);
  sentUpstreamSubscriptions.add(key);
  console.log("[UPSTREAM] SUBSCRIBE sent", JSON.stringify(sub));
}

function subscribeAll() {
  for (const sub of desiredSubscriptions()) sendUpstreamSubscription(sub);
}

function scheduleReconnect() {
  // Keep the upstream feed alive independently of browser tab lifetimes.
  // Browser reconnects must not be required to restart the market connection.
  if (manuallyClosing || reconnectTimer) return;
  upstreamState = "reconnecting";
  broadcast(status());
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectUpstream();
  }, reconnectDelay);
  reconnectDelay = Math.min(reconnectDelay * 2, 30000);
}

function connectUpstream() {
  if (!UPSTREAM_URL) {
    upstreamState = "source-not-configured";
    broadcast({ ...status(), message: "Binarium quote source is not configured. No substitute feed is used." });
    return;
  }
  if (upstream && (upstream.readyState === WebSocket.OPEN || upstream.readyState === WebSocket.CONNECTING)) return;
  upstreamState = "connecting";
  broadcast(status());

  let socket;
  try {
    socket = new WebSocket(UPSTREAM_URL, {
      handshakeTimeout: 12000,
      perMessageDeflate: false,
      headers: { "User-Agent": "Binarium-AI-Market-Gateway/1.0" }
    });
  } catch (error) {
    upstreamState = "error";
    broadcast({ ...status(), message: error.message });
    scheduleReconnect();
    return;
  }

  upstream = socket;
  let namespaceJoined = false;

  socket.on("open", () => {
    console.log("[UPSTREAM] websocket transport opened");
    upstreamState = "handshaking";
    broadcast(status());
  });

  socket.on("message", (raw) => {
    const packet = raw.toString();
    lastUpstreamMessageAt = Date.now();
    upstreamFrameCount += 1;
    if (diagnosticFramesLogged < 8) {
      diagnosticFramesLogged += 1;
      console.log("[UPSTREAM] inbound frame", diagnosticFramesLogged, packet.slice(0, 500));
    }

    // Engine.IO open packet. Socket.IO namespace join follows the transport handshake.
    if (packet.startsWith("0")) {
      console.log("[UPSTREAM] Engine.IO handshake received");
      if (socket.readyState === WebSocket.OPEN) socket.send("40/graphic,");
      return;
    }
    // Engine.IO ping/pong.
    if (packet.startsWith("2")) {
      // Engine.IO v4 ping may carry a payload; echo it in the pong frame.
      if (socket.readyState === WebSocket.OPEN) socket.send("3" + packet.slice(1));
      return;
    }
    if (packet.startsWith("40/graphic")) {
      namespaceJoined = true;
      sentUpstreamSubscriptions.clear();
      console.log("[UPSTREAM] /graphic namespace connected");
      diagnosticFramesLogged = 0;
      upstreamState = "connected";
      reconnectDelay = 1000;
      broadcast(status());
      subscribeAll();
      return;
    }
    if (packet.startsWith("41")) {
      namespaceJoined = false;
      upstreamState = "disconnected";
      console.warn("[UPSTREAM] namespace disconnect received", packet.slice(0, 300));
      broadcast({ ...status(), message: "Upstream namespace closed; reconnecting." });
      if (socket.readyState === WebSocket.OPEN) socket.close(4001, "Namespace disconnected");
      return;
    }
    if (packet.startsWith("42/graphic,")) {
      const encoded = packet.slice("42/graphic,".length);
      try {
        const event = JSON.parse(encoded);
        const savedTick = rememberMarketEvent(event, BINARIUM_QUOTES_VERIFIED ? "verified-binarium-upstream" : "configured-upstream-unverified");
        if (BACKGROUND_SCANNER_ENABLED && savedTick) {
          // Keep OTC identity separate from the display symbol so the scanner
          // evaluates the correct market lane and Telegram labels the signal correctly.
          const scannerTick = {
            ...savedTick,
            symbol: String(savedTick.symbol).replace(/-OTC$/, ""),
            otc: savedTick.otc === true || /-OTC$/.test(String(savedTick.symbol))
          };
          const signal = backgroundScanner.observe(scannerTick);
          if (signal) void deliverBackgroundSignal(signal);
        }
        const eventText = JSON.stringify(event);
        if (/price|close|last|rate|tick|candle/i.test(eventText)) {
          tickFrameCount += 1;
          lastTickAt = Date.now();
        }
        if (diagnosticFramesLogged < 12) {
          diagnosticFramesLogged += 1;
          console.log("[UPSTREAM] graphic event", eventText.slice(0, 500));
        }
        broadcast({
          type: "upstream-event",
          namespace: "/graphic",
          event,
          receivedAt: Date.now()
        });
      } catch {
        broadcast({ type: "upstream-raw", namespace: "/graphic", packet, receivedAt: Date.now() });
      }
      return;
    }
    // Keep unclassified protocol frames observable for diagnostics, without treating them as prices.
    if (!packet.startsWith("3") && !packet.startsWith("4")) {
      if (diagnosticFramesLogged < 12) {
        diagnosticFramesLogged += 1;
        console.log("[UPSTREAM] unclassified frame", packet.slice(0, 500));
      }
      broadcast({ type: "upstream-raw", packet: packet.slice(0, 1000), receivedAt: Date.now() });
    }
  });

  socket.on("error", (error) => {
    console.error("[UPSTREAM] websocket error", error.message);
    upstreamState = "error";
    broadcast({ ...status(), message: error.message });
  });

  socket.on("close", (code, reason) => {
    console.log("[UPSTREAM] websocket closed", code, reason.toString());
    if (upstream === socket) upstream = null;
    sentUpstreamSubscriptions.clear();
    upstreamState = "disconnected";
    broadcast({ ...status(), closeCode: code, reason: reason.toString() });
    scheduleReconnect();
  });
}


// External reference prices only; never treat these as Binarium, Leverate or OTC quotes.
const REFERENCE_CRYPTO_MARKETS = [["BTC","BTC-USD"],["ETH","ETH-USD"]];
let referenceFeedState = "starting";
let referenceLastUpdateAt = null;
let referenceLastError = null;
let fxReferenceFeedState = "starting";
let fxReferenceLastUpdateAt = null;
let fxReferenceLastError = null;
let cryptoReferenceFeedState = "starting";
let cryptoReferenceLastUpdateAt = null;
let cryptoReferenceLastError = null;
let fxReferencePollBusy = false;
let cryptoReferencePollBusy = false;

function refreshReferenceFeedStatus() {
  const states = [fxReferenceFeedState, cryptoReferenceFeedState];
  referenceFeedState = states.some(value => value === "connected")
    ? "connected"
    : states.every(value => value === "unavailable" || value === "error") ? "unavailable" : "starting";
  const errors = [fxReferenceLastError, cryptoReferenceLastError].filter(Boolean);
  referenceLastError = errors.length ? errors.join(" · ") : null;
  if (!UPSTREAM_URL) upstreamState = referenceFeedState === "connected" ? "external-reference" : "source-not-configured";
}

async function pollFxReferenceQuotes() {
  if (fxReferencePollBusy) return;
  fxReferencePollBusy = true;
  try {
    const symbols = FX_REFERENCE_CURRENCIES.join(",");
    const url = "https://api.exchangerate.dev/v1/latest/USD?symbols=" + encodeURIComponent(symbols);
    const response = await fetch(url, { headers: { "Accept": "application/json" }, signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error("Exchangerate.dev HTTP " + response.status);
    const body = await response.json();
    if (body?.result !== "success") throw new Error("Exchangerate.dev returned an unsuccessful response");
    const quotes = buildFxReferenceQuotes(body);
    if (!quotes.length) throw new Error("Exchangerate.dev returned no usable FX pairs");
    let received = 0;
    for (const tick of quotes) {
      const saved = rememberMarketEvent(tick, tick.source);
      if (!saved) continue;
      broadcast({ type: "upstream-event", namespace: "/reference", event: ["reference-tick", saved], receivedAt: Date.now(), source: tick.source });
      received += 1;
    }
    if (!received) throw new Error("No FX reference quotes passed validation");
    fxReferenceFeedState = "connected";
    fxReferenceLastUpdateAt = Date.now();
    fxReferenceLastError = null;
    referenceLastUpdateAt = fxReferenceLastUpdateAt;
    refreshReferenceFeedStatus();
    broadcast({ ...status(), message: "Free indicative FX reference rates received; approx. 15-minute delay; not Binarium quotes." });
  } catch (error) {
    fxReferenceFeedState = "error";
    fxReferenceLastError = error.message;
    refreshReferenceFeedStatus();
    broadcast({ ...status(), message: "FX reference feed: " + error.message });
    console.warn("[REFERENCE FX]", error.message);
  } finally { fxReferencePollBusy = false; }
}

async function pollCryptoReferenceQuotes() {
  if (cryptoReferencePollBusy) return;
  cryptoReferencePollBusy = true;
  try {
    const results = await Promise.allSettled(REFERENCE_CRYPTO_MARKETS.map(async ([symbol, yahooSymbol]) => {
      const url = "https://query1.finance.yahoo.com/v8/finance/chart/" + encodeURIComponent(yahooSymbol) + "?range=1d&interval=1m";
      const response = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; BinoDexAI-ReferenceFeed/1.0)", "Accept": "application/json" }, signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error("Yahoo HTTP " + response.status);
      const body = await response.json();
      const meta = body?.chart?.result?.[0]?.meta;
      const price = Number(meta?.regularMarketPrice), timestamp = Number(meta?.regularMarketTime);
      if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(timestamp)) throw new Error("No usable quote for " + symbol);
      return { symbol, price, timestamp, receivedAt: Date.now(), source: "Yahoo Finance (unofficial crypto reference)", sourceType: "unofficial-reference", isOfficialBinarium: false, otc: false };
    }));
    let received = 0;
    for (const result of results) {
      if (result.status !== "fulfilled") continue;
      const tick = result.value;
      const saved = rememberMarketEvent(tick, tick.source);
      if (!saved) continue;
      broadcast({ type: "upstream-event", namespace: "/reference", event: ["reference-tick", saved], receivedAt: Date.now(), source: tick.source });
      received += 1;
    }
    if (!received) throw new Error("No usable Yahoo crypto reference quotes returned");
    cryptoReferenceFeedState = "connected";
    cryptoReferenceLastUpdateAt = Date.now();
    cryptoReferenceLastError = null;
    referenceLastUpdateAt = cryptoReferenceLastUpdateAt;
    refreshReferenceFeedStatus();
    broadcast({ ...status(), message: "Unofficial crypto reference prices received; not Binarium quotes." });
  } catch (error) {
    cryptoReferenceFeedState = "error";
    cryptoReferenceLastError = error.message;
    refreshReferenceFeedStatus();
    broadcast({ ...status(), message: "Crypto reference feed: " + error.message });
    console.warn("[REFERENCE CRYPTO]", error.message);
  } finally { cryptoReferencePollBusy = false; }
}

// The free FX tier is delayed by about 15 minutes; polling more often adds no value.
// One shared server-side request every 15 minutes stays well below its no-key quota.
const fxReferencePollTimer = setInterval(() => { void pollFxReferenceQuotes(); }, 15 * 60 * 1000);
fxReferencePollTimer.unref();
const cryptoReferencePollTimer = setInterval(() => { void pollCryptoReferenceQuotes(); }, 60000);
cryptoReferencePollTimer.unref();
setTimeout(() => { void pollFxReferenceQuotes(); void pollCryptoReferenceQuotes(); }, 1500).unref();

function rememberMarketEvent(event, sourceLabel = "configured-upstream-unverified") {
  let value = Array.isArray(event) ? event[1] : event;
  if (typeof value === "string") {
    try { value = JSON.parse(value); } catch { return null; }
  }
  const item = value && value.data && typeof value.data === "object" ? value.data : value;
  if (!item || typeof item !== "object") return null;
  const rawSymbol = String(item.symbol || item.asset || "").trim().toUpperCase();
  const price = Number(item.price ?? item.close ?? item.last ?? item.rate ?? item.value);
  const rawTime = Number(item.timestamp ?? item.time ?? item.ts ?? Date.now());
  if (!rawSymbol || !Number.isFinite(price) || price <= 0 || !Number.isFinite(rawTime)) return null;
  const otc = /-OTC$/.test(rawSymbol);
  const symbol = rawSymbol.replace(/-OTC$/, "");
  if (!SYMBOL_PATTERN.test(symbol)) return null;
  const timestamp = rawTime < 1e12 ? rawTime * 1000 : rawTime;
  const key = symbol + "|" + otc;
  if (!observedMarketSymbols.has(key)) {
    observedMarketSymbols.add(key);
    console.log("[MARKET] observed live symbol", rawSymbol);
  }
  const list = marketHistory.get(key) || [];
  const previous = list[list.length - 1];
  const saved = { ...item, symbol: rawSymbol, otc, timestamp: rawTime, timestampMs: timestamp, price, source: item.source || sourceLabel };
  if (previous && timestamp < previous.timestampMs) return null;
  if (previous && timestamp === previous.timestampMs) list[list.length - 1] = { ...saved, timestampMs: timestamp };
  else list.push({ ...saved, timestampMs: timestamp });
  if (list.length > MAX_HISTORY_PER_MARKET) list.splice(0, list.length - MAX_HISTORY_PER_MARKET);
  marketHistory.set(key, list);
  return saved;
}

function sendMarketHistory(client, subscription) {
  const sub = validSubscription(subscription);
  if (!sub) return;
  const key = sub.symbol + "|" + sub.otc;
  const history = (marketHistory.get(key) || []).filter(tick => {
    const source = String(tick.source || "").toLowerCase();
    const sourceType = String(tick.sourceType || "").toLowerCase();
    return sourceType !== "delayed-reference" && sourceType !== "unofficial-reference" &&
      !source.includes("exchangerate.dev") && !source.includes("yahoo finance");
  });
  if (!history.length) return;
  const events = history.slice(-150).map(({ timestampMs, ...tick }) => ["graphic", tick]);
  sendJson(client, { type: "upstream-history", symbol: sub.symbol, otc: sub.otc, events, receivedAt: Date.now() });
}

function validSubscription(message) {
  if (!message || typeof message !== "object") return null;
  const symbol = String(message.symbol || "").trim().toUpperCase();
  const interval = String(message.interval || "1m").trim();
  const otc = message.otc === true;
  if (!SYMBOL_PATTERN.test(symbol) || !ALLOWED_INTERVALS.has(interval)) return null;
  return { symbol, interval, otc };
}


function validateTelegramInitData(initData, botToken) {
  if (typeof initData !== "string" || !initData || initData.length > 12000) return null;
  const params = new URLSearchParams(initData);
  const receivedHash = params.get("hash");
  if (!receivedHash || !/^[a-f0-9]{64}$/i.test(receivedHash)) return null;
  const authDate = Number(params.get("auth_date"));
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(authDate) || authDate > now + 60 || now - authDate > 86400) return null;

  const dataCheckString = [...params.entries()]
    .filter(([key]) => key !== "hash")
    .map(([key, value]) => `${key}=${value}`)
    .sort()
    .join("\n");
  const secretKey = crypto.createHmac("sha256", "WebAppData").update(botToken).digest();
  const calculatedHash = crypto.createHmac("sha256", secretKey).update(dataCheckString).digest();
  const providedHash = Buffer.from(receivedHash, "hex");
  if (providedHash.length !== calculatedHash.length || !crypto.timingSafeEqual(providedHash, calculatedHash)) return null;

  let user = null;
  try { user = JSON.parse(params.get("user") || "null"); } catch { return null; }
  if (!user || !Number.isSafeInteger(user.id)) return null;
  return { id: user.id, first_name: String(user.first_name || "").slice(0, 64), username: String(user.username || "").slice(0, 64), language_code: String(user.language_code || "").slice(0, 12) };
}

app.post("/api/telegram/auth", (req, res) => {
  res.set("Cache-Control", "no-store");
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) return res.status(503).json({ ok: false, code: "TELEGRAM_NOT_CONFIGURED", message: "Telegram authentication is not configured yet." });
  const user = validateTelegramInitData(req.body?.initData, botToken);
  if (!user) return res.status(401).json({ ok: false, code: "INVALID_TELEGRAM_INIT_DATA", message: "Telegram session is invalid or expired." });
  res.json({ ok: true, user });
});

const telegramNotificationTimes = new Map();
app.post("/api/telegram/subscribe", (req, res) => {
  res.set("Cache-Control", "no-store");
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) return res.status(503).json({ ok: false, code: "TELEGRAM_NOT_CONFIGURED", message: "Telegram bot is not configured." });
  const user = validateTelegramInitData(req.body?.initData, botToken);
  if (!user) return res.status(401).json({ ok: false, code: "INVALID_TELEGRAM_INIT_DATA", message: "Telegram session is invalid or expired." });
  const enabled = req.body?.enabled === true;
  const buy = req.body?.buy === true;
  const sell = req.body?.sell === true;
  if (enabled && !buy && !sell) {
    // Clear any previous preference before rejecting an empty direction set.
    // Otherwise an old BUY/SELL subscription could remain active unexpectedly.
    telegramSubscribers.delete(user.id);
    return res.status(400).json({ ok: false, code: "NO_DIRECTIONS", message: "Выбери BUY или SELL." });
  }
  if (enabled) telegramSubscribers.set(user.id, { buy, sell, updatedAt: Date.now() });
  else telegramSubscribers.delete(user.id);
  res.json({ ok: true, enabled, subscribers: telegramSubscribers.size, persistent: false });
});

app.post("/api/telegram/notify", async (req, res) => {
  res.set("Cache-Control", "no-store");
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) return res.status(503).json({ ok: false, code: "TELEGRAM_NOT_CONFIGURED", message: "Telegram bot is not configured." });
  const user = validateTelegramInitData(req.body?.initData, botToken);
  if (!user) return res.status(401).json({ ok: false, code: "INVALID_TELEGRAM_INIT_DATA", message: "Telegram session is invalid or expired." });

  const symbol = String(req.body?.symbol || "").trim().toUpperCase();
  const direction = req.body?.direction;
  const price = Number(req.body?.price);
  const expiresAt = Number(req.body?.expiresAt);
  const otc = req.body?.otc === true;
  if (!SYMBOL_PATTERN.test(symbol) || (direction !== "UP" && direction !== "DOWN") ||
      !Number.isFinite(price) || price <= 0 ||
      !Number.isFinite(expiresAt) || expiresAt < Date.now() - 60000 || expiresAt > Date.now() + 360000) {
    return res.status(400).json({ ok: false, code: "INVALID_SIGNAL", message: "Signal payload is invalid or expired." });
  }

  const now = Date.now();
  const previous = telegramNotificationTimes.get(user.id) || [];
  const recent = previous.filter(time => now - time < 60000);
  if (recent.length >= 6) return res.status(429).json({ ok: false, code: "RATE_LIMITED", message: "Слишком много уведомлений. Попробуй через минуту." });

  try {
    await telegramBot.sendSignalNotification(user.id, { symbol, otc, direction, price, expiresAt });
    recent.push(now);
    telegramNotificationTimes.set(user.id, recent);
    if (telegramNotificationTimes.size > 2000) {
      for (const [id, times] of telegramNotificationTimes) {
        if (!times.some(time => now - time < 60000)) telegramNotificationTimes.delete(id);
      }
    }
    return res.json({ ok: true, sent: true });
  } catch (error) {
    const message = String(error?.message || "");
    if (/chat not found|bot can't initiate conversation|user is deactivated/i.test(message)) {
      return res.status(409).json({ ok: false, code: "BOT_NOT_STARTED", message: "Сначала открой чат с ботом и нажми /start." });
    }
    console.warn("[TELEGRAM] signal notification failed:", message);
    return res.status(502).json({ ok: false, code: "TELEGRAM_SEND_FAILED", message: "Telegram не принял уведомление. Попробуй позже." });
  }
});

async function deliverBackgroundSignal(signal) {
  const side = signal.direction === "UP" ? "BUY" : "SELL";
  const recipients = [...telegramSubscribers.entries()].filter(([, prefs]) => side === "BUY" ? prefs.buy : prefs.sell);
  if (!recipients.length) return;
  console.log("[SCANNER] qualified background signal", signal.symbol, side, signal.accuracy.samples, signal.accuracy.accuracy.toFixed(1) + "%");
  const results = await Promise.allSettled(recipients.map(([chatId]) => telegramBot.sendSignalNotification(chatId, signal)));
  results.forEach((result, index) => {
    if (result.status === "rejected") console.warn("[SCANNER] Telegram delivery failed for subscriber", recipients[index][0], result.reason?.message || "unknown error");
  });
}

app.get("/api/markets", (_req, res) => {
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Cache-Control", "no-store");
  const now = Date.now();
  const freshnessThresholdMs = 120000;
  const markets = [...marketHistory.entries()].map(([key, rows]) => {
    const last = rows[rows.length - 1];
    const [symbol, otc] = key.split("|");
    const lastTickAt = last?.timestamp
      ? (Number(last.timestamp) < 1e12 ? Number(last.timestamp) * 1000 : Number(last.timestamp))
      : null;
    const lastTickAgeMs = lastTickAt == null ? null : Math.max(0, now - lastTickAt);
    const quoteSource = last?.source || (UPSTREAM_URL ? "Configured upstream · source not verified" : "Unknown source");
    const sourceLower = String(quoteSource).toLowerCase();
    const isDelayedReference = sourceLower.includes("exchangerate.dev");
    const allowedAgeMs = isDelayedReference ? 30 * 60 * 1000 : freshnessThresholdMs;
    const fresh = lastTickAgeMs != null && lastTickAgeMs <= allowedAgeMs && last?.providerStale !== true;
    return {
      symbol: symbol + (otc === "true" ? "-OTC" : ""),
      baseSymbol: symbol,
      otc: otc === "true",
      ticks: rows.length,
      lastPrice: last?.price ?? null,
      lastTimestamp: last?.timestamp ?? null,
      lastTickAt,
      lastTickAgeMs,
      receivedAt: last?.receivedAt ?? null,
      marketSession: last?.marketSession ?? null,
      providerStale: last?.providerStale === true,
      fresh,
      quoteState: !fresh ? "STALE" : isDelayedReference ? "DELAYED_REFERENCE" : sourceLower.includes("yahoo") ? "FRESH_REFERENCE" : "FRESH_UPSTREAM_UNVERIFIED",
      quoteSource
    };
  }).sort((a, b) => a.symbol.localeCompare(b.symbol));
  const freshMarkets = markets.filter(market => market.fresh).length;
  res.json({
    source: "Mixed sources; external reference prices are not Binarium quotes",
    observedOnly: true,
    freshnessThresholdMs,
    count: markets.length,
    freshMarkets,
    staleMarkets: markets.length - freshMarkets,
    markets
  });
});

app.get("/api/reference-quotes", (_req, res) => {
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Cache-Control", "no-store");
  const quotes = [...marketHistory.values()].map(rows => rows[rows.length - 1]).filter(Boolean)
    .filter(row => String(row.source || "").toLowerCase().includes("exchangerate.dev") || String(row.source || "").toLowerCase().includes("yahoo finance"))
    .map(row => ({
      symbol: row.symbol,
      price: row.price,
      timestamp: row.timestamp,
      receivedAt: row.receivedAt || null,
      source: row.source,
      sourceType: row.sourceType || "unofficial-reference",
      delayMinutes: row.delayMinutes || null,
      marketSession: row.marketSession || null,
      providerStale: row.providerStale === true,
      officialBinarium: false,
      otc: false
    })).sort((a, b) => a.symbol.localeCompare(b.symbol));
  res.json({
    ok: true,
    source: "External indicative reference data only",
    officialBinarium: false,
    useForTrading: false,
    fx: { provider: "Exchangerate.dev", plan: "free", expectedDelayMinutes: 15, state: fxReferenceFeedState, lastUpdateAt: fxReferenceLastUpdateAt, lastError: fxReferenceLastError, attribution: "https://exchangerate.dev" },
    crypto: { provider: "Yahoo Finance", state: cryptoReferenceFeedState, lastUpdateAt: cryptoReferenceLastUpdateAt, lastError: cryptoReferenceLastError },
    quotes
  });
});

app.get("/api/health", (_req, res) => {
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Cache-Control", "no-store");
  res.json({ ok: true, service: "binarium-market-gateway", ...status(), timestamp: Date.now() });
});


const NEWS_FEEDS = [
  {name:"Federal Reserve",currency:"USD",url:"https://www.federalreserve.gov/feeds/press_all.xml"},
  {name:"European Central Bank",currency:"EUR",url:"https://www.ecb.europa.eu/rss/press.html"},
  {name:"Bank of England",currency:"GBP",url:"https://www.bankofengland.co.uk/rss/news"},
  {name:"Bank of Japan",currency:"JPY",url:"https://www.boj.or.jp/en/rss/whatsnew.xml"},
  {name:"Bank of Canada",currency:"CAD",url:"https://www.bankofcanada.ca/content_type/press-releases/feed/"},
  {name:"Reserve Bank of Australia",currency:"AUD",url:"https://www.rba.gov.au/rss/rss-cb-media-releases.xml"}
];
let newsCache = { at: 0, items: [] };
function xmlText(value) {
  return String(value || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/\s+/g, " ").trim();
}
function tagValue(block, tag) {
  const match = block.match(new RegExp("<(?:[a-z0-9_-]+:)?" + tag + "\\b[^>]*>([\\s\\S]*?)<\\/(?:[a-z0-9_-]+:)?" + tag + ">", "i"));
  return match ? xmlText(match[1]) : "";
}
function parseFeed(xml, feed) {
  const blocks = [...xml.matchAll(/<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map(m => m[2]);
  return blocks.map(block => {
    const title = tagValue(block, "title");
    const linkTag = block.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*\/?>/i);
    const link = linkTag ? linkTag[1] : tagValue(block, "link");
    const date = tagValue(block, "pubDate") || tagValue(block, "published") || tagValue(block, "updated") || tagValue(block, "date");
    const description = tagValue(block, "description") || tagValue(block, "summary") || tagValue(block, "content");
    if (!title || !link) return null;
    const time = Date.parse(date) || 0;
    const text = (title + " " + description).toLowerCase();
    const category = /inflation|cpi|ppi|price index/.test(text) ? "Инфляция" :
      /employment|jobs|payroll|unemployment|wage/.test(text) ? "Занятость" :
      /rate|monetary policy|interest|central bank|fomc|policy/.test(text) ? "Центральные банки" : "Экономика";
    return { title, link, date: time ? new Date(time).toISOString() : null, description: description.slice(0, 420), source: feed.name, currency: feed.currency, category };
  }).filter(Boolean);
}
app.get("/api/news", async (_req, res) => {
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Cache-Control", "public, max-age=120");
  if (Date.now() - newsCache.at < 180000 && newsCache.items.length) return res.json({ ok: true, cached: true, items: newsCache.items });
  const results = await Promise.allSettled(NEWS_FEEDS.map(async feed => {
    const response = await fetch(feed.url, { headers: { "User-Agent": "Binarium-News-Aggregator/1.0", "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml" }, signal: AbortSignal.timeout(9000) });
    if (!response.ok) throw new Error("HTTP " + response.status);
    const xml = await response.text();
    return parseFeed(xml, feed);
  }));
  const items = results.flatMap(r => r.status === "fulfilled" ? r.value : []).sort((a,b) => (Date.parse(b.date || "") || 0) - (Date.parse(a.date || "") || 0)).slice(0, 80);
  if (items.length) newsCache = { at: Date.now(), items };
  res.json({ ok: items.length > 0, cached: false, items, failedSources: results.filter(r => r.status === "rejected").length, updatedAt: new Date().toISOString() });
});


app.get("/api/scanner/status", (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ ok: true, enabled: BACKGROUND_SCANNER_ENABLED, quotesVerified: BINARIUM_QUOTES_VERIFIED, reason: BACKGROUND_SCANNER_ENABLED ? null : "Фоновая выдача сигналов закрыта до подтверждения официального источника котировок.", ...backgroundScanner.snapshot() });
});

let calendarCache = { at: 0, events: [] };
app.get("/api/calendar", async (_req, res) => {
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Cache-Control", "public, max-age=120");
  if (Date.now() - calendarCache.at < 180000 && calendarCache.events.length) return res.json({ ok: true, cached: true, events: calendarCache.events });
  try {
    const response = await fetch("https://nfs.faireconomy.media/ff_calendar_thisweek.json", {
      headers: { "User-Agent": "Binarium-Economic-Calendar/1.0", "Accept": "application/json" },
      signal: AbortSignal.timeout(9000)
    });
    if (!response.ok) throw new Error("Calendar source HTTP " + response.status);
    const raw = await response.json();
    const events = (Array.isArray(raw) ? raw : []).map(e => ({
      title: String(e.title || ""),
      currency: String(e.country || ""),
      date: e.date || null,
      impact: String(e.impact || "Low"),
      forecast: String(e.forecast || ""),
      previous: String(e.previous || ""),
      actual: String(e.actual || "")
    })).filter(e => e.title && e.date).sort((a,b) => Date.parse(a.date)-Date.parse(b.date));
    calendarCache = { at: Date.now(), events };
    res.json({ ok: true, cached: false, events, updatedAt: new Date().toISOString() });
  } catch (error) {
    if (calendarCache.events.length) return res.json({ ok: true, cached: true, stale: true, events: calendarCache.events });
    res.status(502).json({ ok: false, message: error.message, events: [] });
  }
});

const wss = new WebSocket.Server({ server, path: "/ws/market", maxPayload: 16 * 1024 });
// Keep browser connections alive through idle periods and detect half-open sockets.
const browserHeartbeat = setInterval(() => {
  for (const client of clients) {
    if (client.isAlive === false) {
      console.warn("[WS] terminating stale browser connection");
      client.terminate();
      continue;
    }
    client.isAlive = false;
    if (client.readyState === WebSocket.OPEN) client.ping();
  }
}, 25000);

wss.on("connection", (client, request) => {
  console.log("[WS] browser connected", request.socket.remoteAddress || "unknown");
  client.isAlive = true;
  client.on("pong", () => { client.isAlive = true; });
  client.on("error", (error) => console.warn("[WS] browser socket error", error.message));
  clients.add(client);
  sendJson(client, status());

  client.on("message", (raw) => {
    let message;
    try {
      message = JSON.parse(raw.toString());
    } catch {
      sendJson(client, { type: "error", code: "INVALID_JSON", message: "Expected a JSON message." });
      return;
    }

    if (message.type === "subscribe") {
      const sub = validSubscription(message);
      if (!sub) {
        sendJson(client, { type: "error", code: "INVALID_SUBSCRIPTION", message: "Unsupported symbol or interval." });
        return;
      }
      subscriptions.set(client, [sub]);
      retainedSubscriptions = [sub];
      console.log("[WS] subscription requested", sub);
      if (!upstream || upstream.readyState === WebSocket.CLOSED) connectUpstream();
      else if (upstreamState === "connected") sendUpstreamSubscription(sub);
      sendMarketHistory(client, sub);
      sendJson(client, { type: "subscription", ...sub, accepted: true });
      return;
    }

    if (message.type === "subscribe_many") {
      const requested = Array.isArray(message.subscriptions) ? message.subscriptions.slice(0, 250) : [];
      const list = requested.map(validSubscription).filter(Boolean);
      if (!list.length) {
        sendJson(client, { type: "error", code: "INVALID_SUBSCRIPTION", message: "No valid market subscriptions supplied." });
        return;
      }
      subscriptions.set(client, list);
      retainedSubscriptions = list;
      console.log("[WS] multi-subscription requested", list);
      if (!upstream || upstream.readyState === WebSocket.CLOSED) connectUpstream();
      else if (upstreamState === "connected") list.forEach(sendUpstreamSubscription);
      for (const sub of list) sendMarketHistory(client, sub);
      sendJson(client, { type: "subscription", accepted: true, count: list.length });
      return;
    }

    if (message.type === "unsubscribe") {
      subscriptions.delete(client);
      sendJson(client, { type: "subscription", accepted: false });
      return;
    }

    sendJson(client, { type: "error", code: "UNKNOWN_MESSAGE", message: "Supported messages: subscribe, unsubscribe." });
  });

  client.on("close", (code, reason) => {
    console.log("[WS] browser disconnected", code, reason.toString());
    clients.delete(client);
    subscriptions.delete(client);
    // Do not tear down the broker market feed when the last browser tab closes.
    // The server keeps it warm and reconnects on upstream interruptions.
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log("Binarium server listening on port " + PORT);
  console.log("[SCANNER] background scanner", BACKGROUND_SCANNER_ENABLED ? "enabled · verified quote source" : "locked · quote source not verified");
  connectUpstream();
});

process.on("SIGTERM", () => {
  clearInterval(browserHeartbeat);
  clearInterval(upstreamWatchdog);
  clearInterval(marketHistoryCleanup);
  clearInterval(referencePollTimer);
  manuallyClosing = true;
  clearTimeout(reconnectTimer);
  if (upstream) upstream.close();
  for (const client of clients) client.close(1001, "Server shutting down");
  server.close(() => process.exit(0));
});

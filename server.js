"use strict";

const http = require("node:http");
const path = require("node:path");
const express = require("express");
const WebSocket = require("ws");

const PORT = Number(process.env.PORT) || 3000;
const UPSTREAM_URL = process.env.BINODEX_MARKET_WS_URL ||
  "wss://api-coins.binodex.app/market/?EIO=4&transport=websocket";
const ALLOWED_INTERVALS = new Set(["5s", "10s", "15s", "30s", "45s", "1m", "5m", "15m", "30m", "1h"]);
const SYMBOL_PATTERN = /^[A-Z0-9._-]{3,24}\/?[A-Z0-9._-]{0,12}(-OTC)?$/;

const app = express();
app.disable("x-powered-by");
app.use(express.static(path.join(__dirname), { extensions: ["html"] }));

const server = http.createServer(app);
const clients = new Set();
const subscriptions = new Map();
let upstream = null;
let upstreamState = "disconnected";
let reconnectTimer = null;
let reconnectDelay = 1000;
let manuallyClosing = false;

function sendJson(socket, payload) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(payload));
}

function status() {
  return {
    type: "status",
    source: "binodex-market-ws",
    state: upstreamState,
    connectedClients: clients.size,
    activeSubscriptions: subscriptions.size,
    execution: "disabled"
  };
}

function broadcast(payload) {
  const message = JSON.stringify(payload);
  for (const client of clients) {
    if (client.readyState === WebSocket.OPEN) client.send(message);
  }
}

function desiredSubscriptions() {
  const unique = new Map();
  for (const entry of subscriptions.values()) {
    const list = Array.isArray(entry) ? entry : [entry];
    for (const sub of list) unique.set([sub.symbol, sub.interval, sub.otc].join("|"), sub);
  }
  return [...unique.values()];
}

function sendUpstreamSubscription(sub) {
  if (!upstream || upstream.readyState !== WebSocket.OPEN || upstreamState !== "connected") return;
  const packet = "42/graphic," + JSON.stringify(["graphic", {
    method: "SUBSCRIBE",
    symbol: sub.symbol,
    interval: sub.interval,
    otc: sub.otc
  }]);
  upstream.send(packet);
}

function subscribeAll() {
  for (const sub of desiredSubscriptions()) sendUpstreamSubscription(sub);
}

function scheduleReconnect() {
  if (manuallyClosing || reconnectTimer || clients.size === 0) return;
  upstreamState = "reconnecting";
  broadcast(status());
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectUpstream();
  }, reconnectDelay);
  reconnectDelay = Math.min(reconnectDelay * 2, 30000);
}

function connectUpstream() {
  if (upstream && (upstream.readyState === WebSocket.OPEN || upstream.readyState === WebSocket.CONNECTING)) return;
  upstreamState = "connecting";
  broadcast(status());

  let socket;
  try {
    socket = new WebSocket(UPSTREAM_URL, {
      handshakeTimeout: 12000,
      perMessageDeflate: false,
      headers: { "User-Agent": "BinoDex-Market-Gateway/1.0" }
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

    // Engine.IO open packet. Socket.IO namespace join follows the transport handshake.
    if (packet.startsWith("0")) {
      console.log("[UPSTREAM] Engine.IO handshake received");
      if (socket.readyState === WebSocket.OPEN) socket.send("40/graphic,");
      return;
    }
    // Engine.IO ping/pong.
    if (packet === "2") {
      if (socket.readyState === WebSocket.OPEN) socket.send("3");
      return;
    }
    if (packet.startsWith("40/graphic")) {
      namespaceJoined = true;
      console.log("[UPSTREAM] /graphic namespace connected");
      upstreamState = "connected";
      reconnectDelay = 1000;
      broadcast(status());
      subscribeAll();
      return;
    }
    if (packet.startsWith("41")) {
      upstreamState = "disconnected";
      broadcast({ ...status(), message: "Upstream namespace closed." });
      return;
    }
    if (packet.startsWith("42/graphic,")) {
      const encoded = packet.slice("42/graphic,".length);
      try {
        const event = JSON.parse(encoded);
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
      broadcast({ type: "upstream-raw", packet, receivedAt: Date.now() });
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
    upstreamState = "disconnected";
    broadcast({ ...status(), closeCode: code, reason: reason.toString() });
    if (namespaceJoined || clients.size > 0) scheduleReconnect();
  });
}

function validSubscription(message) {
  if (!message || typeof message !== "object") return null;
  const symbol = String(message.symbol || "").trim().toUpperCase();
  const interval = String(message.interval || "1m").trim();
  const otc = message.otc === true;
  if (!SYMBOL_PATTERN.test(symbol) || !ALLOWED_INTERVALS.has(interval)) return null;
  return { symbol, interval, otc };
}

app.get("/api/health", (_req, res) => {
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Cache-Control", "no-store");
  res.json({ ok: true, service: "binodex-market-gateway", ...status(), timestamp: Date.now() });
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
      console.log("[WS] subscription requested", sub);
      if (!upstream || upstream.readyState === WebSocket.CLOSED) connectUpstream();
      else if (upstreamState === "connected") sendUpstreamSubscription(sub);
      sendJson(client, { type: "subscription", ...sub, accepted: true });
      return;
    }

    if (message.type === "subscribe_many") {
      const requested = Array.isArray(message.subscriptions) ? message.subscriptions.slice(0, 20) : [];
      const list = requested.map(validSubscription).filter(Boolean);
      if (!list.length) {
        sendJson(client, { type: "error", code: "INVALID_SUBSCRIPTION", message: "No valid market subscriptions supplied." });
        return;
      }
      subscriptions.set(client, list);
      console.log("[WS] multi-subscription requested", list);
      if (!upstream || upstream.readyState === WebSocket.CLOSED) connectUpstream();
      else if (upstreamState === "connected") list.forEach(sendUpstreamSubscription);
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
    if (clients.size === 0) {
      manuallyClosing = true;
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
      if (upstream) upstream.close();
      upstream = null;
      upstreamState = "disconnected";
      manuallyClosing = false;
    }
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log("BinoDex server listening on port " + PORT);
});

process.on("SIGTERM", () => {
  clearInterval(browserHeartbeat);
  manuallyClosing = true;
  clearTimeout(reconnectTimer);
  if (upstream) upstream.close();
  for (const client of clients) client.close(1001, "Server shutting down");
  server.close(() => process.exit(0));
});

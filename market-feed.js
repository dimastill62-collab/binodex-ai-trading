"use strict";

(() => {
  const $ = (id) => document.getElementById(id);
  const state = $("feedState");
  if (!state) return;

  let socket = null;
  let eventCount = 0;
  let lastLog = "Диагностика рыночного потока появится здесь.";
  let reconnectTimer = null;
  let reconnectDelay = 1500;
  let reconnectScheduled = false;
  let userDisconnected = false;
  let gatewayReadyPromise = null;
  // The Node gateway serves this Mini App and the market API from the same
  // Render service. Keep one canonical origin; the old server hostname is retired.
  const gatewayOrigins = [window.location.origin];
  let activeGatewayOrigin = gatewayOrigins[0];
  const gatewayUrlFor = origin => {
    const url = new URL("/ws/market", origin);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    return url.toString();
  };

  async function ensureGatewayReady() {
    if (gatewayReadyPromise) return gatewayReadyPromise;
    gatewayReadyPromise = (async () => {
      const deadline = Date.now() + 65000;
      let lastError = "Сервер запускается на Render...";
      while (Date.now() < deadline) {
        for (const origin of gatewayOrigins) {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 8000);
          try {
            const response = await fetch(origin + "/api/health?t=" + Date.now(), {
              cache: "no-store", signal: controller.signal
            });
            if (response.ok) {
              const health = await response.json();
              if (health && health.ok) {
                activeGatewayOrigin = origin;
                return health;
              }
              lastError = "Сервер отвечает, но ещё не готов.";
            } else {
              lastError = origin + " ответил HTTP " + response.status;
            }
          } catch (error) {
            lastError = error.name === "AbortError" ? "Ожидание запуска сервера..." : error.message;
          } finally { clearTimeout(timeout); }
        }
        await new Promise(resolve => setTimeout(resolve, 1500));
      }
      throw new Error("Шлюз не запустился за 65 секунд. " + lastError);
    })().finally(() => { gatewayReadyPromise = null; });
    return gatewayReadyPromise;
  }

  // Wake the free Render instance as soon as the terminal page is opened.
  ensureGatewayReady().catch(() => {});

  function scheduleReconnect(reason) {
    if (userDisconnected || reconnectScheduled) return;
    reconnectScheduled = true;
    const delay = reconnectDelay;
    setStatus("reconnecting", reason + " Повторное подключение через " + Math.ceil(delay / 1000) + " сек.");
    reconnectTimer = setTimeout(() => {
      reconnectScheduled = false;
      reconnectTimer = null;
      connect();
    }, delay);
    reconnectDelay = Math.min(reconnectDelay * 2, 30000);
  }

  function setStatus(label, message) {
    state.textContent = label.toUpperCase();
    $("feedMessage").textContent = message;
  }

  function log(value) {
    lastLog = typeof value === "string" ? value : JSON.stringify(value, null, 2);
    $("feedLog").textContent = lastLog.slice(0, 5000);
  }

  function buildSubscription() {
    const interval = $("feedInterval").value;
    const otc = $("feedOtc").checked;
    const forex = ["EUR/USD","GBP/USD","AUD/USD","NZD/USD","USD/JPY","USD/CHF","USD/CAD","EUR/GBP","EUR/JPY","EUR/CHF","EUR/CAD","EUR/AUD","EUR/NZD","GBP/JPY","GBP/CHF","GBP/CAD","GBP/AUD","GBP/NZD","AUD/JPY","AUD/CHF","AUD/CAD","AUD/NZD","CAD/JPY","CAD/CHF","NZD/JPY","NZD/CHF","NZD/CAD","CHF/JPY","USD/SGD","USD/THB","USD/TRY","USD/ZAR","USD/MXN"];
    const assets = ["BTC","ETH","SOL","BNB","XRP","ZEC","DOGE","ADA","HYPE","LINK","TON","AVAX","SUI","NEAR","INJ","AIGENSYN","LTC","PIEVERSE","PLAY","SAGA","SKYAI","DOT","KITE","TRUTH","SAHARA","XLM","PUMP","AAVE","ENA","PAXG","TAO","TIA","FIL","TRX","WLD","UNI","ONDO","VVV","B","SIREN","UB","Q","1000PEPE","1000SHIB","NVDA","AAPL","GOOGL","TSLA","MSFT","AMZN","META","PLTR","MSTR","AMD","AVGO","TSM","CRCL","INTC","MU","EWJ","HOOD","BABA","EWY","QCOM","COIN","QQQ","SPY","XAU","XAG","COPPER","XPT","CL","NATGAS","BZ","XPD","SPX","NDX","DJI","COMP","RUT","SOX","OEX","DJT","DJU"];
    const subscriptions = $("feedAll")?.checked
      ? forex.map(symbol => ({ symbol, interval, otc: false }))
      : [{ symbol: $("feedSymbol").value, interval, otc: false }];
    if (otc) subscriptions.push(...forex.map(symbol => ({ symbol, interval, otc: true })));
    subscriptions.push(...assets.map(symbol => ({ symbol, interval, otc: true })));
    return { type: "subscribe_many", subscriptions, selected: { symbol: $("feedSymbol").value, interval, otc } };
  }

  function sendSubscription() {
    if (socket && socket.readyState === WebSocket.OPEN) {
      const message = buildSubscription();
      socket.send(JSON.stringify(message));
      log({ sent: message, at: new Date().toISOString() });
    }
  }

  function setButtons(connected) {
    $("feedConnect").disabled = connected;
    $("feedDisconnect").disabled = !connected;
  }

  setStatus("disconnected", "Модуль загружен. Рыночный WebSocket ещё не подключён.");
  log("Модуль market-feed.js загружен (build 20261220-8, resilient reconnect).");

  async function connect() {
    if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) return;
    userDisconnected = false;
    clearTimeout(reconnectTimer);
    if (!("WebSocket" in window)) {
      setStatus("unsupported", "Браузер не поддерживает WebSocket.");
      return;
    }
    setButtons(true);
    setStatus("warming", "Проверяю готовность сервера Render...");
    log("Проверяю /api/health перед открытием WebSocket.");
    try { await ensureGatewayReady(); }
    catch (error) {
      setStatus("error", error.message);
      log(error.message);
      setButtons(false);
      scheduleReconnect("Шлюз пока недоступен.");
      return;
    }
    if (userDisconnected) return;
    const gatewayUrl = gatewayUrlFor(activeGatewayOrigin);
    log("Сервер готов. Открываю WebSocket: " + gatewayUrl);
    try { socket = new WebSocket(gatewayUrl); } catch (error) { setButtons(false); setStatus("error", "Ошибка создания WebSocket: " + error.message); log(error.stack || error.message); return; }
    setStatus("connecting", "Подключение к серверному шлюзу...");
    setButtons(true);

    const connectStarted = Date.now();
    const connectWatchdog = setTimeout(() => { if (socket && socket.readyState === WebSocket.CONNECTING) { setStatus("timeout", "Сервер не ответил за 12 секунд. Перезапускаю подключение."); log("Тайм-аут подключения к шлюзу; закрываю зависший сокет."); try { socket.close(4000, "Connection timeout"); } catch {} } }, 12000);
    socket.addEventListener("open", () => {
      clearTimeout(connectWatchdog);
      const message = buildSubscription();
      socket.send(JSON.stringify(message));
      reconnectDelay = 1500;
      reconnectScheduled = false;
      setStatus("connected", "Соединение с серверным шлюзом установлено; ожидается поток котировок.");
      log({ sent: message, at: new Date().toISOString() });
    });

    socket.addEventListener("message", (event) => {
      let data;
      try { data = JSON.parse(event.data); } catch { data = { type: "raw", data: event.data }; }
      if (data.type === "upstream-event" || data.type === "upstream-raw") {
        eventCount += 1;
        $("feedEventCount").textContent = String(eventCount);
      }
      if (data.type === "status") {
        setStatus(data.state || "unknown", "Источник: " + (data.source || "gateway") + " · состояние: " + (data.state || "unknown"));
        window.dispatchEvent(new CustomEvent("binarium:feedstatus", { detail: data }));
      } else if (data.type === "upstream-history" && Array.isArray(data.events)) {
        window.dispatchEvent(new CustomEvent("binarium:history", { detail: { events: data.events, symbol: data.symbol, otc: data.otc } }));
        setStatus("receiving", "История котировок загружена из серверного кэша.");
      } else if (data.type === "error") {
        setStatus("error", data.message || "Ошибка шлюза");
      } else if (data.type === "upstream-event" || data.type === "upstream-raw") {
        setStatus("receiving", "Получено событие upstream. Котировки передаются в терминал.");
        if (data.type === "upstream-event") {
          if (data.namespace === "/reference") window.dispatchEvent(new CustomEvent("binarium:reference-tick", { detail: data }));
          else window.dispatchEvent(new CustomEvent("binarium:tick", { detail: data }));
        }
      }
      log(data);
    });

    socket.addEventListener("error", () => {
      setStatus("error", "Не удалось подключиться. Проверьте, что сайт обслуживается Node.js сервером.");
      log("WebSocket connection error");
    });

    socket.addEventListener("close", (event) => {
      clearTimeout(connectWatchdog);
      setButtons(false);
      socket = null;
      if (!userDisconnected) {
        setStatus("reconnecting", "Соединение прервано (код " + event.code + "). Повторное подключение...");
        log("WebSocket закрыт неожиданно. Автоповтор через " + Math.round(reconnectDelay / 1000) + " сек.");
        scheduleReconnect("Соединение прервано (код " + event.code + ").");
      } else {
        setStatus("disconnected", "Отключено пользователем.");
      }
    });
  }

  function disconnect() {
    userDisconnected = true;
    clearTimeout(reconnectTimer);
    if (socket) socket.close(1000, "User disconnected");
    socket = null;
    setButtons(false);
    setStatus("disconnected", "Отключено пользователем.");
  }

  $("feedConnect").addEventListener("click", connect);
  $("feedDisconnect").addEventListener("click", disconnect);
  ["feedSymbol", "feedInterval", "feedOtc", "feedAll"].forEach((id) => $(id).addEventListener("change", sendSubscription));

  // Start collecting live market data automatically when the terminal loads.
  connect();
})();

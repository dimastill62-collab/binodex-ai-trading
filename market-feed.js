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
  let userDisconnected = false;

  function setStatus(label, message) {
    state.textContent = label.toUpperCase();
    $("feedMessage").textContent = message;
  }

  function log(value) {
    lastLog = typeof value === "string" ? value : JSON.stringify(value, null, 2);
    $("feedLog").textContent = lastLog.slice(0, 5000);
  }

  function setButtons(connected) {
    $("feedConnect").disabled = connected;
    $("feedDisconnect").disabled = !connected;
  }

  setStatus("ready", "Модуль подключения загружен. Нажмите «Подключить WS».");
  log("Модуль market-feed.js загружен (build 20261220-2).");

  function connect() {
    if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) return;
    userDisconnected = false;
    clearTimeout(reconnectTimer);
    if (!("WebSocket" in window)) {
      setStatus("unsupported", "Браузер не поддерживает WebSocket.");
      return;
    }

    // The static-site URL has no WebSocket server. Always connect to the dedicated Node.js gateway.
    const gatewayUrl = "wss://binodex-ai-trading-server.onrender.com/ws/market";
    log("Открываю соединение: " + gatewayUrl);
    try { socket = new WebSocket(gatewayUrl); } catch (error) { setButtons(false); setStatus("error", "Ошибка создания WebSocket: " + error.message); log(error.stack || error.message); return; }
    setStatus("connecting", "Подключение к серверному шлюзу...");
    setButtons(true);

    const connectStarted = Date.now();
    const connectWatchdog = setTimeout(() => { if (socket && socket.readyState === WebSocket.CONNECTING) { setStatus("timeout", "Сервер не ответил за 12 секунд. Проверьте доступность Render."); log("Тайм-аут подключения к шлюзу."); setButtons(false); } }, 12000);
    socket.addEventListener("open", () => {
      clearTimeout(connectWatchdog);
      const message = {
        type: "subscribe",
        symbol: $("feedSymbol").value,
        interval: $("feedInterval").value,
        otc: $("feedOtc").checked
      };
      socket.send(JSON.stringify(message));
      reconnectDelay = 1500;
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
      } else if (data.type === "error") {
        setStatus("error", data.message || "Ошибка шлюза");
      } else if (data.type === "upstream-event" || data.type === "upstream-raw") {
        setStatus("receiving", "Получено событие upstream. Формат данных ещё проверяется.");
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
        reconnectTimer = setTimeout(connect, reconnectDelay);
        reconnectDelay = Math.min(reconnectDelay * 2, 30000);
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
  $("feedSymbol").addEventListener("change", () => {
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({
        type: "subscribe",
        symbol: $("feedSymbol").value,
        interval: $("feedInterval").value,
        otc: $("feedOtc").checked
      }));
    }
  });
  ["feedInterval", "feedOtc"].forEach((id) => $(id).addEventListener("change", () => {
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({
        type: "subscribe",
        symbol: $("feedSymbol").value,
        interval: $("feedInterval").value,
        otc: $("feedOtc").checked
      }));
    }
  }));
})();

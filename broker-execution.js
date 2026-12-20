"use strict";
(() => {
  const URL = "wss://ws.binodex.app/?client=WEB_DESKTOP&product=binary";
  let socket = null;
  let state = "disconnected";
  const pending = new Map();
  const trades = new Map();
  let authResolve = null;
  let authReject = null;
  let authTimer = null;
  const emit = (name, detail) => window.dispatchEvent(new CustomEvent("binodex:" + name, { detail }));
  const setState = (next, message) => { state = next; emit("brokerstatus", { state, message: message || next }); };
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => { const r = Math.random()*16|0; return (c==="x"?r:(r&3|8)).toString(16); }));
  const asObject = value => {
    if (typeof value === "string") { try { return JSON.parse(value); } catch { return null; } }
    return value && typeof value === "object" ? value : null;
  };
  function markAuthenticated(source) {
    if (state === "connected") return;
    clearTimeout(authTimer);
    setState("connected", "Демо-сессия подтверждена сообщением брокера: " + source + ".");
    emit("brokerconnected", { url: URL, confirmedBy: source });
    if (authResolve) authResolve({ state: "connected", confirmedBy: source });
    authResolve = null;
    authReject = null;
  }
  function processMessage(message) {
    const msg = asObject(message);
    if (!msg) return;
    if (msg.type === "ping") { if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({type:"pong"})); return; }
    if (msg.type === "pong") return;
    if (msg.action === "open_trade_result") {
      const item = pending.get(msg.reqId);
      if (!msg.ok || !msg.data) {
        const error = new Error(msg.error || msg.message || "Брокер отклонил открытие сделки.");
        if (item) { clearTimeout(item.timer); pending.delete(msg.reqId); item.reject(error); }
        emit("brokererror", { message: error.message, reqId: msg.reqId });
        return;
      }
      const trade = msg.data;
      if (trade.isDemo !== true || trade.tradeStatus !== "OPENED" || !trade.id) {
        const error = new Error("Ответ брокера не подтвердил открытие DEMO-сделки.");
        if (item) { clearTimeout(item.timer); pending.delete(msg.reqId); item.reject(error); }
        emit("brokererror", { message: error.message, reqId: msg.reqId });
        return;
      }
      markAuthenticated("open_trade_result · DEMO");
      trades.set(trade.id, trade);
      if (item) { clearTimeout(item.timer); pending.delete(msg.reqId); item.resolve({ reqId: msg.reqId, trade }); }
      emit("brokertradeopened", { reqId: msg.reqId, trade });
      return;
    }
    if (msg.action === "multi" && Array.isArray(msg.data)) {
      for (const entry of msg.data) processMessage(entry);
      return;
    }
    if (msg.action === "balance_update" && msg.data) {
      const demo = msg.data.demo;
      if (demo && typeof demo === "object" && (demo.total != null || demo.available != null)) {
        markAuthenticated("balance_update · DEMO");
      }
      emit("brokerbalance", msg.data);
      return;
    }
    if (msg.action === "event" && Array.isArray(msg.events)) {
      for (const event of msg.events) {
        if (!event || !event.type || !event.data) continue;
        if (event.type === "TRADE_OPENED") {
          const trade = event.data;
          if (trade.isDemo === true && trade.id) {
            markAuthenticated("TRADE_OPENED · DEMO");
            trades.set(trade.id, trade);
            emit("brokertradeevent", { type: event.type, trade });
          }
        } else if (event.type === "TRADE_CLOSED") {
          const trade = event.data;
          if (trade.isDemo === true && trade.id) {
            markAuthenticated("TRADE_CLOSED · DEMO");
            trades.set(trade.id, trade);
            emit("brokertradeclosed", { trade });
          }
        } else if (event.type === "TRADE_STATUS") {
          if (event.data.isDemo === true) markAuthenticated("TRADE_STATUS · DEMO");
          emit("brokertradestatus", event.data);
        }
      }
    }
  }
  function connect() {
    if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
      if (state === "connected") return Promise.resolve({ state });
      return new Promise((resolve, reject) => { authResolve = resolve; authReject = reject; });
    }
    if (!("WebSocket" in window)) return Promise.reject(new Error("Браузер не поддерживает WebSocket."));
    setState("connecting", "Подключаю торговый канал Binodex. Ожидаю подтверждение DEMO-сессии.");
    return new Promise((resolve, reject) => {
      let settled = false;
      authResolve = value => { if (!settled) { settled = true; clearTimeout(authTimer); authResolve = null; authReject = null; resolve(value); } };
      authReject = error => { if (!settled) { settled = true; clearTimeout(authTimer); authResolve = null; authReject = null; reject(error); } };
      try { socket = new WebSocket(URL); } catch (error) { setState("error", error.message); authReject(error); return; }
      authTimer = setTimeout(() => {
        const error = new Error("WebSocket открылся, но брокер не подтвердил DEMO-сессию сообщением balance_update или торговым событием. Ордеры заблокированы.");
        setState("error", error.message);
        authReject(error);
        try { if (socket) socket.close(); } catch {}
      }, 12000);
      socket.addEventListener("open", () => {
        setState("authenticating", "Транспорт WebSocket открыт. Проверяю авторизацию и демо-баланс у брокера.");
      });
      socket.addEventListener("message", event => {
        const parsed = asObject(event.data);
        if (!parsed) { emit("brokerraw", { message: "Получен непонятный формат сообщения." }); return; }
        processMessage(parsed);
      });
      socket.addEventListener("error", () => {
        const message = "Браузер не смог открыть торговый WebSocket. Возможны ограничения Origin или отсутствие сессии.";
        setState("error", message);
        if (authReject) authReject(new Error(message));
        clearTimeout(authTimer);
      });
      socket.addEventListener("close", event => {
        clearTimeout(authTimer);
        socket = null;
        const closeMessage = "Торговое соединение закрыто (код " + event.code + (event.reason ? ", " + event.reason : "") + ").";
        setState("disconnected", closeMessage);
        if (authReject) authReject(new Error(closeMessage));
        clearTimeout(authTimer);
        for (const [id, item] of pending) {
          clearTimeout(item.timer);
          const error = new Error("Соединение закрылось после отправки запроса. Результат ордера неизвестен; проверьте историю брокера перед повторной попыткой.");
          error.uncertain = true;
          item.reject(error);
          pending.delete(id);
        }
        emit("brokerdisconnected", { code: event.code, reason: event.reason || "" });
      });
    });
  }
  function disconnect() {
    if (socket) socket.close(1000, "User disconnected");
    clearTimeout(authTimer);
    if (authReject) authReject(new Error("Подключение отключено пользователем."));
    authResolve = null;
    authReject = null;
    socket = null;
    setState("disconnected", "Отключено пользователем.");
  }
  function openTrade({ reqId, pair, side, amount, openPrice, expiryMs }) {
    if (state !== "connected" || !socket || socket.readyState !== WebSocket.OPEN) return Promise.reject(new Error("Сначала подключите торговый WebSocket."));
    if (side !== "UP" && side !== "DOWN") return Promise.reject(new Error("Недопустимое направление сделки."));
    if (!Number.isFinite(openPrice) || openPrice <= 0) return Promise.reject(new Error("Некорректная цена входа."));
    if (!Number.isFinite(amount) || amount < 1 || amount > 100) return Promise.reject(new Error("Сумма должна быть от $1 до $100."));
    if (!Number.isFinite(expiryMs) || expiryMs < 5000 || expiryMs > 300000) return Promise.reject(new Error("Экспирация должна быть от 5 секунд до 5 минут."));
    const id = reqId || uuid();
    if (pending.has(id)) return Promise.reject(new Error("Повторный запрос с тем же reqId заблокирован."));
    const now = Date.now();
    const request = {
      action: "open_trade",
      reqId: id,
      idempotencyKey: id,
      payload: {
        tradeType: side,
        pair: String(pair),
        isDemo: true,
        openTime: now,
        amount,
        openPrice,
        requestedPrice: openPrice,
        closingTime: now + expiryMs
      }
    };
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { pending.delete(id); const error=new Error("Брокер не подтвердил ордер за 12 секунд. Статус запроса неизвестен; проверьте историю брокера перед повторной попыткой."); error.uncertain=true; reject(error); }, 12000);
      pending.set(id, { resolve, reject, timer });
      try { socket.send(JSON.stringify(request)); }
      catch (error) { clearTimeout(timer); pending.delete(id); reject(error); }
    });
  }
  window.BinodexBroker = { connect, disconnect, openTrade, isConnected: () => state === "connected", getState: () => state };
  emit("brokerstatus", { state, message: "Торговый канал не подключён." });
})();

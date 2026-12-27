"use strict";

// Telegram bot launcher and notification bridge for the Binarium AI Mini App.
const TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const APP_URL = process.env.TELEGRAM_MINI_APP_URL || "https://binodex-ai-market-terminal.onrender.com/";
const API_BASE = "https://api.telegram.org/bot" + TOKEN;
const PORT = Number(process.env.PORT) || 3000;
let offset = 0;
let stopped = false;
let retryDelay = 2000;

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
}

async function telegram(method, payload = {}, timeoutMs = 35000) {
  const response = await fetch(API_BASE + "/" + method, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs)
  });
  const result = await response.json();
  if (!response.ok || !result.ok) throw new Error(result.description || ("Telegram HTTP " + response.status));
  return result.result;
}

const OPEN_APP_BUTTON = { inline_keyboard: [[{ text: "🚀 Открыть Mini App", web_app: { url: APP_URL } }]] };

async function send(chatId, text, extra = {}) {
  return telegram("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...extra
  });
}

async function getMarketStatus() {
  const response = await fetch("http://127.0.0.1:" + PORT + "/api/health", {
    cache: "no-store",
    signal: AbortSignal.timeout(5000)
  });
  if (!response.ok) throw new Error("Market API HTTP " + response.status);
  return response.json();
}

async function getMarkets() {
  const response = await fetch("http://127.0.0.1:" + PORT + "/api/markets", {
    cache: "no-store",
    signal: AbortSignal.timeout(7000)
  });
  if (!response.ok) throw new Error("Markets API HTTP " + response.status);
  return response.json();
}

async function handleUpdate(update) {
  const message = update.message;
  if (!message?.chat?.id || typeof message.text !== "string") return;
  const chatId = message.chat.id;
  const text = message.text.trim();
  const command = text.split(/\s+/, 1)[0].split("@")[0].toLowerCase();

  if (command === "/start") {
    return send(chatId,
      "<b>Binarium AI</b>\n\n" +
      "Привет! Это бот Binarium AI. Основная работа — внутри Mini App: терминал, рынки и аналитика находятся там.\n\n" +
      "Бот нужен для запуска приложения и доставки уведомлений. Он не открывает сделки и не обещает гарантированную точность.",
      { reply_markup: OPEN_APP_BUTTON }
    );
  }
  if (command === "/help") {
    return send(chatId,
      "<b>Команды Binarium AI</b>\n" +
      "/start — главное меню\n" +
      "/terminal — открыть торговый терминал\n" +
      "/status — состояние подключения к котировкам\n" +
      "/markets — список реально наблюдаемых активов\n" +
      "/signal — открыть панель ручного анализа\n" +
      "/help — помощь\n\n" +
      "Сигналы не являются гарантией результата. Автоматической торговли нет."
    );
  }
  if (command === "/terminal" || command === "/signal") {
    return send(chatId, "Все инструменты находятся в Mini App. Открой приложение кнопкой ниже.", {
      reply_markup: OPEN_APP_BUTTON
    });
  }
  if (command === "/status") {
    try {
      const status = await getMarketStatus();
      const age = status.tickAgeMs == null ? "нет тиков" : Math.round(status.tickAgeMs / 1000) + " сек. назад";
      return send(chatId,
        "<b>Состояние Binarium AI</b>\n" +
        "Подключение: <b>" + escapeHtml(status.state || "unknown") + "</b>\n" +
        "Источник: <b>" + escapeHtml(status.referenceSource || status.source || "неизвестен") + "</b>\n" +
        "Фоновый сканер: <b>" + (status.backgroundScanner?.enabled ? "включён" : "выключен") + "</b>\n" +
        "Получено событий: <b>" + Number(status.tickFrameCount || 0) + "</b>\n" +
        "Наблюдаемых рынков: <b>" + Number(status.observedMarkets || 0) + "</b>\n" +
        "Последний тик: <b>" + escapeHtml(age) + "</b>\n" +
        "Режим: только чтение; ордера отключены."
      );
    } catch (error) {
      return send(chatId, "Не удалось получить статус рынка: " + escapeHtml(error.message));
    }
  }
  if (command === "/markets") {
    try {
      const result = await getMarkets();
      const live = (result.markets || []).filter(m => m.fresh);
      const sample = live.slice(0, 15).map(m => "• " + escapeHtml(m.symbol) + " — " + escapeHtml(m.lastPrice)).join("\n");
      return send(chatId,
        "<b>Наблюдаемые рынки</b>\n" +
        "<i>Цены могут быть справочными и не являются подтверждёнными котировками Binarium.</i>\n" +
        "Всего: <b>" + Number(result.count || 0) + "</b> · LIVE: <b>" + live.length + "</b>\n" +
        (sample || "Пока нет свежих котировок.") +
        (live.length > 15 ? "\n…и ещё " + (live.length - 15) : "") +
        "\n\nПоказываются только активы с фактически полученными котировками."
      );
    } catch (error) {
      return send(chatId, "Не удалось загрузить рынки: " + escapeHtml(error.message));
    }
  }
  if (text.startsWith("/")) return send(chatId, "Неизвестная команда. Напиши /help.");
}

async function poll() {
  while (!stopped) {
    try {
      const updates = await telegram("getUpdates", { offset, timeout: 25, allowed_updates: ["message"] }, 35000);
      retryDelay = 2000;
      for (const update of updates) {
        offset = Math.max(offset, Number(update.update_id) + 1);
        try { await handleUpdate(update); }
        catch (error) { console.error("[TELEGRAM] update handling failed:", error.message); }
      }
    } catch (error) {
      console.error("[TELEGRAM] polling failed:", error.message);
      await new Promise(resolve => setTimeout(resolve, retryDelay));
      retryDelay = Math.min(retryDelay * 2, 30000);
    }
  }
}

// Use Telegram webhooks instead of long polling. This prevents getUpdates
// conflicts when Render replaces an instance during a rolling deploy.
const WEBHOOK_SECRET = TOKEN
  ? require("node:crypto").createHash("sha256").update(TOKEN).digest("hex")
  : "";

if (TOKEN) {
  console.log("[TELEGRAM] webhook mode enabled");
  // Bot profile metadata is configured separately; do not rewrite it on every Render restart.
  telegram("setChatMenuButton", { menu_button: { type: "web_app", text: "Открыть терминал", web_app: { url: APP_URL } } })
    .then(() => console.log("[TELEGRAM] Mini App menu button configured"))
    .catch(error => console.error("[TELEGRAM] Mini App menu button setup failed:", error.message));
  telegram("setMyCommands", { commands: [
    { command: "start", description: "Главное меню" },
    { command: "terminal", description: "Открыть терминал" },
    { command: "status", description: "Статус котировок" },
    { command: "markets", description: "Наблюдаемые активы" },
    { command: "signal", description: "Открыть панель сигналов" },
    { command: "help", description: "Помощь" }
  ] }).catch(error => console.error("[TELEGRAM] command menu setup failed:", error.message));
  const registerWebhook = async (attempt = 0) => {
    try {
      await telegram("setWebhook", {
        url: APP_URL.replace(/\/$/, "") + "/api/telegram/webhook",
        secret_token: WEBHOOK_SECRET,
        allowed_updates: ["message"],
        drop_pending_updates: false
      });
      console.log("[TELEGRAM] webhook registered");
    } catch (error) {
      // Telegram may briefly rate-limit repeated setWebhook calls during rolling deploys.
      const retryAfter = Number(error.message.match(/retry after (\d+)/i)?.[1] || 0);
      if (retryAfter > 0 && attempt < 4) {
        const delay = Math.max(1000, retryAfter * 1000);
        console.warn("[TELEGRAM] webhook rate-limited; retrying in", delay, "ms");
        setTimeout(() => { void registerWebhook(attempt + 1); }, delay).unref?.();
        return;
      }
      console.error("[TELEGRAM] webhook registration failed:", error.message);
    }
  };
  void registerWebhook();
} else {
  console.warn("[TELEGRAM] TELEGRAM_BOT_TOKEN is not set; webhook is disabled.");
}

async function sendSignalNotification(chatId, data) {
  const side = data.direction === "UP" ? "BUY" : "SELL";
  const symbol = escapeHtml(data.symbol + (data.otc ? " · OTC" : ""));
  const price = Number(data.price);
  const expiry = Number(data.expiresAt);
  const expiryText = Number.isFinite(expiry) ? new Date(expiry).toLocaleTimeString("ru-RU") : "—";
  const priceText = Number.isFinite(price) ? String(price) : "—";
  return send(chatId,
    "<b>Binarium AI · " + side + "</b>\n" +
    "Актив: <b>" + symbol + "</b>\n" +
    "Цена: <b>" + escapeHtml(priceText) + "</b>\n" +
    "Экспирация: <b>" + escapeHtml(expiryText) + "</b>\n\n" +
    "Это аналитический сигнал, не гарантия результата. Сделка не открывалась.",
    { reply_markup: { inline_keyboard: [[{ text: "Открыть терминал", web_app: { url: APP_URL } }]] } }
  );
}

module.exports = {
  webhookSecret: WEBHOOK_SECRET,
  sendSignalNotification,
  handleWebhookUpdate: async update => {
    try { await handleUpdate(update); }
    catch (error) { console.error("[TELEGRAM] webhook update failed:", error.message); }
  },
  stop: () => { stopped = true; }
};

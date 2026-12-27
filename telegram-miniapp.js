"use strict";
(() => {
  const root = document.documentElement;
  const gate = document.getElementById("telegramAuthGate");
  const statusText = document.getElementById("telegramAuthStatusText");
  const statusBox = document.getElementById("telegramAuthStatus");
  const openButton = document.getElementById("telegramAuthOpen");
  const retryButton = document.getElementById("telegramAuthRetry");
  const BOT_URL = "https://t.me/BinariumSignalsBot";

  const setStatus = (message, state) => {
    if (statusText) statusText.textContent = message;
    if (statusBox) {
      statusBox.dataset.state = state || "pending";
      const dot = statusBox.querySelector(".auth-status-dot");
      if (dot) {
        dot.style.background = state === "error" ? "#ff9aa8" : state === "success" ? "#69e0b0" : "#76cfff";
        dot.style.boxShadow = state === "error" ? "0 0 12px #ff9aa8" : state === "success" ? "0 0 12px #69e0b0" : "0 0 12px #76cfff";
      }
    }
  };

  const tg = window.Telegram && window.Telegram.WebApp;
  if (openButton) {
    openButton.addEventListener("click", () => {
      if (tg && typeof tg.openTelegramLink === "function") tg.openTelegramLink(BOT_URL);
      else window.location.href = BOT_URL;
    });
  }
  if (retryButton) retryButton.addEventListener("click", () => window.location.reload());

  if (!tg) {
    setStatus("Открой Mini App через меню бота.", "error");
    if (openButton) openButton.hidden = false;
    return;
  }

  root.classList.add("telegram-miniapp");

  try {
    tg.ready();
    tg.expand();
    tg.setHeaderColor("#071426");
    tg.setBackgroundColor("#071426");
    if (tg.disableVerticalSwipes) tg.disableVerticalSwipes();
  } catch (error) {
    console.warn("[Telegram] WebApp initialization warning:", error);
  }

  const initData = typeof tg.initData === "string" ? tg.initData : "";
  if (!initData) {
    setStatus("Telegram не передал данные сессии. Запусти Mini App через кнопку бота.", "error");
    if (retryButton) retryButton.hidden = false;
    return;
  }

  setStatus("Проверяем подлинность Telegram-сессии…", "pending");
  if (openButton) openButton.hidden = true;

  async function authenticateTelegramSession(rawInitData) {
    // The Mini App is a static site. Its fallback serves index.html with HTTP 200
    // for unknown /api routes, so never probe window.location.origin here.
    // Authenticate against the dedicated Node backend directly.
    const origins = ["https://binodex-ai-market-terminal.onrender.com"];
    let lastError = null;
    for (const origin of origins) {
      try {
        const response = await fetch(origin + "/api/telegram/auth", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({ initData: rawInitData })
        });
        const contentType = response.headers.get("content-type") || "";
        const result = contentType.includes("application/json")
          ? await response.json()
          : null;
        if (!response.ok) {
          throw new Error(result?.message || "Сервис авторизации вернул HTTP " + response.status);
        }
        if (!result || result.ok !== true || !result.user) {
          throw new Error("Сервис авторизации вернул некорректный ответ. Проверь сервер терминала.");
        }
        return result;
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError || new Error("Сервис проверки Telegram недоступен.");
  }

  authenticateTelegramSession(initData)
    .then(result => {
      if (!result.ok || !result.user || !Number.isSafeInteger(Number(result.user.id))) {
        throw new Error("Telegram-пользователь не подтверждён");
      }
      const user = result.user;
      const firstName = user.first_name || "Пользователь";
      // Use Telegram's native bottom action as a shortcut to the existing signal flow.
      const mainButton = tg.MainButton;
      if (mainButton) {
        mainButton.setText("ПОЛУЧИТЬ СИГНАЛ");
        const syncMainButton = () => {
          const signalButton = document.getElementById("getSignalBtn");
          const ready = !!signalButton && !signalButton.disabled;
          mainButton.setParams({ color: ready ? "#2389ff" : "#52647b", text_color: "#ffffff", is_active: ready });
        };
        window.addEventListener("binarium:feedstatus", syncMainButton);
        window.addEventListener("binarium:tick", syncMainButton);
        syncMainButton();
        mainButton.onClick(() => {
          const signalButton = document.getElementById("getSignalBtn");
          if (signalButton && !signalButton.disabled) signalButton.click();
        });
        mainButton.show();
      }
      const note = document.getElementById("telegramLaunchNote");
      const chip = document.getElementById("telegramUserChip");
      if (note) note.hidden = false;
      if (chip) {
        chip.hidden = false;
        chip.textContent = "TG · " + firstName;
      }
      root.dataset.telegramAuth = "verified";
      root.classList.remove("telegram-auth-pending");
      root.classList.add("telegram-auth-verified");
      window.dispatchEvent(new CustomEvent("binarium:telegram-auth", { detail: { user } }));
      setStatus("Доступ подтверждён. Добро пожаловать!", "success");
      if (gate) gate.setAttribute("aria-hidden", "true");
    })
    .catch(error => {
      console.warn("[Telegram] Authentication failed:", error.message);
      root.dataset.telegramAuth = "unverified";
      setStatus(error.message || "Ошибка проверки Telegram. Попробуй ещё раз.", "error");
      if (retryButton) retryButton.hidden = false;
    });
})();

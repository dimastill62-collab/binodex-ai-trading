"use strict";
(() => {
  const tg = window.Telegram && window.Telegram.WebApp;
  if (!tg) return;

  const root = document.documentElement;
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

  const note = document.getElementById("telegramLaunchNote");
  const chip = document.getElementById("telegramUserChip");
  if (note) note.hidden = false;
  if (chip) chip.hidden = false;

  const initData = typeof tg.initData === "string" ? tg.initData : "";
  if (!initData) {
    if (chip) chip.textContent = "TELEGRAM · ОЖИДАЕТ АВТОРИЗАЦИИ";
    return;
  }

  fetch("https://binodex-ai-trading-server.onrender.com/api/telegram/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ initData })
  })
    .then(async response => {
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || "Telegram authentication failed");
      return result;
    })
    .then(result => {
      if (!result.ok || !result.user) throw new Error("Telegram user was not verified");
      const firstName = result.user.first_name || "Пользователь";
      if (chip) chip.textContent = "TG · " + firstName;
      root.dataset.telegramAuth = "verified";
      window.dispatchEvent(new CustomEvent("binodex:telegram-auth", { detail: { user: result.user } }));
    })
    .catch(error => {
      console.warn("[Telegram] Authentication unavailable:", error.message);
      if (chip) chip.textContent = error.message.includes("not configured")
        ? "TG · НАСТРОЙКА БОТА"
        : "TG · НЕ АВТОРИЗОВАН";
      root.dataset.telegramAuth = "unverified";
    });
})();

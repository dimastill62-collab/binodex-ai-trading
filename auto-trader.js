"use strict";
(() => {
  const $ = id => document.getElementById(id);
  const formIds = ["autoAsset","autoExpiry","autoAmount","autoMaxTrades","autoLossLimit","autoMinStrength","autoConfirmOnly","autoStopAfterLoss"];
  const feedback = $("autoTraderFeedback");
  if (!feedback) return;

  // This panel observes the existing broker-market WebSocket feed only.
  // It deliberately has no order, balance, login, cookie, or session-token code.
  const notice = document.querySelector(".auto-trader-notice");
  const live = document.createElement("div");
  live.className = "auto-trader-notice";
  live.id = "autoTraderWsStatus";
  live.setAttribute("aria-live", "polite");
  live.innerHTML = "<b>WS: ожидание статуса</b><span>Ожидается состояние серверного рыночного WebSocket.</span>";
  if (notice) notice.insertAdjacentElement("afterend", live);

  let wsState = "ожидание";
  let tickCount = 0;
  let lastTickAt = 0;

  function renderWsStatus() {
    const age = lastTickAt ? Math.max(0, Date.now() - lastTickAt) : Infinity;
    const fresh = age <= 15000;
    const ageText = Number.isFinite(age) ? Math.floor(age / 1000) + " сек. назад" : "ещё не получено";
    const title = live.querySelector("b");
    const detail = live.querySelector("span");
    if (!title || !detail) return;
    title.textContent = "WS MARKET DATA · " + wsState.toUpperCase();
    detail.textContent = "Получено обновлений: " + tickCount + " · последняя котировка: " + ageText +
      (fresh ? " · поток свежий" : " · свежая котировка не подтверждена") +
      ". Это только чтение рыночных данных; торговые команды не отправляются.";
  }

  window.addEventListener("binodex:feedstatus", event => {
    const detail = event.detail || {};
    wsState = String(detail.state || "неизвестно");
    renderWsStatus();
  });
  window.addEventListener("binodex:tick", () => {
    tickCount += 1;
    lastTickAt = Date.now();
    renderWsStatus();
  });
  setInterval(renderWsStatus, 1000);

  const validate = () => {
    const amount = Number($("autoAmount").value);
    const maxTrades = Number($("autoMaxTrades").value);
    const lossLimit = Number($("autoLossLimit").value);
    const strength = Number($("autoMinStrength").value);
    const errors = [];
    if (!Number.isFinite(amount) || amount < 1 || amount > 10000) errors.push("Сумма сделки должна быть от $1 до $10 000.");
    if (!Number.isInteger(maxTrades) || maxTrades < 1 || maxTrades > 100) errors.push("Лимит сделок должен быть целым числом от 1 до 100.");
    if (!Number.isFinite(lossLimit) || lossLimit < 1 || lossLimit > 100000) errors.push("Лимит убытка должен быть от $1 до $100 000.");
    if (!Number.isFinite(strength) || strength < 50 || strength > 100) errors.push("Минимальная сила сигнала должна быть от 50 до 100%.");
    if (errors.length) {
      feedback.className = "auto-trader-feedback is-error";
      feedback.textContent = errors.join(" ");
      return;
    }
    const asset = $("autoAsset").selectedOptions[0].textContent;
    const expiry = $("autoExpiry").selectedOptions[0].textContent;
    feedback.className = "auto-trader-feedback is-valid";
    feedback.textContent = "Настройки корректны: " + asset + " · экспирация " + expiry +
      " · сумма $" + amount.toFixed(2) + " · до " + maxTrades + " сделок за сессию · стоп-лимит $" +
      lossLimit.toFixed(2) + " · сила сигнала от " + strength +
      "%. Проверка локальная. WS используется только для чтения котировок; торговое исполнение не подключено.";
  };

  $("autoValidateBtn").addEventListener("click", validate);
  $("autoStartBtn").addEventListener("click", () => {
    feedback.className = "auto-trader-feedback is-error";
    feedback.textContent = "Запуск невозможен: подтверждённого официального торгового API нет. Никакие сделки не отправлены.";
  });
  formIds.forEach(id => $(id).addEventListener("change", () => {
    feedback.className = "auto-trader-feedback";
    feedback.textContent = "Настройки изменены. Нажми «Проверить настройки» повторно.";
  }));
  renderWsStatus();
})();

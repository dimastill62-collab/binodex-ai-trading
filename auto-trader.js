"use strict";
(() => {
  const $ = id => document.getElementById(id);
  const formIds = ["autoAsset","autoExpiry","autoAmount","autoMaxTrades","autoLossLimit","autoMinStrength","autoConfirmOnly","autoStopAfterLoss"];
  const feedback = $("autoTraderFeedback");
  if (!feedback) return;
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
    feedback.textContent = "Настройки корректны: " + asset + " · экспирация " + expiry + " · сумма $" + amount.toFixed(2) + " · до " + maxTrades + " сделок за сессию · стоп-лимит $" + lossLimit.toFixed(2) + " · сила сигнала от " + strength + "%. Параметры проверены локально. Исполнение заблокировано: торговый API брокера не подключён и не подтверждён.";
  };
  $("autoValidateBtn").addEventListener("click", validate);
  $("autoStartBtn").addEventListener("click", () => {
    feedback.className = "auto-trader-feedback is-error";
    feedback.textContent = "Запуск невозможен: нет подтверждённого API BinoDex для выставления ордеров. Никакие сделки не отправлены.";
  });
  formIds.forEach(id => $(id).addEventListener("change", () => {
    feedback.className = "auto-trader-feedback";
    feedback.textContent = "Настройки изменены. Нажми «Проверить настройки» повторно.";
  }));
})();
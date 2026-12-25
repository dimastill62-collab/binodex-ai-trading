"use strict";
(() => {
  const $ = id => document.getElementById(id);
  const formIds = ["autoAsset","autoExpiry","autoAmount","autoMaxTrades","autoLossLimit","autoMinStrength","autoConfirmOnly","autoStopAfterLoss"];
  const feedback = $("autoTraderFeedback");
  if (!feedback) return;

  const startButton = $("autoStartBtn");
  const stateTag = $("autoTraderState");
  const notice = document.querySelector(".auto-trader-notice");
  const panel = $("autoTrader");
  const stats = document.createElement("div");
  stats.className = "auto-trader-feedback";
  stats.id = "paperTraderStats";
  stats.setAttribute("aria-live", "polite");
  stats.innerHTML = "<b>ВИРТУАЛЬНЫЙ СЧЁТ</b><span>Баланс: 1 000.00 · Сделок: 0 · Побед: 0 · Убытков: 0 · Открытых: 0</span>";
  if (notice) notice.insertAdjacentElement("afterend", stats);
  else panel?.appendChild(stats);

  const MODEL_PAYOUT = 0.80;
  const INITIAL_BALANCE = 1000;
  let running = false;
  let balance = INITIAL_BALANCE;
  let totalTrades = 0;
  let wins = 0;
  let losses = 0;
  let draws = 0;
  let lossTotal = 0;
  let openTrade = null;
  let lastSignalAt = 0;
  let lastSignalKey = "";
  let tickCount = 0;
  const lastTickAtByMarket = new Map();
  let sessionConfig = null;

  function money(value) { return Number(value).toFixed(2); }
  function selectedMarket() {
    const value = $("autoAsset")?.value || "USD/JPY|true";
    const [symbol, marketType] = value.split("|");
    const normalized = String(marketType || "").toUpperCase();
    return { symbol, otc: normalized === "TRUE" || normalized === "OTC" };
  }
  function render() {
    if (stateTag) {
      stateTag.textContent = running ? "СИМУЛЯТОР АКТИВЕН" : "СИМУЛЯТОР ОСТАНОВЛЕН";
      stateTag.classList.toggle("auto-blocked", !running);
    }
    if (startButton) startButton.textContent = running ? "Остановить симулятор" : "Запустить симулятор";
    stats.innerHTML = "<b>ВИРТУАЛЬНЫЙ СЧЁТ · " + (running ? "RUNNING" : "STOPPED") + "</b><span>Баланс: " + money(balance) +
      " · Сделок: " + totalTrades + " · Побед: " + wins + " · Убытков: " + losses + " · Ничьи: " + draws +
      " · Открытых: " + (openTrade ? 1 : 0) + (openTrade ? " · " + openTrade.symbol + (openTrade.otc ? " OTC" : " Forex") +
      " " + openTrade.direction + " · вход " + openTrade.entry.toString() : "") +
      " · Потери: " + money(lossTotal) + " · WS ticks: " + tickCount;
  }
  function setFeedback(message, error = false) {
    feedback.className = "auto-trader-feedback" + (error ? " is-error" : " is-valid");
    feedback.textContent = message;
  }
  function validate() {
    const amount = Number($("autoAmount")?.value);
    const maxTrades = Number($("autoMaxTrades")?.value);
    const lossLimit = Number($("autoLossLimit")?.value);
    const strength = Number($("autoMinStrength")?.value);
    const expiry = Number($("autoExpiry")?.value);
    const errors = [];
    if (!Number.isFinite(amount) || amount < 1 || amount > 10000) errors.push("Сумма должна быть от $1 до $10 000.");
    if (!Number.isInteger(maxTrades) || maxTrades < 1 || maxTrades > 100) errors.push("Лимит сделок: целое число от 1 до 100.");
    if (!Number.isFinite(lossLimit) || lossLimit < 1 || lossLimit > 100000) errors.push("Лимит убытка должен быть от $1 до $100 000.");
    if (!Number.isFinite(strength) || strength < 50 || strength > 100) errors.push("Сила сигнала должна быть от 50 до 100%.");
    if (!Number.isFinite(expiry) || expiry < 5 || expiry > 300) errors.push("Экспирация должна быть от 5 до 300 секунд.");
    if (errors.length) { setFeedback(errors.join(" "), true); return false; }
    return true;
  }
  function marketMatches(trade, tick) {
    return trade.symbol === tick.symbol && trade.otc === tick.otc;
  }
  function parseTick(detail) {
    const envelope = detail && typeof detail === "object" ? detail : {};
    let value = envelope.event || envelope.data || envelope;
    if (Array.isArray(value)) value = value.length > 1 ? value[1] : value[0];
    if (typeof value === "string") { try { value = JSON.parse(value); } catch { return null; } }
    if (!value || typeof value !== "object") return null;
    const item = value.data && typeof value.data === "object" ? value.data : value;
    const rawSymbol = String(item.symbol || item.asset || "").toUpperCase();
    const price = Number(item.price ?? item.close ?? item.last ?? item.rate ?? item.value);
    const rawTime = Number(item.timestamp ?? item.time ?? item.ts ?? envelope.receivedAt ?? Date.now());
    if (!rawSymbol || !Number.isFinite(price) || price <= 0 || !Number.isFinite(rawTime)) return null;
    const time = rawTime < 1e12 ? rawTime * 1000 : rawTime;
    const now = Date.now();
    // Keep paper-trading decisions aligned with the live feed: reject stale or implausibly future ticks.
    if (time > now + 30000 || now - time > 30000) return null;
    const otc = rawSymbol.endsWith("-OTC");
    const symbol = rawSymbol.replace(/-OTC$/, "");
    if (!/^[A-Z0-9._-]{3,24}[/][A-Z0-9._-]{3,12}$/.test(symbol)) return null;
    return { symbol, otc, price, time };
  }
  function stopForRisk(reason) {
    running = false;
    render();
    setFeedback(reason, true);
  }
  function settle(tick) {
    if (!openTrade || !marketMatches(openTrade, tick) || tick.time < openTrade.expiresAt) return;
    const trade = openTrade;
    openTrade = null;
    if (tick.price === trade.entry) {
      balance += trade.amount;
      draws += 1;
      setFeedback("Симуляция: ничья. Ставка возвращена. Виртуальный баланс: $" + money(balance) + ".");
    } else {
      const won = trade.direction === "UP" ? tick.price > trade.entry : tick.price < trade.entry;
      if (won) {
        const profit = trade.amount * MODEL_PAYOUT;
        balance += trade.amount + profit;
        wins += 1;
        setFeedback("Симуляция: WIN +" + money(profit) + " (модельная выплата 80%). Баланс: $" + money(balance) + ".");
      } else {
        losses += 1;
        lossTotal += trade.amount;
        setFeedback("Симуляция: LOSS -" + money(trade.amount) + ". Баланс: $" + money(balance) + ".");
      }
    }
    render();
    const lossLimit = sessionConfig?.lossLimit ?? Number($("autoLossLimit").value);
    if ((sessionConfig?.stopAfterLoss ?? $("autoStopAfterLoss").checked) && lossTotal >= lossLimit) {
      stopForRisk("Достигнут лимит виртуального убытка $" + money(lossLimit) + ". Симулятор остановлен.");
    } else if (totalTrades >= (sessionConfig?.maxTrades ?? Number($("autoMaxTrades").value))) {
      running = false;
      render();
      setFeedback("Достигнут лимит виртуальных сделок за сессию. Симулятор остановлен.");
    }
  }
  function openPaperTrade(signal) {
    if (!running) return;
    if (!signal || !["UP", "DOWN"].includes(signal.direction)) {
      setFeedback("Вход пропущен: сигнал не подтвердил BUY или SELL.");
      return;
    }
    const market = selectedMarket();
    if (signal.symbol !== market.symbol || signal.otc !== market.otc) {
      setFeedback("Вход пропущен: сигнал получен по " + signal.symbol + (signal.otc ? " OTC" : " Forex") +
        ", а в автотрейдере выбран " + market.symbol + (market.otc ? " OTC" : " Forex") +
        ". Выбери тот же актив в обоих разделах.", true);
      return;
    }
    if (signal.signalKey) {
      if (signal.signalKey === lastSignalKey) return;
      lastSignalKey = signal.signalKey;
    } else if (signal.requestedAt === lastSignalAt) return;
    if (openTrade) { setFeedback("Вход пропущен: предыдущая виртуальная сделка ещё открыта."); return; }
    if (!Number.isFinite(signal.price) || signal.price <= 0 || Date.now() - signal.requestedAt > 15000 || signal.requestedAt > Date.now() + 1000) {
      setFeedback("Вход пропущен: цена сигнала отсутствует или устарела.", true);
      return;
    }
    if (!signal.signalKey && signal.requestedAt === lastSignalAt) return;
    if (Number.isFinite(signal.expiresAt) && Date.now() >= signal.expiresAt) {
      setFeedback("Вход пропущен: срок действия сигнала уже истёк. Запроси новый сигнал.", true);
      return;
    }
    const marketKey = market.symbol + "|" + market.otc;
    const marketTickAt = lastTickAtByMarket.get(marketKey) || 0;
    if (!marketTickAt || Date.now() - marketTickAt > 30000) {
      setFeedback("Вход заблокирован: по выбранному активу нет свежего WS-тика за последние 20 секунд.", true);
      return;
    }
    if (!signal.signalKey) lastSignalAt = signal.requestedAt;
    const amount = sessionConfig?.amount ?? Number($("autoAmount").value);
    const maxTrades = sessionConfig?.maxTrades ?? Number($("autoMaxTrades").value);
    const minStrength = sessionConfig?.minStrength ?? Number($("autoMinStrength").value);
    const strength = Number(signal.strength || 0);
    if (totalTrades >= maxTrades) { stopForRisk("Достигнут лимит виртуальных сделок за сессию. Симулятор остановлен."); return; }
    if (strength < minStrength) { setFeedback("Вход пропущен: сила сигнала " + strength + "% ниже порога " + minStrength + "%."); return; }
    if ((sessionConfig?.confirmOnly ?? $("autoConfirmOnly").checked) && !["UP", "DOWN"].includes(signal.direction)) return;
    if (amount > balance) { stopForRisk("Недостаточно виртуального баланса для следующей ставки."); return; }
    const expirySeconds = sessionConfig?.expiry ?? Number($("autoExpiry").value);
    const expiryMs = expirySeconds * 1000;
    balance -= amount;
    totalTrades += 1;
    openTrade = {
      symbol: signal.symbol, otc: signal.otc, direction: signal.direction,
      entry: signal.price, amount, openedAt: signal.requestedAt,
      expiresAt: signal.requestedAt + expiryMs
    };
    setFeedback("Виртуальная сделка открыта: " + signal.symbol + (signal.otc ? " OTC" : " Forex") +
      " · " + (signal.direction === "UP" ? "BUY" : "SELL") + " · ставка $" + money(amount) +
      " · вход " + signal.price + " · экспирация " + expirySeconds +
      " сек. Брокеру ордер не отправлялся.");
    render();
  }

  window.addEventListener("binodex:tick", event => {
    const tick = parseTick(event.detail);
    if (!tick) return;
    tickCount += 1;
    lastTickAtByMarket.set(tick.symbol + "|" + tick.otc, tick.time);
    if (openTrade) settle(tick);
    else render();
  });
  window.addEventListener("binodex:signal", event => openPaperTrade(event.detail || {}));

  $("autoValidateBtn")?.addEventListener("click", () => {
    if (!validate()) return;
    const market = selectedMarket();
    setFeedback("Параметры корректны: " + market.symbol + (market.otc ? " OTC" : " Forex") +
      " · $" + money(Number($("autoAmount").value)) + " · экспирация " + $("autoExpiry").value +
      " сек. · лимит " + $("autoMaxTrades").value + " сделок · стоп $" +
      money(Number($("autoLossLimit").value)) + " · минимальная сила " +
      $("autoMinStrength").value + "%. Это локальный симулятор, не счёт BinoDex.");
  });
  startButton?.addEventListener("click", () => {
    if (running) {
      running = false;
      render();
      setFeedback("Симулятор остановлен. Уже открытая виртуальная сделка останется открытой до первой подходящей котировки после экспирации.");
      return;
    }
    if (!validate()) return;
    if (openTrade) { setFeedback("Сначала дождись закрытия открытой виртуальной сделки.", true); return; }
    sessionConfig = {
      amount: Number($("autoAmount").value),
      maxTrades: Number($("autoMaxTrades").value),
      lossLimit: Number($("autoLossLimit").value),
      minStrength: Number($("autoMinStrength").value),
      expiry: Number($("autoExpiry").value),
      stopAfterLoss: $("autoStopAfterLoss").checked,
      confirmOnly: $("autoConfirmOnly").checked
    };
    running = true;
    totalTrades = 0; wins = 0; losses = 0; draws = 0; lossTotal = 0;
    balance = INITIAL_BALANCE;
    lastSignalAt = 0;
    lastSignalKey = "";
    render();
    setFeedback("Симулятор запущен. Автовход включён: выбери тот же актив в терминале. Вход выполняется автоматически после 5 последовательных подтверждений направления и только по свежим котировкам.");
  });
  formIds.forEach(id => $(id)?.addEventListener("change", () => {
    feedback.className = "auto-trader-feedback";
    feedback.textContent = running ? "Настройки изменены, но текущая сессия использует зафиксированные параметры. Новые значения применятся после перезапуска." : "Настройки изменены. Нажми «Проверить настройки» повторно.";
  }));
  render();
})();
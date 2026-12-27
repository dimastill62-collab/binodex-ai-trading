"use strict";

const DEFAULTS = Object.freeze({
  expiryMs: 60000,
  minObservations: 55,
  minSamples: 30,
  minAccuracy: 85,
  confirmations: 3,
  cooldownMs: 60000,
  maxHistory: 500,
  maxAgeMs: 15000
});

function ema(values, period) {
  if (!Array.isArray(values) || values.length < period) return null;
  const alpha = 2 / (period + 1);
  let value = values[0];
  for (let i = 1; i < values.length; i += 1) value = values[i] * alpha + value * (1 - alpha);
  return value;
}

function rsi(values, period = 14) {
  if (values.length < period + 1) return null;
  let gains = 0, losses = 0;
  for (let i = values.length - period; i < values.length; i += 1) {
    const delta = values[i] - values[i - 1];
    if (delta > 0) gains += delta;
    else losses -= delta;
  }
  if (losses === 0) return 100;
  return 100 - 100 / (1 + gains / losses);
}

function evaluate(prices) {
  if (!Array.isArray(prices) || prices.length < DEFAULTS.minObservations) {
    return { direction: "WAIT", score: 0, reason: "Недостаточно истории для фонового анализа" };
  }
  const p = prices.slice(-120).map(Number);
  if (p.some(value => !Number.isFinite(value) || value <= 0)) {
    return { direction: "WAIT", score: 0, reason: "Некорректные ценовые наблюдения" };
  }
  const last = p[p.length - 1];
  const e9 = ema(p.slice(-90), 9);
  const e21 = ema(p.slice(-120), 21);
  const e50 = ema(p.slice(-120), 50);
  const momentum = last - p[p.length - 11];
  const strength = rsi(p);
  const recentHigh = Math.max(...p.slice(-20, -1));
  const recentLow = Math.min(...p.slice(-20, -1));
  const recent = p.slice(-20);
  const xMean = (recent.length - 1) / 2;
  const yMean = recent.reduce((sum, value) => sum + value, 0) / recent.length;
  let covariance = 0, variance = 0;
  recent.forEach((value, index) => {
    covariance += (index - xMean) * (value - yMean);
    variance += (index - xMean) ** 2;
  });
  const slope = variance ? covariance / variance : 0;
  const trend = [Math.sign(e9 - e21), Math.sign(e21 - e50), Math.sign(last - e21)];
  const momentumVotes = [strength > 55 ? 1 : strength < 45 ? -1 : 0, Math.sign(momentum)];
  const structure = [Math.sign(slope), last > recentHigh ? 1 : last < recentLow ? -1 : 0];
  const groupDirection = votes => {
    const up = votes.filter(v => v > 0).length;
    const down = votes.filter(v => v < 0).length;
    return up > down ? "UP" : down > up ? "DOWN" : "WAIT";
  };
  const groups = [groupDirection(trend), groupDirection(momentumVotes), groupDirection(structure)];
  const up = groups.filter(v => v === "UP").length;
  const down = groups.filter(v => v === "DOWN").length;
  const direction = up === 3 ? "UP" : down === 3 ? "DOWN" : "WAIT";
  return {
    direction,
    score: direction === "WAIT" ? 0 : 100,
    reason: direction === "WAIT" ? "Нет согласия тренда, импульса и структуры" : "Тренд, импульс и структура согласованы",
    rsi: Number(strength?.toFixed(1) ?? 0),
    groups
  };
}

function createScanner(options = {}) {
  const config = { ...DEFAULTS, ...options };
  const markets = new Map();

  function laneKey(key, direction) {
    return key + "|" + direction + "|" + config.expiryMs;
  }

  function settleDue(state, now) {
    for (const [lane, pending] of state.pending) {
      if (now < pending.expiresAt) continue;
      if (now - pending.expiresAt > config.maxAgeMs) {
        state.pending.delete(lane);
        continue;
      }
      const change = state.prices[state.prices.length - 1] - pending.entryPrice;
      const won = pending.direction === "UP" ? change > 0 : change < 0;
      const result = change === 0 ? "TIE" : won ? "WIN" : "LOSS";
      if (result !== "TIE") {
        const rows = state.results.get(lane) || [];
        rows.push({ result, at: now });
        if (rows.length > config.minSamples) rows.splice(0, rows.length - config.minSamples);
        state.results.set(lane, rows);
      }
      state.pending.delete(lane);
    }
  }

  function stats(state, lane) {
    const rows = state.results.get(lane) || [];
    const wins = rows.filter(row => row.result === "WIN").length;
    return {
      samples: rows.length,
      wins,
      losses: rows.length - wins,
      accuracy: rows.length ? wins / rows.length * 100 : 0
    };
  }

  function observe(tick, now = Date.now()) {
    if (!tick || !tick.symbol || !Number.isFinite(Number(tick.price)) || Number(tick.price) <= 0) return null;
    const key = String(tick.symbol).toUpperCase() + (tick.otc ? "|OTC" : "|FOREX");
    let state = markets.get(key);
    if (!state) {
      state = { prices: [], times: [], candidate: "WAIT", streak: 0, lastDirection: "WAIT", lastAlertAt: 0, pending: new Map(), results: new Map(), lastTimestamp: 0 };
      markets.set(key, state);
    }
    const timestamp = Number(tick.timestampMs || tick.timestamp || now);
    if (!Number.isFinite(timestamp) || timestamp <= state.lastTimestamp) return null;
    state.lastTimestamp = timestamp;
    state.prices.push(Number(tick.price));
    state.times.push(timestamp);
    if (state.prices.length > config.maxHistory) {
      state.prices.shift();
      state.times.shift();
    }
    settleDue(state, timestamp);
    const age = now - timestamp;
    if (age < -30000 || age > config.maxAgeMs) return null;
    const analysis = evaluate(state.prices);
    if (analysis.direction === "WAIT") {
      state.candidate = "WAIT";
      state.streak = 0;
      state.lastDirection = "WAIT";
      return null;
    }
    if (analysis.direction === state.candidate) state.streak += 1;
    else {
      state.candidate = analysis.direction;
      state.streak = 1;
    }
    if (state.streak < config.confirmations) return null;
    const lane = laneKey(key, analysis.direction);
    if (!state.pending.has(lane)) {
      state.pending.set(lane, {
        direction: analysis.direction,
        entryPrice: Number(tick.price),
        expiresAt: timestamp + config.expiryMs
      });
    }
    const accuracy = stats(state, lane);
    const cooldownPassed = timestamp - state.lastAlertAt >= config.cooldownMs;
    const isNewDirection = state.lastDirection !== analysis.direction;
    state.lastDirection = analysis.direction;
    if (accuracy.samples < config.minSamples || accuracy.accuracy < config.minAccuracy || !cooldownPassed || !isNewDirection) return null;
    state.lastAlertAt = timestamp;
    return {
      symbol: String(tick.symbol),
      otc: tick.otc === true,
      direction: analysis.direction,
      price: Number(tick.price),
      expiresAt: timestamp + config.expiryMs,
      strength: analysis.score,
      reason: analysis.reason,
      accuracy,
      expiryMs: config.expiryMs,
      source: tick.source || "upstream-unverified"
    };
  }

  function snapshot() {
    let marketCount = 0, pendingTests = 0, qualifiedLanes = 0;
    for (const [key, state] of markets) {
      marketCount += 1;
      pendingTests += state.pending.size;
      for (const direction of ["UP", "DOWN"]) {
        const lane = laneKey(key, direction);
        const value = stats(state, lane);
        if (value.samples >= config.minSamples && value.accuracy >= config.minAccuracy) qualifiedLanes += 1;
      }
    }
    return {
      markets: marketCount,
      pendingTests,
      qualifiedLanes,
      expiryMs: config.expiryMs,
      minSamples: config.minSamples,
      minAccuracy: config.minAccuracy
    };
  }

  return { observe, snapshot };
}

module.exports = { DEFAULTS, ema, rsi, evaluate, createScanner };

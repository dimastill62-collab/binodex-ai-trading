"use strict";

const FX_REFERENCE_PAIRS = [
  "EUR/USD","GBP/USD","AUD/USD","NZD/USD","USD/JPY","USD/CHF","USD/CAD","EUR/GBP",
  "EUR/JPY","EUR/CHF","EUR/CAD","EUR/AUD","EUR/NZD","GBP/JPY","GBP/CHF","GBP/CAD",
  "GBP/AUD","GBP/NZD","AUD/JPY","AUD/CHF","AUD/CAD","AUD/NZD","CAD/JPY","CAD/CHF",
  "NZD/JPY","NZD/CHF","NZD/CAD","CHF/JPY","USD/SGD","USD/THB","USD/TRY","USD/ZAR","USD/MXN"
];

const FX_REFERENCE_CURRENCIES = [...new Set(FX_REFERENCE_PAIRS.flatMap(pair => pair.split("/")).filter(code => code !== "USD"))];

function toTimestamp(value) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const parsed = typeof value === "number" ? value : Date.parse(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return parsed < 1e12 ? parsed * 1000 : parsed;
}

function buildFxReferenceQuotes(payload, receivedAt = Date.now()) {
  const rates = payload && payload.rates;
  if (!rates || typeof rates !== "object" || Array.isArray(rates)) {
    throw new Error("FX provider response has no rates object");
  }
  const commonTime = toTimestamp(payload.data_updated_at || payload.timestamp);
  const effective = payload.effective_at && typeof payload.effective_at === "object" ? payload.effective_at : {};
  const staleMap = payload.stale && typeof payload.stale === "object" ? payload.stale : {};
  const quotes = [];

  for (const pair of FX_REFERENCE_PAIRS) {
    const [base, quote] = pair.split("/");
    const baseRate = base === "USD" ? 1 : Number(rates[base]);
    const quoteRate = quote === "USD" ? 1 : Number(rates[quote]);
    if (!Number.isFinite(baseRate) || baseRate <= 0 || !Number.isFinite(quoteRate) || quoteRate <= 0) continue;

    const effectiveTimes = [base === "USD" ? null : toTimestamp(effective[base]), quote === "USD" ? null : toTimestamp(effective[quote])].filter(Number.isFinite);
    const timestampMs = effectiveTimes.length ? Math.min(...effectiveTimes) : commonTime;
    if (!Number.isFinite(timestampMs)) continue;

    quotes.push({
      symbol: pair,
      price: quoteRate / baseRate,
      timestamp: Math.floor(timestampMs / 1000),
      receivedAt,
      source: "Exchangerate.dev (free indicative, approx. 15 min delayed)",
      sourceType: "delayed-reference",
      delayMinutes: 15,
      marketSession: String(payload.market_session || "unknown"),
      providerStale: (base !== "USD" && staleMap[base] === true) || (quote !== "USD" && staleMap[quote] === true),
      isOfficialBinarium: false,
      otc: false
    });
  }

  return quotes;
}

module.exports = { FX_REFERENCE_PAIRS, FX_REFERENCE_CURRENCIES, buildFxReferenceQuotes };

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { FX_REFERENCE_CURRENCIES, buildFxReferenceQuotes } = require("./reference-quote-core");

test("FX reference builder calculates direct and cross rates from USD base", () => {
  const quotes = buildFxReferenceQuotes({
    result: "success",
    data_updated_at: "2026-12-27T12:00:00Z",
    market_session: "open",
    rates: { EUR: 0.8, GBP: 0.64, JPY: 160, CHF: 0.8, CAD: 1.4, AUD: 1.6, NZD: 1.8, SGD: 1.3, THB: 34, TRY: 35, ZAR: 18, MXN: 20 }
  }, 1800000000000);
  const bySymbol = new Map(quotes.map(quote => [quote.symbol, quote]));
  assert.equal(bySymbol.get("EUR/USD").price, 1.25);
  assert.equal(bySymbol.get("USD/JPY").price, 160);
  assert.ok(Math.abs(bySymbol.get("EUR/GBP").price - 0.8) < 1e-12);
  assert.ok(Math.abs(bySymbol.get("GBP/JPY").price - 250) < 1e-12);
  assert.equal(bySymbol.get("EUR/USD").timestamp, 1798372800);
  assert.equal(bySymbol.get("EUR/USD").receivedAt, 1800000000000);
  assert.equal(bySymbol.get("EUR/USD").isOfficialBinarium, false);
  assert.equal(bySymbol.get("EUR/USD").sourceType, "delayed-reference");
});

test("FX reference builder uses the older effective timestamp for cross rates", () => {
  const quotes = buildFxReferenceQuotes({
    timestamp: "2026-12-27T12:00:00Z",
    effective_at: { EUR: "2026-12-27T11:45:00Z", GBP: "2026-12-27T11:50:00Z" },
    rates: { EUR: 0.8, GBP: 0.64 }
  });
  const cross = quotes.find(quote => quote.symbol === "EUR/GBP");
  assert.equal(cross.timestamp, 1798371900);
});

test("FX reference builder skips missing rates and marks provider-stale currencies", () => {
  const quotes = buildFxReferenceQuotes({
    data_updated_at: "2026-12-27T12:00:00Z",
    rates: { EUR: 0.8, GBP: 0.64 },
    stale: { EUR: true }
  });
  const eurUsd = quotes.find(quote => quote.symbol === "EUR/USD");
  assert.equal(eurUsd.providerStale, true);
  assert.equal(quotes.some(quote => quote.symbol === "USD/JPY"), false);
  assert.ok(FX_REFERENCE_CURRENCIES.includes("EUR"));
});

test("FX reference builder rejects malformed provider payloads", () => {
  assert.throws(() => buildFxReferenceQuotes({ rates: [] }), /no rates object/);
  assert.deepEqual(buildFxReferenceQuotes({ rates: { EUR: "not-a-number" } }), []);
});

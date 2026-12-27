"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { evaluate, createScanner } = require("./background-signal-scanner");

test("scanner waits until enough unique observations exist", () => {
  assert.equal(evaluate(Array.from({ length: 20 }, (_, i) => 1 + i * 0.001)).direction, "WAIT");
});

test("scanner rejects invalid price histories", () => {
  const values = Array.from({ length: 60 }, (_, i) => 1 + i * 0.001);
  values[59] = NaN;
  assert.equal(evaluate(values).direction, "WAIT");
});

test("scanner ignores duplicate and out-of-order ticks", () => {
  const scanner = createScanner();
  for (let i = 0; i < 60; i += 1) {
    scanner.observe({ symbol: "EUR/USD", price: 1 + i * 0.001, timestampMs: 100000 + i * 1000 }, 100000 + i * 1000);
  }
  assert.equal(scanner.snapshot().markets, 1);
  scanner.observe({ symbol: "EUR/USD", price: 1.5, timestampMs: 159000 }, 160000);
  assert.equal(scanner.snapshot().markets, 1);
});

test("scanner never qualifies a lane without 30 settled forward-test samples", () => {
  const scanner = createScanner({ minSamples: 30, confirmations: 1 });
  for (let i = 0; i < 80; i += 1) {
    scanner.observe({ symbol: "EUR/USD", price: 1 + i * 0.001, timestampMs: 100000 + i * 1000 }, 100000 + i * 1000);
  }
  assert.equal(scanner.snapshot().qualifiedLanes, 0);
});


test("scanner keeps FOREX and OTC observations in separate market lanes", () => {
  const scanner = createScanner();
  for (let i = 0; i < 60; i += 1) {
    const timestampMs = 200000 + i * 1000;
    scanner.observe({ symbol: "EUR/USD", otc: false, price: 1.1 + i * 0.0001, timestampMs }, timestampMs);
    scanner.observe({ symbol: "EUR/USD", otc: true, price: 1.2 + i * 0.0001, timestampMs }, timestampMs);
  }
  assert.equal(scanner.snapshot().markets, 2);
});

test("scanner preserves OTC identity on a qualified signal", () => {
  const scanner = createScanner({
    minSamples: 0,
    minAccuracy: 0,
    confirmations: 1,
    cooldownMs: 0
  });
  let signal = null;
  for (let i = 0; i < 55; i += 1) {
    const timestampMs = 300000 + i * 1000;
    const result = scanner.observe({
      symbol: "GBP/USD",
      otc: true,
      price: 1.25 + i * 0.0001,
      timestampMs,
      source: "test-feed"
    }, timestampMs);
    if (result) signal = result;
  }
  assert.ok(signal, "a sustained rising series should qualify in this isolated test configuration");
  assert.equal(signal.direction, "UP");
  assert.equal(signal.otc, true);
  assert.equal(signal.symbol, "GBP/USD");
});

test("scanner ignores malformed ticks without creating market lanes", () => {
  const scanner = createScanner();
  scanner.observe({ symbol: "EUR/USD", price: 0, timestampMs: 1000 }, 1000);
  scanner.observe({ symbol: "EUR/USD", price: NaN, timestampMs: 2000 }, 2000);
  scanner.observe({ symbol: "", price: 1.2, timestampMs: 3000 }, 3000);
  assert.equal(scanner.snapshot().markets, 0);
});

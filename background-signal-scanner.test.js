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

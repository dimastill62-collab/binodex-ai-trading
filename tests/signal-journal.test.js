"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  trimJournalRows,
  calculateAccuracy,
  passesAccuracyGate
} = require("../signal-journal-core");

function row(i, direction = "UP", result = "WIN", key = "BTC", duration = 60000) {
  return { key, symbol: key, direction, duration, result, entryTime: i };
}

test("retains the latest 30 decisive outcomes per asset, expiry and direction", () => {
  const rows = Array.from({ length: 50 }, (_, i) => row(i));
  const kept = trimJournalRows(rows);
  assert.equal(kept.length, 30);
  assert.deepEqual(kept.map(x => x.entryTime), Array.from({ length: 30 }, (_, i) => i + 20));
});

test("keeps BUY and SELL lanes independently and preserves pending/tie display rows", () => {
  const rows = [
    ...Array.from({ length: 35 }, (_, i) => row(i, "UP", i % 2 ? "WIN" : "LOSS")),
    ...Array.from({ length: 35 }, (_, i) => row(100 + i, "DOWN", "WIN")),
    ...Array.from({ length: 8 }, (_, i) => row(200 + i, "UP", "TIE")),
    row(300, "UP", "PENDING")
  ];
  const kept = trimJournalRows(rows);
  assert.equal(kept.filter(x => x.direction === "UP" && ["WIN", "LOSS"].includes(x.result)).length, 30);
  assert.equal(kept.filter(x => x.direction === "DOWN" && x.result === "WIN").length, 30);
  assert.equal(kept.filter(x => x.result === "TIE").length, 5);
  assert.equal(kept.filter(x => x.result === "PENDING").length, 1);
});

test("does not mix assets, expiry windows, or direction in accuracy", () => {
  const rows = [...Array.from({ length: 30 }, (_, i) => row(i, "UP", "WIN"))];
  rows.push(...Array.from({ length: 30 }, (_, i) => row(100 + i, "DOWN", "LOSS")));
  assert.deepEqual(calculateAccuracy(rows, "BTC", 60000, "UP"), {
    samples: 30, wins: 30, losses: 0, accuracy: 100
  });
  assert.equal(calculateAccuracy(rows, "BTC", 60000, "DOWN").accuracy, 0);
  assert.equal(calculateAccuracy(rows, "BTC", 30000, "UP").samples, 0);
  assert.equal(calculateAccuracy(rows, "ETH", 60000, "UP").samples, 0);
});

test("ties do not count as decisive samples and gate requires 30 samples plus 85%", () => {
  const rows = [
    ...Array.from({ length: 29 }, (_, i) => row(i, "UP", "WIN")),
    row(30, "UP", "TIE")
  ];
  const short = calculateAccuracy(rows, "BTC", 60000, "UP");
  assert.equal(short.samples, 29);
  assert.equal(passesAccuracyGate(short), false);

  rows.push(row(31, "UP", "LOSS"));
  const qualified = calculateAccuracy(rows, "BTC", 60000, "UP");
  assert.equal(qualified.samples, 30);
  assert.equal(qualified.accuracy, 29 / 30 * 100);
  assert.equal(passesAccuracyGate(qualified), true);

  const below = calculateAccuracy([
    ...Array.from({ length: 26 }, (_, i) => row(i, "UP", "WIN")),
    ...Array.from({ length: 4 }, (_, i) => row(30 + i, "UP", "LOSS"))
  ], "BTC", 60000, "UP");
  assert.equal(passesAccuracyGate(below), false);
});

test("rejects malformed rows and applies explicit total-storage cap", () => {
  const rows = [null, {}, row(1), row(2, "SIDEWAYS", "WIN"), row(3, "UP", "UNKNOWN")];
  const many = Array.from({ length: 40 }, (_, i) => row(i));
  assert.equal(trimJournalRows(rows).length, 1);
  assert.equal(trimJournalRows(many, 10).length, 10);
});

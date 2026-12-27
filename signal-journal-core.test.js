"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  trimJournalRows,
  calculateAccuracy,
  passesAccuracyGate
} = require("./signal-journal-core");

function row(key, direction, result, entryTime, duration = 60000) {
  return { key, direction, result, entryTime, duration };
}

test("accuracy is calculated independently for asset, expiry and direction", () => {
  const rows = [
    row("EUR/USD|FOREX", "UP", "WIN", 1),
    row("EUR/USD|FOREX", "UP", "LOSS", 2),
    row("EUR/USD|FOREX", "DOWN", "WIN", 3),
    row("EUR/USD|OTC", "UP", "WIN", 4),
    row("EUR/USD|FOREX", "UP", "WIN", 5, 300000)
  ];
  const stats = calculateAccuracy(rows, "EUR/USD|FOREX", 60000, "UP", 30);
  assert.deepEqual(stats, { samples: 2, wins: 1, losses: 1, accuracy: 50 });
});

test("ties and pending observations never count as wins or losses", () => {
  const rows = [
    row("GBP/USD|FOREX", "DOWN", "WIN", 1),
    row("GBP/USD|FOREX", "DOWN", "TIE", 2),
    row("GBP/USD|FOREX", "DOWN", "PENDING", 3)
  ];
  assert.deepEqual(
    calculateAccuracy(rows, "GBP/USD|FOREX", 60000, "DOWN", 30),
    { samples: 1, wins: 1, losses: 0, accuracy: 100 }
  );
});

test("accuracy uses only the latest requested settled observations", () => {
  const rows = Array.from({ length: 40 }, (_, i) =>
    row("USD/JPY|OTC", "UP", i < 10 ? "LOSS" : "WIN", i + 1)
  );
  assert.deepEqual(
    calculateAccuracy(rows, "USD/JPY|OTC", 60000, "UP", 30),
    { samples: 30, wins: 30, losses: 0, accuracy: 100 }
  );
});

test("accuracy gate requires both the minimum sample and threshold", () => {
  assert.equal(passesAccuracyGate({ samples: 29, accuracy: 100 }, 30, 85), false);
  assert.equal(passesAccuracyGate({ samples: 30, accuracy: 84.99 }, 30, 85), false);
  assert.equal(passesAccuracyGate({ samples: 30, accuracy: 85 }, 30, 85), true);
});

test("journal trimming keeps recent outcomes per lane and rejects malformed rows", () => {
  const rows = Array.from({ length: 40 }, (_, i) =>
    row("EUR/USD|FOREX", "UP", i % 2 ? "WIN" : "LOSS", i + 1)
  );
  rows.push(
    row("EUR/USD|FOREX", "UP", "TIE", 41),
    row("EUR/USD|FOREX", "UP", "PENDING", 42),
    row("EUR/USD|OTC", "DOWN", "WIN", 43),
    { key: "bad", direction: "SIDEWAYS", result: "WIN", entryTime: 44, duration: 60000 },
    null
  );
  const trimmed = trimJournalRows(rows, 24000, 30, 5);
  const forex = trimmed.filter(x => x.key === "EUR/USD|FOREX");
  assert.equal(forex.filter(x => x.result === "WIN" || x.result === "LOSS").length, 30);
  assert.equal(forex.filter(x => x.result === "TIE").length, 1);
  assert.equal(forex.filter(x => x.result === "PENDING").length, 1);
  assert.equal(trimmed.some(x => x.key === "EUR/USD|OTC"), true);
  assert.equal(trimmed.some(x => x.direction === "SIDEWAYS"), false);
});

"use strict";

(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.BinoDexSignalJournal = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function trimJournalRows(rows, maxRows = 24000, laneSamples = 30, tieSamples = 5) {
    const lanes = new Map();
    for (const item of Array.isArray(rows) ? rows : []) {
      if (!item || typeof item !== "object" || !item.key ||
          !Number.isFinite(Number(item.duration)) ||
          (item.direction !== "UP" && item.direction !== "DOWN") ||
          !["WIN", "LOSS", "TIE", "PENDING"].includes(item.result)) continue;
      const laneKey = JSON.stringify([item.key, Number(item.duration), item.direction]);
      if (!lanes.has(laneKey)) lanes.set(laneKey, []);
      lanes.get(laneKey).push(item);
    }
    const retained = [];
    for (const lane of lanes.values()) {
      lane.sort((a, b) => Number(a.entryTime || 0) - Number(b.entryTime || 0));
      const settled = lane.filter(item => item.result === "WIN" || item.result === "LOSS");
      const ties = lane.filter(item => item.result === "TIE");
      const keep = new Set(settled.slice(-laneSamples));
      for (const item of ties.slice(-tieSamples)) keep.add(item);
      for (const item of lane) if (item.result === "PENDING") keep.add(item);
      for (const item of lane) if (keep.has(item)) retained.push(item);
    }
    retained.sort((a, b) => Number(a.entryTime || 0) - Number(b.entryTime || 0));
    return retained.length > maxRows ? retained.slice(-maxRows) : retained;
  }

  function calculateAccuracy(rows, key, duration, direction, sampleLimit = 30) {
    if (direction !== "UP" && direction !== "DOWN") {
      return { samples: 0, wins: 0, losses: 0, accuracy: 0 };
    }
    const settled = (Array.isArray(rows) ? rows : []).filter(item =>
      item && item.key === key && Number(item.duration) === Number(duration) &&
      item.direction === direction && (item.result === "WIN" || item.result === "LOSS")
    ).sort((a, b) => Number(a.entryTime || 0) - Number(b.entryTime || 0)).slice(-sampleLimit);
    const wins = settled.reduce((sum, item) => sum + (item.result === "WIN" ? 1 : 0), 0);
    return {
      samples: settled.length,
      wins,
      losses: settled.length - wins,
      accuracy: settled.length ? wins / settled.length * 100 : 0
    };
  }

  function passesAccuracyGate(stats, minSamples = 30, minAccuracy = 85) {
    return !!stats && stats.samples >= minSamples && stats.accuracy >= minAccuracy;
  }

  return { trimJournalRows, calculateAccuracy, passesAccuracyGate };
});

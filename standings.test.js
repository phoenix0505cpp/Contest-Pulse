const test = require("node:test");
const assert = require("node:assert/strict");
const { estimateRankDelta } = require("./standing-prediction.js");

test("estimates no change around the middle of a field", () => {
  assert.equal(estimateRankDelta(5, 9), 0);
});

test("estimates positive deltas for higher ranks and negative for lower ranks", () => {
  assert.ok(estimateRankDelta(1, 100) > 0);
  assert.ok(estimateRankDelta(100, 100) < 0);
  assert.ok(estimateRankDelta(20, 100) > estimateRankDelta(40, 100));
});

test("keeps extreme rank estimates bounded", () => {
  assert.ok(Math.abs(estimateRankDelta(1, 100000)) <= 200);
  assert.ok(Math.abs(estimateRankDelta(100000, 100000)) <= 200);
});

test("rejects invalid rank data", () => {
  assert.equal(estimateRankDelta(0, 100), null);
  assert.equal(estimateRankDelta(101, 100), null);
  assert.equal(estimateRankDelta(1.5, 100), null);
});

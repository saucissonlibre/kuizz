import test from "node:test";
import assert from "node:assert/strict";
import { getTimeLeft, shouldVibrate } from "../app/components/timer-utils.js";

const warning = (overrides = {}) => ({
  enabled: true,
  paused: false,
  deadline: 105_000,
  remaining: null,
  questionId: 2,
  warnedQuestionId: null,
  now: 100_000,
  ...overrides,
});

test("time left uses the paused remaining time and never becomes negative", () => {
  assert.equal(getTimeLeft(105_000, false, null, 100_000), 5000);
  assert.equal(getTimeLeft(105_000, true, 2500, 100_000), 2500);
  assert.equal(getTimeLeft(105_000, false, null, 110_000), 0);
});

test("answer warning starts at five seconds and stops at the deadline", () => {
  assert.equal(shouldVibrate(warning({ deadline: 105_001 })), false);
  assert.equal(shouldVibrate(warning()), true);
  assert.equal(shouldVibrate(warning({ deadline: 103_000 })), true);
  assert.equal(shouldVibrate(warning({ deadline: 100_000 })), false);
});

test("answer warning respects answers, pause and one warning per question", () => {
  assert.equal(shouldVibrate(warning({ enabled: false })), false);
  assert.equal(shouldVibrate(warning({ paused: true, remaining: 4000 })), false);
  assert.equal(shouldVibrate(warning({ warnedQuestionId: 2 })), false);
  assert.equal(shouldVibrate(warning({ questionId: 3, warnedQuestionId: 2 })), true);
});

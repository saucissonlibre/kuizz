import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { shuffleQuestion } from "../lib/game/questions.js";
import { FAST, clearTimers, endRoom, pauseRoom, publicState, resumeRoom, reveal, submitAnswer } from "../lib/game/engine.js";
import { rooms } from "../lib/game/rooms.js";
import party from "../lib/game/modes/party.js";
import { eloDelta } from "../lib/game/elo.js";
import { rateLimit } from "../lib/rate-limit.js";

function answerRoom() {
  return {
    phase: "question",
    players: new Map([
      ["alice", { name: "alice", score: 0 }],
      ["bob", { name: "bob", score: 0 }],
    ]),
    order: ["alice", "bob"],
    answers: new Map(),
    current: { options: ["a", "b", "c", "d"], answer: 2, deadline: Date.now() + 10_000 },
  };
}

function questionRoom(waitForQuestionEnd) {
  return {
    code: "P-QUESTION",
    mode: "party",
    phase: "question",
    host: "alice",
    players: new Map([
      ["alice", { name: "alice", theme: "arts", score: 0 }],
      ["bob", { name: "bob", theme: "arts", score: 0 }],
    ]),
    order: ["alice", "bob"],
    queue: [{}],
    numQuestions: 1,
    qIndex: 0,
    current: {
      options: ["a", "b", "c", "d"],
      answer: 2,
      deadline: Date.now() + 10_000,
      theme: "arts",
      owner: "alice",
      type: "text",
      prompt: "Question",
    },
    answers: new Map(),
    results: null,
    rounds: [],
    timers: [],
    config: { questionMs: 10_000, revealMs: 10_000, waitForQuestionEnd },
    meta: {},
    scoreRemaining: null,
  };
}

function endedRoom(scores) {
  return {
    code: "P-TEST",
    mode: "party",
    phase: "question",
    host: "alice",
    players: new Map(Object.entries(scores).map(([name, score]) => [name, { name, theme: null, score }])),
    order: Object.keys(scores),
    queue: [{}, {}],
    numQuestions: 2,
    qIndex: 1,
    timers: [],
    rounds: [],
    onEnd: null,
    config: {},
    meta: {},
  };
}

test("shuffling preserves every option and the correct answer", () => {
  const question = { options: ["a", "b", "c", "d"], answer: 2, prompt: "test" };
  for (let i = 0; i < 100; i++) {
    const shuffled = shuffleQuestion(question);
    assert.deepEqual([...shuffled.options].sort(), [...question.options].sort());
    assert.equal(shuffled.options[shuffled.answer], "c");
    assert.deepEqual(question.options, ["a", "b", "c", "d"]);
    assert.equal(question.answer, 2);
  }
});

test("true/false shuffling preserves the answer label", () => {
  for (let i = 0; i < 20; i++) {
    const shuffled = shuffleQuestion({ options: ["Vrai", "Faux"], answer: 1 });
    assert.equal(shuffled.options[shuffled.answer], "Faux");
  }
});

test("answer submission rejects invalid indexes and duplicate answers", () => {
  const room = answerRoom();
  for (const answer of [-1, 4, 99, 1.5, NaN, "1", null]) {
    assert.equal(submitAnswer(room, "alice", answer), false);
  }
  assert.equal(room.answers.size, 0);
  assert.equal(submitAnswer(room, "alice", 2), true);
  assert.equal(submitAnswer(room, "alice", 1), false);
  assert.equal(submitAnswer(room, "stranger", 1), false);
});

test("party waits for the question deadline before revealing the answer", () => {
  const room = questionRoom(true);
  assert.equal(submitAnswer(room, "alice", 2), true);
  assert.equal(submitAnswer(room, "bob", 1), true);
  assert.equal(room.phase, "question");
  assert.equal(publicState(room).question.answer, undefined);
  const remaining = room.scoreRemaining;
  assert.ok(remaining > 0 && remaining <= 10_000);

  reveal(room);
  clearTimers(room);
  const state = publicState(room);
  assert.equal(state.phase, "reveal");
  assert.equal(state.question.answer, 2);
  assert.equal(state.question.total, 10_000);
  assert.equal(state.results.alice.gained, 50 + Math.round((remaining / 10_000) * 50));
  assert.equal(state.results.bob.gained, 0);
});

test("modes without the party delay still reveal when everyone has answered", () => {
  const room = questionRoom(false);
  submitAnswer(room, "alice", 2);
  submitAnswer(room, "bob", 1);
  assert.equal(room.phase, "reveal");
  assert.equal(publicState(room).question.answer, 2);
  clearTimers(room);
});

test("party creation configures a ten-second reveal and a full question timer", () => {
  const room = party.create({ username: "alice", numQuestions: 3, questionMs: 20_000 });
  try {
    assert.equal(room.config.waitForQuestionEnd, true);
    assert.equal(room.config.revealMs, FAST ? 1500 : 10_000);
  } finally {
    clearTimers(room);
    rooms.delete(room.code);
  }
});

test("ties produce shared ranks and no arbitrary winner", () => {
  const room = endedRoom({ alice: 50, bob: 50, carol: 20 });
  endRoom(room);
  clearTimers(room);
  assert.equal(room.final.draw, true);
  assert.equal(room.final.winner, null);
  assert.deepEqual(room.final.winners, ["alice", "bob"]);
  assert.deepEqual(room.final.ranking.map((p) => p.rank), [1, 1, 3]);
});

test("a single leader is the only winner", () => {
  const room = endedRoom({ alice: 60, bob: 50 });
  endRoom(room);
  clearTimers(room);
  assert.equal(room.final.draw, false);
  assert.equal(room.final.winner, "alice");
  assert.deepEqual(room.final.winners, ["alice"]);
  assert.deepEqual(room.final.ranking.map((p) => p.rank), [1, 2]);
});

test("pause preserves the remaining duration in public state", () => {
  const room = {
    code: "P-PAUSE",
    mode: "party",
    phase: "question",
    host: "alice",
    players: new Map([["alice", { name: "alice", theme: null, score: 0 }]]),
    order: ["alice"],
    queue: [{}],
    numQuestions: 1,
    qIndex: 0,
    current: { options: ["a", "b"], answer: 0, deadline: Date.now() + 5000, theme: "arts" },
    answers: new Map(),
    timers: [],
    config: { questionMs: 10_000, revealMs: 5000 },
    meta: {},
  };
  assert.equal(pauseRoom(room), true);
  const state = publicState(room);
  assert.equal(state.phase, "paused");
  assert.ok(state.question.remaining > 0 && state.question.remaining <= 5000);
  assert.equal(resumeRoom(room), true);
  assert.ok(room.current.deadline > Date.now());
  clearTimers(room);
});

test("pause preserves the answer and remaining reveal time", () => {
  const room = questionRoom(true);
  submitAnswer(room, "alice", 2);
  submitAnswer(room, "bob", 1);
  reveal(room);

  assert.equal(pauseRoom(room), true);
  const paused = publicState(room);
  assert.equal(paused.phase, "paused");
  assert.equal(paused.question.answer, 2);
  assert.ok(paused.results);
  assert.ok(paused.question.remaining > 0 && paused.question.remaining <= 10_000);

  assert.equal(resumeRoom(room), true);
  assert.equal(room.phase, "reveal");
  assert.ok(room.revealDeadline > Date.now());
  clearTimers(room);
});

test("Elo deltas are always zero-sum", () => {
  for (const a of [800, 1200, 1800]) {
    for (const b of [800, 1200, 1800]) {
      for (const score of [0, 0.5, 1]) {
        const delta = eloDelta(a, b, score);
        assert.equal(delta.a + delta.b, 0);
      }
    }
  }
});

test("rate limits reject excess requests and isolate keys", () => {
  const req = { headers: new Headers({ "x-forwarded-for": "127.0.0.1" }) };
  const key = `test-${randomUUID()}`;
  assert.equal(rateLimit(req, key, 2).ok, true);
  assert.equal(rateLimit(req, key, 2).ok, true);
  assert.equal(rateLimit(req, key, 2).ok, false);
  assert.equal(rateLimit(req, `${key}-other`, 2).ok, true);
});

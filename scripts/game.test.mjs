import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { shuffleQuestion } from "../lib/game/questions.js";
import { clearTimers, endRoom, pauseRoom, publicState, resumeRoom, reveal, submitAnswer } from "../lib/game/engine.js";
import { eloDelta } from "../lib/game/elo.js";
import { rateLimit } from "../lib/rate-limit.js";
import party, { MAX_PARTY_QUESTIONS } from "../lib/game/modes/party.js";
import duel from "../lib/game/modes/duel.js";
import { questionKey } from "../lib/game/history.js";
import { PASS_ANSWER } from "../lib/game/pass.js";
import { rooms } from "../lib/game/rooms.js";
import { ALL_QUESTIONS, questionsByTheme } from "../lib/questions/loader.js";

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

test("correct answers score using each player's own response time", (t) => {
  let now = 1_000_000;
  t.mock.method(Date, "now", () => now);
  const room = {
    ...answerRoom(),
    code: "P-SCORE",
    queue: [{}],
    numQuestions: 1,
    timers: [],
    config: { questionMs: 10_000, revealMs: 5000 },
    rounds: [],
  };
  room.current = { ...room.current, deadline: now + 10_000, theme: "arts", owner: "alice" };
  t.after(() => clearTimers(room));

  assert.equal(submitAnswer(room, "alice", 2), true);
  now += 4_000;
  assert.equal(submitAnswer(room, "bob", 2), true);

  assert.equal(room.phase, "reveal");
  assert.equal(room.results.alice.gained, 100);
  assert.equal(room.results.bob.gained, 80);
});

test("killer mode penalizes wrong and missing answers", () => {
  for (const killer of [false, true]) {
    const room = {
      ...answerRoom(),
      code: `P-KILLER-${killer}`,
      mode: "party",
      queue: [{}],
      numQuestions: 1,
      timers: [],
      config: { questionMs: 10_000, revealMs: 5000, killer },
      rounds: [],
      meta: {},
    };
    room.current = { ...room.current, deadline: Date.now() + 10_000, theme: "arts", owner: "alice" };
    try {
      assert.equal(submitAnswer(room, "alice", 0), true);
      reveal(room);
      assert.equal(room.results.alice.correct, false);
      assert.equal(room.results.alice.gained, killer ? -50 : 0);
      assert.equal(room.players.get("alice").score, killer ? -50 : 0);
      assert.equal(room.results.bob.answered, false);
      assert.equal(room.results.bob.gained, killer ? -50 : 0);
      assert.equal(room.players.get("bob").score, killer ? -50 : 0);
    } finally {
      clearTimers(room);
    }
  }
});

test("je ne sais pas is free in killer mode and refused elsewhere", () => {
  for (const freeText of [false, true]) {
    const room = {
      ...answerRoom(),
      code: "P-PASS",
      mode: "party",
      queue: [{}],
      timers: [],
      config: { questionMs: 10_000, revealMs: 5000, killer: true },
    };
    if (freeText) room.current = { ...room.current, freeText, acceptedAnswers: ["Queen"] };
    try {
      assert.equal(submitAnswer(room, "alice", PASS_ANSWER), true);
      assert.equal(submitAnswer(room, "alice", freeText ? "Queen" : 2), false);
      reveal(room);
      assert.deepEqual(room.results.alice, { correct: false, gained: 0, answered: true, passed: true, answer: null, ms: null });
      assert.equal(room.results.bob.gained, -50);
    } finally {
      clearTimers(room);
    }
  }
  assert.equal(submitAnswer(answerRoom(), "alice", PASS_ANSWER), false);
});

test("consecutive parties do not repeat questions while fresh ones remain", () => {
  const seen = new Set();
  const pool = new Set(questionsByTheme("mythology").filter((q) => q.level === "easy").map(questionKey)).size;
  for (let game = 0; game < Math.floor(pool / 5); game++) {
    const room = party.create({ username: "alice", numQuestions: 5, questionMs: 1000, levels: "easy" });
    try {
      party.actions.pickTheme(room, { username: "alice", theme: "mythology" });
      party.actions.start(room, { username: "alice" });
      for (const q of room.queue) {
        assert.ok(!seen.has(questionKey(q)), q.prompt);
        seen.add(questionKey(q));
      }
    } finally {
      clearTimers(room);
      rooms.delete(room.code);
    }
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

test("party question count is capped at 50 on the server", () => {
  const room = party.create({ username: "alice", numQuestions: 500, questionMs: 1000 });
  try {
    assert.equal(MAX_PARTY_QUESTIONS, 50);
    assert.equal(room.numQuestions, 50);
  } finally {
    clearTimers(room);
    rooms.delete(room.code);
  }
});

test("party killer mode is opt-in and exposed in public state", () => {
  const classic = party.create({ username: "alice", numQuestions: 3, questionMs: 1000 });
  const killer = party.create({ username: "alice", numQuestions: 3, questionMs: 1000, killer: true });
  try {
    assert.equal(classic.config.killer, false);
    assert.equal(publicState(classic).killer, false);
    assert.equal(killer.config.killer, true);
    assert.equal(publicState(killer).killer, true);
  } finally {
    clearTimers(classic);
    clearTimers(killer);
    rooms.delete(classic.code);
    rooms.delete(killer.code);
  }
});

test("party level filters every drawn question and defaults to medium", () => {
  for (const level of ["easy", "medium", "hard"]) {
    const room = party.create({ username: "alice", numQuestions: 20, questionMs: 1000, levels: level });
    try {
      party.actions.pickTheme(room, { username: "alice", theme: "arts" });
      assert.equal(party.actions.start(room, { username: "alice" }), true);
      assert.deepEqual(room.meta.levels, [level]);
      assert.deepEqual(publicState(room).levels, [level]);
      assert.ok(room.queue.every((q) => q.level === level));
    } finally {
      clearTimers(room);
      rooms.delete(room.code);
    }
  }
  const room = party.create({ username: "alice", numQuestions: 3, questionMs: 1000, levels: "expert" });
  try {
    assert.deepEqual(room.meta.levels, ["medium"]);
    assert.deepEqual(publicState(room).levels, ["medium"]);
  } finally {
    clearTimers(room);
    rooms.delete(room.code);
  }
});

test("a 50-question party draws unique questions and reveals answers only at reveal", () => {
  const room = party.create({ username: "alice", numQuestions: 50, questionMs: 1000 });
  try {
    party.actions.join(room, { username: "bob" });
    party.actions.pickTheme(room, { username: "alice", theme: "arts" });
    party.actions.pickTheme(room, { username: "bob", theme: "arts" });
    assert.equal(party.actions.start(room, { username: "alice" }), true);
    assert.equal(room.queue.length, 50);
    assert.ok(room.queue.every((q) => q.theme === "arts"));
    const keys = room.queue.map((q) => `${q.theme}:${q.prompt}:${q.visual ?? ""}`);
    assert.equal(new Set(keys).size, 50);

    const initial = publicState(room);
    assert.equal(initial.question.answer, undefined);
    assert.equal(initial.results, undefined);
    assert.equal(submitAnswer(room, "alice", 0), true);
    const during = publicState(room);
    assert.equal(during.question.answer, undefined);
    assert.equal(during.results, undefined);
    assert.deepEqual(during.question.answered, ["alice"]);

    reveal(room);
    const revealed = publicState(room);
    assert.equal(revealed.question.answer, room.current.answer);
    assert.equal(revealed.results.alice.answer, 0);
    assert.equal(revealed.results.bob.answer, null);
    assert.equal(revealed.results.bob.answered, false);
  } finally {
    clearTimers(room);
    rooms.delete(room.code);
  }
});

test("random party questions are drawn across themes", (t) => {
  const room = party.create({ username: "alice", numQuestions: 3, questionMs: 1000, levels: "medium" });
  t.after(() => {
    clearTimers(room);
    rooms.delete(room.code);
  });
  party.actions.pickTheme(room, { username: "alice", theme: "random" });
  const randomValues = [0, 0.5, 0.999999, 0.5, 0.5, 0.5];
  t.mock.method(Math, "random", () => randomValues.shift() ?? 0);

  assert.equal(party.actions.start(room, { username: "alice" }), true);
  assert.equal(room.players.get("alice").theme, "random");
  assert.ok(room.queue.every((q) => q.theme !== "random" && q.level === "medium"));
  assert.ok(new Set(room.queue.map((q) => q.theme)).size > 1);
  assert.equal(new Set(room.queue.map((q) => `${q.theme}:${q.prompt}:${q.visual ?? ""}`)).size, 3);
  for (const question of room.queue) {
    assert.ok(ALL_QUESTIONS.some((original) =>
      original.theme === question.theme && original.prompt === question.prompt && original.visual === question.visual
    ));
  }
});

test("random duel questions are drawn across themes without duplicates", (t) => {
  const room = {
    code: "D-RANDOM-TEST",
    mode: "duel",
    phase: "lobby",
    host: "alice",
    players: new Map([
      ["alice", { name: "alice", theme: "random", score: 0 }],
      ["bob", { name: "bob", theme: "arts", score: 0 }],
    ]),
    order: ["alice", "bob"],
    queue: [],
    qIndex: -1,
    numQuestions: 4,
    current: null,
    answers: new Map(),
    results: null,
    final: null,
    timers: [],
    config: { questionMs: 1000, revealMs: 1000 },
    meta: { levels: ["medium"] },
  };
  t.after(() => clearTimers(room));
  const randomValues = [0, 0.5, 0, 0.5, 0.999999, 0.5];
  t.mock.method(Math, "random", () => randomValues.shift() ?? 0);

  assert.equal(duel.actions.start(room, { username: "alice" }), true);
  const randomQuestions = room.queue.filter((q) => q.owner === "alice");
  assert.equal(randomQuestions.length, 2);
  assert.ok(randomQuestions.every((q) => q.theme !== "random" && q.level === "medium"));
  assert.ok(new Set(randomQuestions.map((q) => q.theme)).size > 1);
  assert.ok(room.queue.filter((q) => q.owner === "bob").every((q) => q.theme === "arts"));
  assert.equal(new Set(room.queue.map((q) => `${q.theme}:${q.prompt}:${q.visual ?? ""}`)).size, 4);
});

test("question drawing never recycles an exhausted theme", () => {
  const room = party.create({ username: "alice", numQuestions: 3, questionMs: 1000 });
  try {
    party.actions.pickTheme(room, { username: "alice", theme: "arts" });
    room.numQuestions = questionsByTheme("arts").length + 1;
    assert.throws(() => party.actions.start(room, { username: "alice" }), /Plus de questions disponibles/);
    assert.equal(room.phase, "lobby");
  } finally {
    clearTimers(room);
    rooms.delete(room.code);
  }
});

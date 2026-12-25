import test from "node:test";
import assert from "node:assert/strict";
import party from "../lib/game/modes/party.js";
import { duelConfig } from "../lib/game/modes/duel.js";
import { clearTimers, roomLevels } from "../lib/game/engine.js";
import { rooms } from "../lib/game/rooms.js";
import { computeHighlights } from "../lib/game/highlights.js";
import { cleanLevels, isMediaType, levelsLabel } from "../lib/questions/types.js";

function play(theme, options) {
  const room = party.create({ username: "alice", questionMs: 1000, ...options });
  try {
    party.actions.pickTheme(room, { username: "alice", theme });
    party.actions.start(room, { username: "alice" });
    return room.queue;
  } finally {
    clearTimers(room);
    rooms.delete(room.code);
  }
}

test("levels accept a list, a single id or anything else", () => {
  assert.deepEqual(cleanLevels(["hard", "easy", "nope", "easy"]), ["easy", "hard"]);
  assert.deepEqual(cleanLevels("hard"), ["hard"]);
  for (const value of [undefined, null, [], ["nope"], "nope", 3, {}]) assert.deepEqual(cleanLevels(value), ["medium"]);
  assert.equal(levelsLabel(["easy", "hard"]), "Facile + Difficile");
  assert.equal(levelsLabel(["easy", "medium", "hard"]), "Tous niveaux");
});

test("rooms and duel invitations from before several levels keep theirs", () => {
  assert.deepEqual(roomLevels({ meta: { level: "hard" } }), ["hard"]);
  assert.deepEqual(duelConfig({ level: "easy" }).levels, ["easy"]);
  assert.deepEqual(duelConfig({ levels: ["easy", "hard"] }).levels, ["easy", "hard"]);
});

test("a party shares its questions evenly between the chosen levels", () => {
  const queue = play("arts", { numQuestions: 20, levels: ["easy", "hard"] });
  assert.equal(queue.filter((q) => q.level === "easy").length, 10);
  assert.equal(queue.filter((q) => q.level === "hard").length, 10);
});

test("most drawn questions show or play something", () => {
  const drawn = Array.from({ length: 6 }, () => play("random", { numQuestions: 50, levels: ["easy", "medium", "hard"] })).flat();
  const share = drawn.filter((q) => isMediaType(q.type)).length / drawn.length;
  assert.ok(share > 0.55 && share < 0.92, `media share ${share}`);
});

const result = (correct, extra = {}) => ({ correct, gained: correct ? 80 : 0, answered: true, passed: false, answer: 0, ms: 5000, ...extra });
const highlights = (rows, options = {}) => {
  const names = Object.keys(rows);
  const rounds = rows[names[0]].map((_, i) => ({
    theme: options.themes?.[i] ?? "arts",
    type: "text",
    owner: names[0],
    results: Object.fromEntries(names.map((name) => [name, rows[name][i]])),
  }));
  const ranking = names
    .map((name) => ({ name, score: rows[name].reduce((sum, r) => sum + r.gained, 0) }))
    .sort((a, b) => b.score - a.score)
    .map((p, i) => ({ ...p, rank: i + 1 }));
  return computeHighlights({ rounds, ranking, questionMs: 20000 });
};
const titles = (h, name) => h.awards.filter((a) => a.player === name).map((a) => a.title);

test("highlights reward a perfect category and spot a final collapse", () => {
  const ok = result(true);
  const ko = result(false);
  const h = highlights({
    alice: [ok, ok, ok, ok, ok, ok, ok, ok],
    bob: [ok, ok, ok, ok, ok, ko, ko, ko],
    carol: [ko, ok, ko, ok, ko, ok, ko, ok],
  });
  assert.ok(titles(h, "alice").includes("100 % dans une catégorie"));
  assert.ok(titles(h, "bob").includes("Effondrement dans le dernier sprint"));
  assert.ok(titles(h, "carol").length >= 1);
  assert.deepEqual(h.stats.find((s) => s.name === "bob"), { name: "bob", asked: 8, correct: 5, averageMs: 5000, streak: 5 });
});

test("highlights count penalties, passes and silences", () => {
  const h = highlights({
    alice: Array(4).fill(result(false, { gained: -50 })),
    bob: Array(4).fill(result(false, { passed: true, answer: null, ms: null })),
    carol: Array(4).fill(result(false, { answered: false, answer: null, ms: null })),
  });
  assert.ok(titles(h, "alice").includes("Donateur officiel"));
  assert.ok(titles(h, "bob").includes("Champion du « je ne sais pas »"));
  assert.ok(titles(h, "carol").includes("Le fantôme"));
  assert.equal(h.stats.find((s) => s.name === "bob").averageMs, null);
  assert.equal(h.stats.find((s) => s.name === "carol").averageMs, null);
});

test("highlights cope with a game ended at once and with a lone player", () => {
  assert.deepEqual(computeHighlights({ rounds: [], ranking: [{ name: "alice", score: 0, rank: 1 }], questionMs: 1000 }), { awards: [], stats: [] });
  const solo = highlights({ alice: [result(true), result(false)] });
  assert.equal(titles(solo, "alice").length, 1);
  assert.doesNotMatch(JSON.stringify(solo), /undefined|NaN|null,"text/);
});

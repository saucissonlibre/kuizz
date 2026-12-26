import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

process.env.KUIZZ_FAST = "1";
// Saving rooms must not touch the real database.
const dataDir = mkdtempSync(path.join(tmpdir(), "kuizz-weakest-"));
process.env.KUIZZ_DATA_DIR = dataDir;
test.after(() => rmSync(dataDir, { recursive: true, force: true }));

const { clearTimers, endRoom, publicState } = await import("../lib/game/engine.js");
const { default: party } = await import("../lib/game/modes/party.js");
const { default: weakest, CHAIN, activeNames, finalWinner } = await import("../lib/game/modes/weakest.js");
const { serializeRoom } = await import("../lib/game/persist.js");
const { rooms } = await import("../lib/game/rooms.js");
const { PASS_ANSWER } = await import("../lib/game/pass.js");

const act = (room, action, username, payload = {}) => room && (room.mode === "party" ? party : weakest).actions[action](room, { username, ...payload });
const cleanup = (t, room) => t.after(() => {
  clearTimers(room);
  rooms.delete(room.code);
});

// ---------- teams ----------

function teamParty(t, names, options = {}) {
  const room = party.create({ username: names[0], numQuestions: 3, questionMs: 4000, teams: 2, ...options });
  cleanup(t, room);
  for (const name of names.slice(1)) act(room, "join", name);
  return room;
}

test("newcomers join the smallest team, and can change", (t) => {
  const room = teamParty(t, ["ana", "bob", "cid", "dan"]);
  assert.deepEqual([...room.players.values()].map((p) => p.team), ["red", "blue", "red", "blue"]);
  assert.equal(act(room, "pickTeam", "ana", { team: "blue" }), true);
  assert.equal(act(room, "pickTeam", "ana", { team: "green" }), false);
  assert.equal(act(room, "mixTeams", "bob"), false);
  assert.equal(act(room, "mixTeams", "ana"), true);
  assert.deepEqual(publicState(room).teams.map((team) => team.players.length), [2, 2]);
});

test("a team scores the average of its players, mistakes included", (t) => {
  const room = teamParty(t, ["ana", "bob", "cid"]);
  act(room, "start", "ana");
  room.current = { ...room.current, type: "text", freeText: false, options: ["a", "b"], answer: 0 };
  act(room, "answer", "ana", { answer: 0 });
  act(room, "answer", "cid", { answer: 1 });
  act(room, "answer", "bob", { answer: PASS_ANSWER });
  assert.equal(room.phase, "reveal");
  assert.equal(room.results.cid.gained, -25);
  assert.equal(room.results.bob.gained, 0);
  const red = publicState(room).teams.find((team) => team.id === "red");
  assert.equal(red.score, Math.round((room.results.ana.gained - 25) / 2));
  endRoom(room);
  assert.equal(room.final.winner, "Les Rouges");
  assert.equal(room.final.teams.length, 2);
  assert.ok(room.final.awards.some((a) => a.title.startsWith("Porte l'équipe")));
});

test("a team game needs two teams, and killer keeps its own penalty", (t) => {
  const room = teamParty(t, ["ana", "bob"], { killer: true });
  act(room, "pickTeam", "bob", { team: "red" });
  assert.throws(() => act(room, "start", "ana"), /deux équipes/);
  act(room, "pickTeam", "bob", { team: "blue" });
  act(room, "start", "ana");
  // A free-text question takes a string, the others an option.
  const { freeText, answer } = room.current;
  act(room, "answer", "ana", { answer: freeText ? "zzz" : (answer + 1) % 2 });
  if (room.phase === "question") act(room, "next", "ana");
  assert.equal(room.results.ana.gained, -50);
  assert.equal(room.results.bob.gained, 0);
});

test("without teams, a wrong answer still costs nothing", (t) => {
  const room = teamParty(t, ["ana"], { teams: 0 });
  act(room, "start", "ana");
  assert.equal(act(room, "answer", "ana", { answer: PASS_ANSWER }), false);
  assert.equal(publicState(room).teams, null);
});

// ---------- maillon faible ----------

function chainGame(t, names = ["ana", "bob", "cid", "dan"], options = {}) {
  const room = weakest.create({ username: names[0], questionMs: 60_000, roundMs: 600_000, ...options });
  cleanup(t, room);
  for (const name of names.slice(1)) act(room, "join", name);
  act(room, "start", names[0]);
  room.order = [...names];
  room.wl.next = names[0];
  return room;
}

const go = (room) => act(room, "next", room.host);
function play(room, right) {
  if (room.phase !== "question") go(room);
  assert.equal(room.phase, "question");
  const { player, answer, options, id } = room.wl.current;
  assert.equal(act(room, "answer", player, { answer: right ? answer : (answer + 1) % options.length, question: id }), true);
  return player;
}
function toVote(room) {
  if (room.phase !== "reveal") play(room, true);
  room.wl.roundDeadline = Date.now() - 1;
  go(room);
  assert.equal(room.phase, "vote");
}
function eliminate(room, target) {
  toVote(room);
  for (const name of [...room.wl.candidates]) act(room, "vote", name, { target: name === target ? "" : target });
  assert.equal(room.phase, "verdict");
}

test("players answer in turn; a mistake loses what is not banked", (t) => {
  const room = chainGame(t);
  assert.equal(play(room, true), "ana");
  assert.equal(act(room, "bank", "ana"), false, "only the next player can bank");
  assert.equal(play(room, true), "bob");
  assert.equal(act(room, "bank", "cid"), true);
  assert.equal(room.wl.pot, CHAIN[1]);
  assert.equal(act(room, "bank", "cid"), false, "nothing left to bank");
  assert.equal(play(room, true), "cid");
  go(room);
  assert.equal(act(room, "bank", "dan"), false, "too late once the question is up");
  assert.equal(play(room, false), "dan");
  assert.equal(room.wl.result.lost, CHAIN[0]);
  assert.equal(room.wl.chain, 0);
  assert.equal(room.wl.pot, CHAIN[1]);
  assert.equal(play(room, true), "ana");
});

test("nobody is asked about the theme they picked, and the TV knows who is next", (t) => {
  const names = ["ana", "bob", "cid"];
  const room = weakest.create({ username: "ana", questionMs: 60_000, roundMs: 600_000 });
  cleanup(t, room);
  for (const name of names.slice(1)) act(room, "join", name);
  const themes = { ana: "animals", bob: "science", cid: "history" };
  for (const name of names) act(room, "pickTheme", name, { theme: themes[name] });
  act(room, "start", "ana");
  const asked = new Set();
  for (let i = 0; i < 45; i++) {
    const player = play(room, true);
    assert.notEqual(room.wl.current.theme, themes[player]);
    asked.add(room.wl.current.theme);
    const { turns } = publicState(room).weakest;
    assert.equal(turns[0], room.wl.next);
    assert.deepEqual([...turns].sort(), names);
  }
  assert.deepEqual([...asked].sort(), Object.values(themes).sort());
  eliminate(room, "cid");
  assert.equal(act(room, "comeback", "cid"), true);
  assert.notEqual(room.wl.comebacks.cid.question.theme, "history");
  assert.equal(publicState(room).weakest.turns.includes("cid"), false);
});

test("a full chain goes to the bank on its own", (t) => {
  const room = chainGame(t);
  for (let i = 0; i < CHAIN.length; i++) play(room, true);
  assert.equal(room.wl.pot, CHAIN.at(-1));
  assert.equal(room.wl.chain, 0);
});

test("only the player whose turn it is can answer, and only the question shown", (t) => {
  const room = chainGame(t);
  go(room);
  assert.equal(act(room, "answer", "bob", { answer: 0 }), false);
  assert.equal(act(room, "answer", "ana", { answer: 0, question: -5 }), false);
  assert.equal(publicState(room).weakest.question.answer, undefined);
});

test("the vote sends the most designated player away", (t) => {
  const room = chainGame(t);
  toVote(room);
  assert.equal(act(room, "vote", "ana", { target: "ana" }), false);
  assert.equal(act(room, "vote", "ana", { target: "nobody" }), false);
  act(room, "vote", "ana", { target: "bob" });
  assert.deepEqual(publicState(room).weakest.vote.voted, ["ana"]);
  assert.equal(JSON.stringify(publicState(room)).includes('"votes"'), false, "votes stay secret");
  act(room, "vote", "bob", { target: "cid" });
  act(room, "vote", "cid", { target: "bob" });
  act(room, "vote", "dan", { target: "bob" });
  assert.equal(room.wl.verdict.out, "bob");
  assert.deepEqual(activeNames(room), ["ana", "cid", "dan"]);
  go(room);
  assert.equal(room.wl.round, 2);
});

test("ties go to the strongest link, and sparing everybody is possible", (t) => {
  const room = chainGame(t);
  play(room, true);
  play(room, false);
  toVote(room);
  assert.equal(room.wl.strongest, "ana");
  assert.equal(room.wl.verdict, null);
  act(room, "vote", "ana", { target: "cid" });
  act(room, "vote", "bob", { target: "cid" });
  act(room, "vote", "cid", { target: "bob" });
  act(room, "vote", "dan", { target: "bob" });
  assert.equal(room.wl.verdict.out, "cid");
  assert.equal(room.wl.verdict.tie, true);
  go(room);
  toVote(room);
  act(room, "vote", "ana", { target: "bob" });
  act(room, "vote", "bob", { target: "" });
  act(room, "vote", "dan", { target: "" });
  assert.equal(room.wl.verdict.out, null);
});

test("an eliminated player comes back after a flawless minute, and only then", (t) => {
  const room = chainGame(t);
  assert.equal(act(room, "comeback", "bob"), false, "still in the game");
  eliminate(room, "bob");
  assert.equal(act(room, "comeback", "bob"), true);
  const attempt = () => room.wl.comebacks.bob;
  const reply = (right) => {
    const { id, answer, options } = attempt().question;
    return act(room, "answer", "bob", { answer: right ? answer : (answer + 1) % options.length, question: id });
  };
  assert.equal(reply(true), true);
  assert.equal(attempt().done, 1);
  assert.equal(publicState(room).weakest.comebacks.bob.question.answer, undefined);
  reply(false);
  assert.equal(attempt().question, undefined);
  assert.equal(act(room, "comeback", "bob"), false, "has to catch their breath");
  attempt().lockedUntil = 0;
  assert.equal(act(room, "comeback", "bob"), true);
  attempt().goal = Date.now() - 1;
  assert.ok(room.wl.out.bob, "the clock alone is not enough");
  reply(true);
  assert.deepEqual(activeNames(room), ["ana", "bob", "cid", "dan"]);
  assert.match(room.wl.news.text, /bob/);
});

test("an unanswered comeback question ends the attempt", async (t) => {
  const room = chainGame(t);
  eliminate(room, "bob");
  act(room, "comeback", "bob");
  await new Promise((resolve) => setTimeout(resolve, 1300));
  assert.equal(room.wl.comebacks.bob.question, undefined);
  assert.equal(room.wl.comebacks.bob.failed.yours, null);
});

test("pausing freezes every clock", async (t) => {
  const room = chainGame(t);
  eliminate(room, "bob");
  act(room, "comeback", "bob");
  const before = { ...room.wl.comebacks.bob };
  const { deadline } = room.wl;
  act(room, "pause", "ana");
  assert.equal(act(room, "answer", "bob", { answer: 0 }), false);
  await new Promise((resolve) => setTimeout(resolve, 60));
  act(room, "resume", "ana");
  assert.ok(room.wl.deadline - deadline >= 50);
  assert.ok(room.wl.comebacks.bob.goal - before.goal >= 50);
});

test("the last two play a final for the pot", (t) => {
  const room = chainGame(t, ["ana", "bob", "cid"]);
  play(room, true);
  act(room, "bank", "bob");
  eliminate(room, "cid");
  go(room);
  assert.equal(room.wl.round, 2, "one last round leaves cid a chance to return");
  play(room, true);
  room.wl.roundDeadline = Date.now() - 1;
  go(room);
  assert.deepEqual([...room.wl.final.players].sort(), ["ana", "bob"]);
  assert.equal(act(room, "comeback", "cid"), false);
  const [first] = room.wl.final.players;
  while (room.phase !== "ended") {
    if (room.phase !== "question") go(room);
    if (room.phase === "question") play(room, room.wl.current.player === first);
  }
  assert.equal(room.final.winner, first);
  assert.equal(room.final.pot, room.wl.pot);
  assert.equal(room.final.ranking.at(-1).name, "cid");
  assert.equal(room.final.awards[0].title, "Le maillon fort");
});

test("the final ends early when it cannot be caught up, or by sudden death", () => {
  const players = ["a", "b"];
  const run = (a, b) => finalWinner({ players, answers: { a: a.map(Boolean), b: b.map(Boolean) } });
  assert.equal(run([1, 1, 1], [0, 0, 0]), "a");
  assert.equal(run([1, 1], [0, 0]), null);
  assert.equal(run([1, 0, 0, 0, 0], [1, 0, 0, 0, 0]), null);
  assert.equal(run([1, 0, 0, 0, 0, 1], [1, 0, 0, 0, 0]), null);
  assert.equal(run([1, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 1]), "b");
  assert.ok(run(Array(10).fill(1), Array(10).fill(1)));
});

test("someone leaving never blocks the game", (t) => {
  const room = chainGame(t);
  go(room);
  act(room, "pause", "ana");
  room.wl.current.player = "bob";
  act(room, "leave", "bob");
  assert.equal(room.phase, "paused");
  assert.equal(room.wl.current.player, "cid");
  act(room, "resume", "ana");
  toVote(room);
  act(room, "vote", "ana", { target: "dan" });
  act(room, "vote", "cid", { target: "dan" });
  act(room, "leave", "dan");
  assert.equal(room.phase, "verdict");
  assert.equal(room.wl.verdict.out, null);
  act(room, "leave", "cid");
  assert.equal(room.phase, "ended");
  assert.equal(room.final.winner, "ana");
});

test("needs three players, and can be saved", (t) => {
  const small = weakest.create({ username: "ana" });
  cleanup(t, small);
  act(small, "join", "bob");
  assert.throws(() => act(small, "start", "ana"), /3 joueurs/);
  const room = chainGame(t);
  assert.deepEqual(JSON.parse(JSON.stringify(serializeRoom(room))).wl, JSON.parse(JSON.stringify(room.wl)));
});

test("a game nobody touches still reaches its end", async (t) => {
  const room = weakest.create({ username: "ana", questionMs: 500, roundMs: 1000, rounds: 2 });
  cleanup(t, room);
  for (const name of ["bob", "cid"]) act(room, "join", name);
  act(room, "start", "ana");
  const seen = new Set();
  for (let i = 0; i < 600 && room.phase !== "ended"; i++) {
    seen.add(room.phase);
    const { final } = room.wl;
    // Skips most of a sudden death that nobody wins.
    if (final && final.answers[final.players[0]].length === 1) for (const name of final.players) while (final.answers[name].length < 8) final.answers[name].push(false);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.equal(room.phase, "ended");
  for (const phase of ["intro", "question", "reveal", "vote", "verdict"]) assert.ok(seen.has(phase), phase);
});

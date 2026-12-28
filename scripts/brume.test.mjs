import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

process.env.KUIZZ_FAST = "1";
const dataDir = mkdtempSync(path.join(tmpdir(), "kuizz-brume-"));
process.env.KUIZZ_DATA_DIR = dataDir;
test.after(() => rmSync(dataDir, { recursive: true, force: true }));

const { clearTimers, publicState } = await import("../lib/game/engine.js");
const { default: brume, arm, secretOf } = await import("../lib/game/modes/brume.js");
const { CARDS, NEIGHBOURS, DETECTIVES, NODES, PLACE_IDS, SUSPECTS, TOOLS, destinations, wayTo } = await import("../lib/game/brume/board.js");
const { serializeRoom } = await import("../lib/game/persist.js");

const act = (room, action, username, payload = {}) => brume.actions[action](room, { username, ...payload });

function game(names = ["ana", "bob", "cid"], options = {}) {
  const room = brume.create({ username: names[0], questionMs: 300_000, ...options });
  for (const name of names.slice(1)) assert.equal(act(room, "join", name), true);
  assert.equal(act(room, "start", names[0]), true);
  assert.equal(room.phase, "intro");
  if (!options.film) assert.equal(act(room, "next", names[0]), true);
  return room;
}
const turnOf = (room) => room.br.turn;
const place = (room, name, id) => { room.br.pos[room.br.players[name].role] = id; };
const end = (room) => clearTimers(room);
const wrong = (room) => ({ ...room.br.solution, tool: TOOLS.find((t) => t.id !== room.br.solution.tool).id });

test("every place can be reached and paths follow the board", () => {
  for (const from of Object.keys(NODES)) {
    for (const id of PLACE_IDS) {
      if (id === from) continue;
      const way = wayTo(from, id);
      assert.equal(way.at(-1), id);
      way.forEach((step, i) => assert.ok(NEIGHBOURS[i ? way[i - 1] : from].includes(step)));
    }
  }
  const [nearest] = destinations("phare", 12);
  assert.equal(nearest.reached, true);
});

test("the cards are dealt without the solution", () => {
  const room = game();
  const dealt = Object.values(room.br.players).flatMap((p) => p.hand);
  assert.equal(new Set([...dealt, ...Object.values(room.br.solution)]).size, CARDS.length);
  assert.equal(dealt.length, CARDS.length - 3);
  end(room);
});

test("six players at most, each with their own character", () => {
  const room = brume.create({ username: "a" });
  assert.throws(() => act(room, "start", "a"));
  for (const name of ["b", "c", "d", "e", "f"]) assert.equal(act(room, "join", name), true);
  assert.equal(act(room, "join", "g"), false);
  assert.equal(new Set(Object.values(room.br.players).map((p) => p.role)).size, 6);
  assert.equal(act(room, "role", "a", { role: room.br.players.b.role }), false);
  end(room);
});

test("players are detectives, never suspects", () => {
  const room = game();
  for (const { role } of Object.values(room.br.players)) {
    assert.ok(DETECTIVES.some((d) => d.id === role));
    assert.equal(SUSPECTS.some((s) => s.id === role), false);
  }
  assert.equal(Object.keys(room.br.pos).length, 3);
  // A game saved by the first version, where players were suspects, is refused.
  room.br.players.ana.role = SUSPECTS[0].id;
  assert.throws(() => arm(room));
  end(room);
});

test("the rules come first, and somebody may leave meanwhile", () => {
  const room = game(["ana", "bob", "cid"], { film: true });
  assert.equal(publicState(room).brume.turn, null);
  assert.equal(act(room, "next", "bob"), false);
  assert.equal(act(room, "leave", "bob"), true);
  assert.equal(act(room, "pause", "ana") && act(room, "resume", "ana"), true);
  assert.equal(act(room, "next", "ana"), true);
  assert.equal(room.phase, "roll");
  end(room);
});

test("dice move a pawn, only on its turn", () => {
  const room = game();
  const name = turnOf(room);
  const other = room.order.find((n) => n !== name);
  assert.equal(act(room, "roll", other), false);
  assert.equal(act(room, "move", name, { place: "port" }), false);
  assert.equal(act(room, "roll", name), true);
  room.br.dice.values = [1, 1];
  assert.equal(act(room, "move", name, { place: "port" }), true);
  assert.equal(room.br.trip.path.length, 2);
  assert.equal(room.phase, "wrap");
  assert.equal(act(room, "done", name), true);
  assert.notEqual(turnOf(room), name);
  end(room);
});

test("a theory is contradicted in secret", () => {
  const room = game();
  const name = turnOf(room);
  const at = room.order.indexOf(name);
  const holder = room.order[(at + 2) % 3];
  const silent = room.order[(at + 1) % 3];
  const { solution, players } = room.br;
  // Only `holder` can answer, with a tool.
  const tool = TOOLS.find((t) => t.id !== solution.tool).id;
  for (const p of Object.values(players)) p.hand = p.hand.filter((id) => id !== tool);
  players[holder].hand.push(tool);
  place(room, name, solution.place);
  room.phase = "ask";
  const before = { ...room.br.pos };
  assert.equal(act(room, "ask", name, { suspect: solution.suspect, tool }), true);
  assert.equal(room.phase, "show");
  assert.equal(room.br.ask.holder, holder);
  assert.deepEqual(room.br.ask.empty, [silent]);
  assert.deepEqual(secretOf(room, holder).choices, [tool]);
  assert.equal(act(room, "show", holder, { card: solution.suspect }), false);
  assert.equal(act(room, "show", holder, { card: tool }), true);
  assert.deepEqual(secretOf(room, name).shown, { card: tool, from: holder });
  assert.equal(secretOf(room, silent).shown, null);
  assert.equal(secretOf(room, "stranger"), null);
  // A question moves nobody, and one cannot ask again without moving.
  assert.deepEqual(room.br.pos, before);
  room.phase = "roll";
  assert.equal(act(room, "ask", name, { suspect: solution.suspect, tool }), false);
  end(room);
});

test("the shared state never holds a secret", () => {
  const room = game();
  const name = turnOf(room);
  const { solution } = room.br;
  place(room, name, "port");
  room.phase = "ask";
  act(room, "ask", name, { suspect: SUSPECTS[0].id, tool: TOOLS[0].id });
  if (room.phase === "show") {
    const { holder } = room.br.ask;
    act(room, "show", holder, { card: secretOf(room, holder).choices[0] });
  }
  const { brume: view } = publicState(room);
  for (const key of ["solution", "hand", "seen", "card", "waiting"]) {
    assert.equal(JSON.stringify(view).includes(`"${key}":`), false, key);
  }
  assert.ok(solution);
  end(room);
});

test("a right accusation wins, a wrong one stops the investigation", () => {
  const room = game();
  const first = turnOf(room);
  assert.equal(act(room, "accuse", first, wrong(room)), true);
  assert.equal(room.br.players[first].out, true);
  const second = turnOf(room);
  assert.notEqual(second, first);
  assert.equal(act(room, "accuse", second, room.br.solution), true);
  assert.equal(room.phase, "ended");
  assert.equal(room.final.winner, second);
  assert.deepEqual(publicState(room).final.solution, room.br.solution);
  end(room);
});

test("the last investigator wins", () => {
  const room = game(["ana", "bob"]);
  const first = turnOf(room);
  act(room, "accuse", first, wrong(room));
  assert.equal(room.phase, "ended");
  assert.notEqual(room.final.winner, first);
  end(room);
});

test("the ferry only links docks", () => {
  const room = game();
  const name = turnOf(room);
  assert.equal(act(room, "ferry", name, { place: "port" }), false);
  place(room, name, "port");
  assert.equal(act(room, "ferry", name, { place: "moulin" }), false);
  assert.equal(act(room, "ferry", name, { place: "cafe" }), true);
  assert.equal(room.phase, "ask");
  end(room);
});

test("somebody leaving, on their turn or while asked, does not block the game", () => {
  const room = game(["ana", "bob", "cid", "dan"]);
  let quitter = turnOf(room);
  while (quitter === room.host) {
    act(room, "next", "ana");
    quitter = turnOf(room);
  }
  const expected = room.order[(room.order.indexOf(quitter) + 1) % 4];
  const { hand } = room.br.players[quitter];
  assert.equal(act(room, "leave", quitter), true);
  assert.equal(turnOf(room), expected);
  assert.deepEqual(room.br.open, hand);

  const holder = room.order.find((n) => n !== room.host && n !== turnOf(room)) ;
  const card = room.br.players[holder].hand.find((id) => TOOLS.some((t) => t.id === id)) ?? TOOLS[0].id;
  const asker = turnOf(room);
  for (const p of Object.values(room.br.players)) p.hand = [];
  room.br.players[holder].hand = [card];
  place(room, asker, "port");
  room.phase = "ask";
  act(room, "ask", asker, { suspect: SUSPECTS[0].id, tool: card });
  assert.equal(room.br.ask.holder, holder);
  act(room, "kick", room.host, { target: holder });
  assert.equal(room.phase, "wrap");
  assert.equal(room.br.ask.status, "nobody");
  end(room);
});

test("time runs out, an empty table pauses, and pausing keeps the time left", async () => {
  const room = game(["ana", "bob"], { questionMs: 500 });
  const name = turnOf(room);
  await new Promise((resolve) => setTimeout(resolve, 650));
  assert.notEqual(turnOf(room), name);
  await new Promise((resolve) => setTimeout(resolve, 1700));
  assert.equal(room.phase, "paused");
  assert.equal(act(room, "resume", "ana"), true);
  assert.equal(room.phase, "roll");
  assert.ok(room.br.deadline > Date.now());
  assert.equal(act(room, "pause", "bob"), false);
  assert.equal(act(room, "pause", "ana"), true);
  end(room);
});

test("a saved game keeps its cards", () => {
  const room = game();
  const saved = JSON.parse(JSON.stringify(serializeRoom(room)));
  assert.deepEqual(saved.br.solution, room.br.solution);
  assert.deepEqual(saved.br.players, room.br.players);
  end(room);
});

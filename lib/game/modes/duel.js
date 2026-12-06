import { randomInt } from "node:crypto";
import { makeCode, cleanName } from "../../shared.js";
import { themeIds, ALL_QUESTIONS } from "../../questions/loader.js";
import { rooms, roomExists } from "../rooms.js";
import { bus, userKey } from "../bus.js";
import { FAST, addPlayer, startQuestion, submitAnswer, publicState } from "../engine.js";
import { eloDelta } from "../elo.js";
import { getPlayerStore } from "../../store/players.js";

const DUEL_QUESTION_MS = FAST ? 4000 : 15000;
const DUEL_REVEAL_MS = FAST ? 1500 : 5000;
export const DUEL_QUESTIONS = 10;

const pending = new Map();

function drawMixed(count) {
  const used = new Set();
  const queue = [];
  const ids = themeIds();
  for (let i = 0; i < count; i++) {
    const themeId = ids[randomInt(ids.length)];
    const bank = ALL_QUESTIONS.filter((q) => q.theme === themeId);
    const candidates = bank.map((q, j) => j).filter((j) => !used.has(`${themeId}:${j}`));
    const pool = candidates.length ? candidates : bank.map((_, j) => j);
    const idx = pool[randomInt(pool.length)];
    used.add(`${themeId}:${idx}`);
    queue.push({ owner: null, ...bank[idx], theme: themeId });
  }
  return queue;
}

async function createDuelRoom(a, b) {
  const store = await getPlayerStore();
  const pa = await store.get(a);
  const pb = await store.get(b);
  const code = makeCode("D", roomExists);
  const room = {
    code,
    mode: "duel",
    phase: "question",
    host: a,
    players: new Map(),
    order: [a, b],
    queue: drawMixed(DUEL_QUESTIONS),
    qIndex: 0,
    current: null,
    answers: new Map(),
    results: null,
    final: null,
    timers: [],
    meta: { eloStart: { a: pa.elo, b: pb.elo } },
    config: { questionMs: DUEL_QUESTION_MS, revealMs: DUEL_REVEAL_MS },
    onEnd(room) {
      const [a, b] = room.order;
      const sa = room.players.get(a).score;
      const sb = room.players.get(b).score;
      const scoreA = sa > sb ? 1 : sa < sb ? 0 : 0.5;
      const delta = eloDelta(room.meta.eloStart.a, room.meta.eloStart.b, scoreA);
      room.final.elo = {
        a: { elo: room.meta.eloStart.a + delta.a, delta: delta.a },
        b: { elo: room.meta.eloStart.b + delta.b, delta: delta.b },
      };
      getPlayerStore()
        .then((s) => s.applyResult(a, b, scoreA, delta))
        .catch(() => {});
    },
  };
  addPlayer(room, a);
  addPlayer(room, b);
  rooms.set(code, room);
  startQuestion(room);
  return room;
}

export default {
  id: "duel",
  async challenge({ from, to }) {
    const a = cleanName(from);
    const b = cleanName(to);
    if (!a || !b || a === b) throw new Error("invalid challenge");
    const store = await getPlayerStore();
    await store.get(a);
    await store.get(b);
    pending.set(`${a}>${b}`, true);
    bus.publish(userKey(b), { type: "challenge", from: a });
  },
  async respond({ from, to, accept }) {
    const a = cleanName(from);
    const b = cleanName(to);
    const key = `${a}>${b}`;
    if (!pending.has(key)) return null;
    pending.delete(key);
    if (accept) {
      const room = await createDuelRoom(a, b);
      bus.publish(userKey(a), { type: "duel-start", code: room.code });
      bus.publish(userKey(b), { type: "duel-start", code: room.code });
      return room;
    }
    bus.publish(userKey(a), { type: "declined", by: b });
    return null;
  },
  actions: {
    answer(room, { username, answer: idx }) {
      return submitAnswer(room, cleanName(username), idx);
    },
  },
  state: publicState,
};

import { makeCode, shuffle, cleanName } from "../../shared.js";
import { themeIds } from "../../questions/loader.js";
import { cleanLevels } from "../../questions/types.js";
import { rooms, roomExists } from "../rooms.js";
import { bus, userKey } from "../bus.js";
import { FAST, addPlayer, startQuestion, submitAnswer, publicState, broadcastRoom, endRoom } from "../engine.js";
import { buildQueue } from "../draw.js";
import { eloDelta } from "../elo.js";
import { getPlayerStore } from "../../store/players.js";
import { getChallengeStore } from "../../store/challenges.js";
import { sendChallengePush } from "../../push.js";

const DUEL_QUESTION_MS = FAST ? 4000 : 15000;
const DUEL_REVEAL_MS = FAST ? 1500 : 5000;
const CHALLENGE_TTL_MS = Math.max(60_000, Number(process.env.KUIZZ_CHALLENGE_TTL_MS) || 60 * 60_000);
export const DUEL_QUESTIONS = 10;

export function duelConfig(input) {
  const cfg = input ?? {};
  let numQuestions = Number(cfg.numQuestions);
  if (!Number.isInteger(numQuestions) || numQuestions < 2) numQuestions = DUEL_QUESTIONS;
  if (numQuestions % 2 === 1) numQuestions += 1;
  if (numQuestions > 20) numQuestions = 20;
  // `level` is what invitations sent before several levels were possible carry.
  return { numQuestions, levels: cleanLevels(cfg.levels ?? cfg.level) };
}

export function duelOnEnd(room) {
  const [a, b] = room.order;
  const sa = room.players.get(a).score;
  const sb = room.players.get(b).score;
  const { forfeit } = room.final;
  const scoreA = forfeit ? Number(forfeit !== a) : sa > sb ? 1 : sa < sb ? 0 : 0.5;
  const delta = eloDelta(room.meta.eloStart.a, room.meta.eloStart.b, scoreA);
  room.final.elo = {
    [a]: { elo: room.meta.eloStart.a + delta.a, delta: delta.a },
    [b]: { elo: room.meta.eloStart.b + delta.b, delta: delta.b },
  };
  room.final.eloPending = true;
  room.meta.eloWrite = getPlayerStore()
    .then((store) => store.applyResult(a, b, scoreA, delta))
    .then((result) => {
      room.final.elo = {
        [a]: result.a,
        [b]: result.b,
      };
      room.final.eloPending = false;
      broadcastRoom(room);
    })
    .catch(() => {
      room.final.elo = null;
      room.final.eloPending = false;
      room.final.eloError = true;
      broadcastRoom(room);
    });
}

async function createDuelRoom(a, b, config) {
  const active = [...rooms.values()].find((room) =>
    room.mode === "duel" && room.phase !== "ended" && (room.order.includes(a) || room.order.includes(b))
  );
  if (active) {
    const e = new Error("player already in a duel");
    e.status = 409;
    throw e;
  }
  const previousWrites = [...rooms.values()]
    .filter((room) => room.mode === "duel" && room.phase === "ended" && (room.order.includes(a) || room.order.includes(b)))
    .map((room) => room.meta.eloWrite)
    .filter(Boolean);
  await Promise.allSettled(previousWrites);
  const store = await getPlayerStore();
  const pa = await store.get(a);
  const pb = await store.get(b);
  const code = makeCode("D", roomExists);
  const room = {
    code,
    mode: "duel",
    phase: "lobby",
    host: a,
    players: new Map(),
    order: [a, b],
    queue: [],
    qIndex: -1,
    numQuestions: config.numQuestions,
    current: null,
    answers: new Map(),
    results: null,
    final: null,
    timers: [],
    createdAt: Date.now(),
    lastActivity: Date.now(),
    meta: { eloStart: { a: pa.elo, b: pb.elo }, levels: config.levels },
    config: { questionMs: DUEL_QUESTION_MS, revealMs: DUEL_REVEAL_MS },
    onEnd: duelOnEnd,
  };
  addPlayer(room, a);
  addPlayer(room, b);
  rooms.set(code, room);
  return room;
}

async function canonicalPlayers(from, to) {
  const store = await getPlayerStore();
  return {
    store,
    a: await store.canonicalName(cleanName(from)),
    b: await store.canonicalName(cleanName(to)),
  };
}

export async function listDuelChallenges(username) {
  const store = await getPlayerStore();
  const name = await store.canonicalName(cleanName(username));
  const challenges = await getChallengeStore();
  return challenges.list(name);
}

export async function listSentDuelChallenges(username) {
  const store = await getPlayerStore();
  const name = await store.canonicalName(cleanName(username));
  const challenges = await getChallengeStore();
  return challenges.listSent(name);
}

export default {
  id: "duel",
  async challenge({ from, to, config }) {
    const { store, a, b } = await canonicalPlayers(from, to);
    if (!a || !b || a === b) throw new Error("invalid challenge");
    if (!(await store.exists(b))) {
      const e = new Error("unknown player");
      e.status = 404;
      throw e;
    }
    const active = [...rooms.values()].find((room) =>
      room.mode === "duel" && room.phase !== "ended" && (room.order.includes(a) || room.order.includes(b))
    );
    if (active) {
      const e = new Error("player already in a duel");
      e.status = 409;
      throw e;
    }
    const parsed = duelConfig(config);
    const expiresAt = Date.now() + CHALLENGE_TTL_MS;
    const challenges = await getChallengeStore();
    await challenges.put(a, b, parsed, expiresAt);
    bus.publish(userKey(b), { type: "challenge", from: a, config: parsed, expiresAt });
    void sendChallengePush(b, a, parsed);
    return { from: a, to: b, config: parsed, expiresAt };
  },
  async withdraw({ from, to }) {
    const { a, b } = await canonicalPlayers(from, to);
    if (!a || !b) return false;
    const challenges = await getChallengeStore();
    if (!(await challenges.take(a, b))) return false;
    bus.publish(userKey(b), { type: "challenge-withdrawn", from: a });
    return true;
  },
  async respond({ from, to, accept }) {
    const { a, b } = await canonicalPlayers(from, to);
    if (!a || !b) return null;
    const challenges = await getChallengeStore();
    const challenge = await challenges.take(a, b);
    if (!challenge) return null;
    if (accept) {
      let room;
      try {
        room = await createDuelRoom(a, b, duelConfig(challenge.config));
      } catch (error) {
        await challenges.put(a, b, challenge.config, challenge.expiresAt, challenge.createdAt);
        throw error;
      }
      bus.publish(userKey(a), { type: "duel-start", code: room.code });
      bus.publish(userKey(b), { type: "duel-start", code: room.code });
      return room;
    }
    bus.publish(userKey(a), { type: "declined", by: b });
    return null;
  },
  actions: {
    pickTheme(room, { username, theme }) {
      const p = room.players.get(cleanName(username));
      if (!p || room.phase !== "lobby") return false;
      if (theme !== "random" && !themeIds().includes(theme)) return false;
      p.theme = theme;
      return true;
    },
    start(room, { username }) {
      if (room.phase !== "lobby" || !room.order.includes(cleanName(username))) return false;
      const ids = themeIds();
      for (const p of room.players.values()) {
        if (!p.theme) p.theme = shuffle(ids)[0];
      }
      room.queue = buildQueue(room);
      room.qIndex = 0;
      startQuestion(room);
      return true;
    },
    forfeit(room, { username }) {
      const name = cleanName(username);
      if (room.phase === "lobby" || room.phase === "ended" || !room.order.includes(name)) return false;
      room.forfeit = name;
      endRoom(room);
      return true;
    },
    answer(room, { username, answer: idx }) {
      return submitAnswer(room, cleanName(username), idx);
    },
  },
  state: publicState,
};

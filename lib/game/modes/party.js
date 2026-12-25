import { makeCode, shuffle, clamp, cleanName } from "../../shared.js";
import { themeIds } from "../../questions/loader.js";
import { cleanLevels } from "../../questions/types.js";
import { rooms, roomExists } from "../rooms.js";
import { FAST, addPlayer, startQuestion, submitAnswer, reveal, advance, publicState, pauseRoom, resumeRoom, endRoom } from "../engine.js";
import { buildQueue } from "../draw.js";

const PARTY_QUESTION_MS = FAST ? 4000 : 20000;
const PARTY_REVEAL_MS = FAST ? 1500 : 10000;
const MIN_QUESTION_MS = FAST ? 1000 : 5000;
const MAX_QUESTION_MS = 120000;
export const MAX_PARTY_QUESTIONS = 50;

function removePlayer(room, name) {
  room.players.delete(name);
  room.order = room.order.filter((player) => player !== name);
  room.answers.delete(name);
  room.answerRemaining?.delete(name);
  if (room.results) delete room.results[name];
  const replacement = room.order[0] ?? room.host;
  for (const question of room.queue) {
    if (question.owner === name) question.owner = replacement;
  }
  if (room.current?.owner === name) room.current.owner = replacement;
  if (room.phase === "question" && room.answers.size === room.order.length) reveal(room);
}

export default {
  id: "party",
  create({ username, numQuestions, questionMs, levels, killer }) {
    const host = cleanName(username);
    if (!host) throw new Error("username required");
    const code = makeCode("P", roomExists);
    const room = {
      code,
      mode: "party",
      phase: "lobby",
      host,
      players: new Map(),
      order: [],
      queue: [],
      qIndex: -1,
      current: null,
      answers: new Map(),
      results: null,
      final: null,
      kicked: [],
      timers: [],
      meta: { levels: cleanLevels(levels) },
      config: { questionMs: clamp(questionMs, MIN_QUESTION_MS, MAX_QUESTION_MS, PARTY_QUESTION_MS), revealMs: PARTY_REVEAL_MS, killer: killer === true },
      onEnd: null,
    };
    room.numQuestions = clamp(numQuestions, 3, MAX_PARTY_QUESTIONS, 10);
    room.createdAt = Date.now();
    room.lastActivity = Date.now();
    addPlayer(room, host);
    rooms.set(code, room);
    return room;
  },
  actions: {
    join(room, { username }) {
      const name = cleanName(username);
      if (!name || room.phase !== "lobby" || (room.kicked ?? []).includes(name)) return false;
      addPlayer(room, name);
      return true;
    },
    leave(room, { username }) {
      const name = cleanName(username);
      if (room.phase === "ended" || room.host === name || !room.players.has(name)) return false;
      removePlayer(room, name);
      return true;
    },
    kick(room, { username, target }) {
      const host = cleanName(username);
      const name = cleanName(target);
      if (room.host !== host || room.phase === "ended" || !name || name === host || !room.players.has(name)) return false;
      room.kicked ??= [];
      if (!room.kicked.includes(name)) room.kicked.push(name);
      removePlayer(room, name);
      return true;
    },
    pickTheme(room, { username, theme }) {
      const p = room.players.get(cleanName(username));
      if (!p || room.phase !== "lobby") return false;
      if (theme !== "random" && !themeIds().includes(theme)) return false;
      p.theme = theme;
      return true;
    },
    start(room, { username }) {
      if (room.host !== cleanName(username) || room.phase !== "lobby" || room.order.length < 1) return false;
      const ids = themeIds();
      for (const p of room.players.values()) {
        if (!p.theme) p.theme = shuffle(ids)[0];
      }
      room.queue = buildQueue(room);
      room.qIndex = 0;
      startQuestion(room);
      return true;
    },
    answer(room, { username, answer: idx }) {
      return submitAnswer(room, cleanName(username), idx);
    },
    next(room, { username }) {
      if (room.host !== cleanName(username)) return false;
      if (room.phase === "question") reveal(room);
      else if (room.phase === "reveal") advance(room);
      else return false;
      return true;
    },
    end(room, { username }) {
      if (room.host !== cleanName(username) || room.phase === "lobby" || room.phase === "ended") return false;
      endRoom(room);
      return true;
    },
    pause(room, { username }) {
      if (room.host !== cleanName(username)) return false;
      return pauseRoom(room);
    },
    resume(room, { username }) {
      if (room.host !== cleanName(username)) return false;
      return resumeRoom(room);
    },
  },
  state: publicState,
};

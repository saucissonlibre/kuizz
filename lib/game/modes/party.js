import { makeCode, shuffle, clamp, cleanName } from "../../shared.js";
import { themeIds, questionsByTheme } from "../../questions/loader.js";
import { rooms, roomExists } from "../rooms.js";
import { FAST, addPlayer, startQuestion, submitAnswer, reveal, advance, publicState, pauseRoom, resumeRoom } from "../engine.js";
import { shuffleQuestion } from "../questions.js";

const PARTY_QUESTION_MS = FAST ? 4000 : 20000;
const PARTY_REVEAL_MS = FAST ? 1500 : 10000;
const MIN_QUESTION_MS = FAST ? 1000 : 5000;
const MAX_QUESTION_MS = 120000;

function drawQuestion(themeId, used) {
  const bank = questionsByTheme(themeId);
  const candidates = bank.map((q, i) => i).filter((i) => !used.has(`${themeId}:${i}`));
  const pool = candidates.length ? candidates : bank.map((_, i) => i);
  const idx = pool[Math.floor(Math.random() * pool.length)];
  used.add(`${themeId}:${idx}`);
  return shuffleQuestion({ ...bank[idx], theme: themeId });
}

export default {
  id: "party",
  create({ username, numQuestions, questionMs }) {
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
      timers: [],
      config: {
        questionMs: clamp(questionMs, MIN_QUESTION_MS, MAX_QUESTION_MS, PARTY_QUESTION_MS),
        revealMs: PARTY_REVEAL_MS,
        waitForQuestionEnd: true,
      },
      onEnd: null,
    };
    room.numQuestions = clamp(numQuestions, 3, 30, 10);
    room.createdAt = Date.now();
    room.lastActivity = Date.now();
    addPlayer(room, host);
    rooms.set(code, room);
    return room;
  },
  actions: {
    join(room, { username }) {
      const name = cleanName(username);
      if (!name || room.phase !== "lobby") return false;
      addPlayer(room, name);
      return true;
    },
    leave(room, { username }) {
      const name = cleanName(username);
      if (room.phase !== "lobby" || room.host === name || !room.players.has(name)) return false;
      room.players.delete(name);
      room.order = room.order.filter((player) => player !== name);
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
        if (!p.theme || p.theme === "random") p.theme = shuffle(ids)[0];
      }
      const used = new Set();
      room.queue = [];
      for (let i = 0; i < room.numQuestions; i++) {
        const owner = room.order[i % room.order.length];
        const themeId = room.players.get(owner).theme;
        room.queue.push({ owner, ...drawQuestion(themeId, used) });
      }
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

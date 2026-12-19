import { bus, roomKey } from "./bus.js";
import { rooms } from "./rooms.js";

export const FAST = process.env.KUIZZ_FAST === "1";

export function clearTimers(room) {
  for (const t of room.timers) clearTimeout(t);
  room.timers = [];
}

export function after(room, ms, fn) {
  const t = setTimeout(() => {
    room.timers = room.timers.filter((x) => x !== t);
    fn();
  }, ms);
  room.timers.push(t);
}

export function broadcastRoom(room) {
  room._dirty = true;
  room._revision = (room._revision ?? 0) + 1;
  bus.publish(roomKey(room.code), { type: "state", state: publicState(room) });
}

export function destroyRoom(code) {
  const room = rooms.get(code);
  if (room) {
    clearTimers(room);
    bus.publish(roomKey(room.code), { type: "room-closed" });
    rooms.delete(code);
  }
  const g = globalThis;
  if (!g.__kuizzRoomDeaths) g.__kuizzRoomDeaths = [];
  g.__kuizzRoomDeaths.push(String(code).toUpperCase());
}

export function addPlayer(room, name) {
  if (!room.players.has(name)) {
    room.players.set(name, { name, theme: null, score: 0 });
    if (!room.order.includes(name)) room.order.push(name);
  }
}

export function pauseRoom(room) {
  if (room.phase !== "question" && room.phase !== "reveal") return false;
  const remaining = room.phase === "question"
    ? Math.max(0, room.current.deadline - Date.now())
    : Math.max(0, (room.revealDeadline ?? Date.now()) - Date.now());
  clearTimers(room);
  room.prePause = room.phase;
  room.pauseRemaining = remaining;
  room.phase = "paused";
  return true;
}

export function resumeRoom(room) {
  if (room.phase !== "paused") return false;
  const pre = room.prePause;
  const remaining = room.pauseRemaining ?? 0;
  room.phase = pre;
  if (pre === "question") {
    room.current.deadline = Date.now() + remaining;
    after(room, remaining, () => reveal(room));
  } else {
    room.revealDeadline = Date.now() + remaining;
    after(room, remaining, () => advance(room));
  }
  return true;
}

export function startQuestion(room) {
  const q = room.queue[room.qIndex];
  room.phase = "question";
  room.answers = new Map();
  room.results = null;
  room.scoreRemaining = null;
  room.current = { ...q, deadline: Date.now() + room.config.questionMs };
  after(room, room.config.questionMs, () => reveal(room));
  broadcastRoom(room);
}

export function submitAnswer(room, name, idx) {
  if (room.phase !== "question") return false;
  if (!room.players.has(name) || room.answers.has(name)) return false;
  if (!Number.isInteger(idx) || idx < 0 || idx >= room.current.options.length) return false;
  room.answers.set(name, idx);
  if (room.answers.size === room.order.length) {
    if (room.config?.waitForQuestionEnd) {
      room.scoreRemaining = Math.max(0, room.current.deadline - Date.now());
    } else {
      clearTimers(room);
      reveal(room);
    }
  }
  return true;
}

export function reveal(room) {
  if (room.phase !== "question") return;
  clearTimers(room);
  room.phase = "reveal";
  room.revealDeadline = Date.now() + room.config.revealMs;
  const total = room.config.questionMs;
  const remaining = room.scoreRemaining ?? Math.max(0, room.current.deadline - Date.now());
  room.scoreRemaining = null;
  room.results = {};
  for (const name of room.order) {
    const p = room.players.get(name);
    const a = room.answers.get(name);
    const correct = a === room.current.answer;
    const gained = correct ? 50 + Math.round((remaining / total) * 50) : 0;
    p.score += gained;
    room.results[name] = { correct, gained, answered: a !== undefined, answer: a ?? null };
  }
  room.rounds ??= [];
  room.rounds.push({ theme: room.current.theme, owner: room.current.owner, results: room.results });
  after(room, room.config.revealMs, () => advance(room));
  broadcastRoom(room);
}

export function advance(room) {
  if (room.phase !== "reveal") return;
  clearTimers(room);
  if (room.qIndex + 1 >= room.queue.length) {
    endRoom(room);
    return;
  }
  room.qIndex += 1;
  startQuestion(room);
}

const ENDED_TTL = FAST ? 60_000 : 30 * 60_000;
const IDLE_TTL = FAST ? 60_000 : 2 * 60 * 60_000;

export function endRoom(room) {
  clearTimers(room);
  room.phase = "ended";
  let previousScore = null;
  let previousRank = 0;
  const ranking = room.order
    .map((n) => ({ name: n, score: room.players.get(n).score }))
    .sort((a, b) => b.score - a.score)
    .map((player, index) => {
      const rank = player.score === previousScore ? previousRank : index + 1;
      previousScore = player.score;
      previousRank = rank;
      return { ...player, rank };
    });
  const winners = ranking.filter((player) => player.rank === 1).map((player) => player.name);
  room.final = {
    ranking,
    winner: winners.length === 1 ? winners[0] : null,
    winners,
    draw: winners.length > 1,
    rounds: room.rounds ?? [],
  };
  room.onEnd?.(room);
  after(room, ENDED_TTL, () => destroyRoom(room.code));
  broadcastRoom(room);
}

const g = globalThis;

if (!g.__kuizzSweeper) {
  g.__kuizzSweeper = setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rooms) {
      const idle = now - (room.lastActivity ?? now);
      if ((room.phase === "lobby" || room.phase === "paused") && idle > IDLE_TTL) destroyRoom(code);
    }
  }, FAST ? 10_000 : 60_000);
  g.__kuizzSweeper.unref?.();
}

export function publicState(room) {
  if (!room) return null;
  const state = {
    code: room.code,
    mode: room.mode,
    phase: room.phase,
    host: room.host,
    players: room.order.map((n) => {
      const p = room.players.get(n);
      return { name: p.name, theme: p.theme, score: p.score };
    }),
    qIndex: room.qIndex,
    numQuestions: room.numQuestions ?? room.queue.length,
    level: room.meta?.level ?? null,
  };
  const pre = room.phase === "paused" ? room.prePause : room.phase;
  if (pre === "question" || pre === "reveal") {
    const c = room.current;
    state.paused = room.phase === "paused";
    state.question = {
      theme: c.theme,
      owner: c.owner,
      type: c.type,
      prompt: c.prompt,
      visual: c.visual,
      options: c.options,
      answered: [...room.answers.keys()],
      deadline: pre === "reveal" ? room.revealDeadline : c.deadline,
      total: pre === "reveal" ? room.config.revealMs : room.config.questionMs,
      remaining: room.phase === "paused" ? room.pauseRemaining : null,
    };
    if (pre === "reveal") {
      state.question.answer = c.answer;
      if (c.source) state.question.source = c.source;
      state.results = room.results;
    }
  }
  if (room.phase === "ended") state.final = room.final;
  return state;
}

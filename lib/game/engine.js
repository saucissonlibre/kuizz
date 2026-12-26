import { bus, roomKey } from "./bus.js";
import { rooms } from "./rooms.js";
import { isAcceptedAnswer, namedParts } from "./answer-matching.js";
import { BASE, BOTH_BONUS, REVEAL_SPEED, SPEED } from "./points.js";
import { PASS_ANSWER } from "./pass.js";
import { computeHighlights } from "./highlights.js";
import { TEAM_PENALTY, assignTeam, rankTeams } from "./teams.js";
import { cleanLevels, isRevealing } from "../questions/types.js";

export const FAST = process.env.KUIZZ_FAST === "1";

// What a mode adds to the public state: { [mode]: (room, state) => extra fields }.
export const VIEWS = {};

// Rooms saved before several levels were possible only have `level`.
export function roomLevels(room) {
  return cleanLevels(room.meta?.levels ?? room.meta?.level);
}

export function rankPlayers(players) {
  let previousScore = null;
  let previousRank = 0;
  return [...players]
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, "fr", { sensitivity: "base" }) || a.name.localeCompare(b.name))
    .map((player, index) => {
      const rank = player.score === previousScore ? previousRank : index + 1;
      previousScore = player.score;
      previousRank = rank;
      return { ...player, rank };
    });
}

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
    assignTeam(room, room.players.get(name));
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
  room.answerRemaining = new Map();
  room.results = null;
  room.current = { ...q, deadline: Date.now() + room.config.questionMs };
  after(room, room.config.questionMs, () => reveal(room));
  broadcastRoom(room);
}

// « Je ne sais pas » only matters where a wrong answer costs points.
const canPass = (room) => room.config?.killer === true || room.config?.teams > 0;

export function submitAnswer(room, name, answer) {
  if (room.phase !== "question") return false;
  if (!room.players.has(name) || room.answers.has(name)) return false;
  const freeText = room.current.freeText === true;
  const passed = answer === PASS_ANSWER && canPass(room);
  const valid = passed || (freeText
    ? typeof answer === "string" && answer.trim().length > 0 && answer.trim().length <= 160
    : Number.isInteger(answer) && answer >= 0 && answer < room.current.options.length);
  if (!valid) return false;
  const value = freeText && !passed ? answer.trim() : answer;
  const remaining = Math.max(0, room.current.deadline - Date.now());
  room.answers.set(name, value);
  room.answerRemaining ??= new Map();
  room.answerRemaining.set(name, remaining);
  if (room.answers.size === room.order.length) {
    clearTimers(room);
    reveal(room);
  }
  return true;
}

export function reveal(room) {
  if (room.phase !== "question") return;
  clearTimers(room);
  room.phase = "reveal";
  room.revealDeadline = Date.now() + room.config.revealMs;
  const total = room.config.questionMs;
  const remaining = Math.max(0, room.current.deadline - Date.now());
  const speed = isRevealing(room.current) ? REVEAL_SPEED : SPEED;
  room.results = {};
  for (const name of room.order) {
    const p = room.players.get(name);
    const a = room.answers.get(name);
    const freeText = room.current.freeText === true;
    const named = freeText && typeof a === "string" ? namedParts(a, room.current.parts) : null;
    const both = Boolean(named?.artist && named.title);
    const correct = freeText
      ? Boolean(named && (named.artist || named.title || isAcceptedAnswer(a, room.current.acceptedAnswers)))
      : a === room.current.answer;
    const playerRemaining = room.answerRemaining?.get(name) ?? remaining;
    const answered = a !== undefined;
    const passed = a === PASS_ANSWER;
    let gained = correct ? BASE + Math.round((playerRemaining / total) * speed) + (both ? BOTH_BONUS : 0) : 0;
    // Only a wrong answer costs points: staying silent is free.
    if (!correct && answered && !passed && room.config?.killer === true) gained = -50;
    // In teams, a wrong answer costs the whole team a little.
    else if (!correct && answered && !passed && room.config?.teams > 0) gained = -TEAM_PENALTY;
    p.score += gained;
    room.results[name] = { correct, gained, answered, passed, answer: passed ? null : a ?? null, ms: answered && !passed ? Math.round(total - playerRemaining) : null, ...(both ? { both } : {}) };
  }
  room.rounds ??= [];
  room.rounds.push({ theme: room.current.theme, type: room.current.type, owner: room.current.owner, results: room.results });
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
  let ranking = rankPlayers(room.order.map((n) => ({ name: n, score: room.players.get(n).score })));
  if (room.forfeit) {
    // Whoever gave up comes last, whatever the score.
    ranking = ranking
      .sort((a, b) => Number(a.name === room.forfeit) - Number(b.name === room.forfeit))
      .map((player, index) => ({ ...player, rank: index + 1 }));
  }
  const teams = room.config?.teams > 0 ? rankTeams(room).filter((team) => team.players.length) : null;
  const winners = (teams ?? ranking).filter((entry) => entry.rank === 1).map((entry) => entry.name);
  finishRoom(room, {
    ranking,
    ...(teams ? { teams } : {}),
    winner: winners.length === 1 ? winners[0] : null,
    winners,
    draw: winners.length > 1,
    rounds: room.rounds ?? [],
    forfeit: room.forfeit ?? null,
    ...computeHighlights({ rounds: room.rounds ?? [], ranking, questionMs: room.config?.questionMs, teams }),
  });
}

export function finishRoom(room, final) {
  clearTimers(room);
  room.phase = "ended";
  room.final = final;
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
      return { name: p.name, theme: p.theme, score: p.score, ...(p.team ? { team: p.team } : {}) };
    }),
    ranking: rankPlayers(room.order.map((n) => {
      const p = room.players.get(n);
      return { name: p.name, theme: p.theme, score: p.score };
    })),
    kicked: [...(room.kicked ?? [])],
    qIndex: room.qIndex,
    numQuestions: room.numQuestions ?? room.queue.length,
    levels: roomLevels(room),
    killer: room.config?.killer === true,
    teams: room.config?.teams > 0 ? rankTeams(room) : null,
  };
  if (room.phase === "ended") return { ...state, final: room.final };
  if (VIEWS[room.mode]) return { ...state, ...VIEWS[room.mode](room, state) };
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
      options: c.options ?? [],
      freeText: c.freeText === true,
      input: c.freeText === true ? "text" : "choice",
      revealing: isRevealing(c),
      answered: [...room.answers.keys()],
      deadline: pre === "reveal" ? room.revealDeadline : c.deadline,
      total: pre === "reveal" ? room.config.revealMs : room.config.questionMs,
      remaining: room.phase === "paused" ? room.pauseRemaining : null,
    };
    if (pre === "reveal") {
      state.question.answer = c.answer;
      state.question.answerText = c.answerText ?? c.options?.[c.answer] ?? null;
      if (c.freeText === true) state.question.acceptedAnswers = c.acceptedAnswers ?? [];
      if (c.source) state.question.source = c.source;
      state.results = room.results;
    }
  }
  return state;
}

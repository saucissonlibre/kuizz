import { rooms } from "./rooms.js";
import { getRoomStore } from "../store/rooms.js";
import { getHistoryStore } from "../store/history.js";
import { flushHistory, restoreHistory } from "./history.js";
import { after, reveal, advance } from "./engine.js";
import { duelOnEnd } from "./modes/duel.js";

const g = globalThis;

export function serializeRoom(room) {
  return {
    code: room.code,
    mode: room.mode,
    phase: room.phase,
    host: room.host,
    order: room.order,
    qIndex: room.qIndex,
    numQuestions: room.numQuestions,
    config: room.config,
    meta: room.meta ?? {},
    players: [...room.players.values()].map((p) => ({ name: p.name, theme: p.theme, score: p.score })),
    queue: room.queue,
    current: room.current ?? null,
    answers: [...room.answers.entries()],
    answerRemaining: [...(room.answerRemaining?.entries() ?? [])],
    results: room.results ?? null,
    rounds: room.rounds ?? [],
    final: room.final ?? null,
    kicked: room.kicked ?? [],
    prePause: room.prePause ?? null,
    pauseRemaining: room.pauseRemaining ?? null,
    revealDeadline: room.revealDeadline ?? null,
    createdAt: room.createdAt,
    lastActivity: room.lastActivity,
  };
}

function deserializeRoom(d) {
  return {
    code: d.code,
    mode: d.mode,
    phase: d.phase,
    host: d.host,
    players: new Map((d.players ?? []).map((p) => [p.name, { name: p.name, theme: p.theme ?? null, score: p.score ?? 0 }])),
    order: [...(d.order ?? [])],
    queue: [...(d.queue ?? [])],
    qIndex: d.qIndex ?? -1,
    numQuestions: d.numQuestions ?? null,
    current: d.current ?? null,
    answers: new Map(d.answers ?? []),
    answerRemaining: new Map(d.answerRemaining ?? []),
    results: d.results ?? null,
    rounds: [...(d.rounds ?? [])],
    final: d.final ?? null,
    kicked: [...(d.kicked ?? [])],
    timers: [],
    createdAt: d.createdAt ?? Date.now(),
    lastActivity: d.lastActivity ?? Date.now(),
    config: d.config,
    meta: d.meta ?? {},
    prePause: d.prePause ?? null,
    pauseRemaining: d.pauseRemaining ?? null,
    revealDeadline: d.revealDeadline ?? null,
    onEnd: d.mode === "duel" ? duelOnEnd : null,
  };
}

function reviveTimers(room) {
  if (room.phase === "question" && room.current) {
    const remaining = Math.max(0, room.current.deadline - Date.now());
    room.current.deadline = Date.now() + remaining;
    after(room, remaining, () => reveal(room));
  } else if (room.phase === "reveal") {
    const remaining = Math.max(0, (room.revealDeadline ?? Date.now()) - Date.now());
    room.revealDeadline = Date.now() + remaining;
    after(room, remaining, () => advance(room));
  }
}

async function restoreAll() {
  restoreHistory(await (await getHistoryStore()).list());
  const store = await getRoomStore();
  for (const row of await store.list()) {
    try {
      if (!row.state || row.state.phase === "ended") {
        await store.remove(row.code);
        continue;
      }
      const room = deserializeRoom(row.state);
      reviveTimers(room);
      rooms.set(room.code, room);
    } catch {
      await store.remove(row.code).catch(() => {});
    }
  }
}

export async function flushRooms() {
  if (g.__kuizzFlushRunning) return;
  g.__kuizzFlushRunning = true;
  try {
    const store = await getRoomStore();
    const deaths = g.__kuizzRoomDeaths ?? [];
    for (const code of [...deaths]) {
      await store.remove(code);
      const index = deaths.indexOf(code);
      if (index >= 0) deaths.splice(index, 1);
    }
    for (const room of [...rooms.values()]) {
      if (!room._dirty) continue;
      const revision = room._revision ?? 0;
      if (room.phase === "ended") {
        await store.remove(room.code);
      } else {
        await store.save({ code: room.code, mode: room.mode, state: serializeRoom(room) });
      }
      if ((room._revision ?? 0) === revision) room._dirty = false;
    }
    await flushHistory(await getHistoryStore());
  } finally {
    g.__kuizzFlushRunning = false;
  }
}

if (!g.__kuizzRoomPersist) {
  g.__kuizzRoomPersist = true;
  g.__kuizzRoomDeaths = [];
  g.__kuizzRoomsReady = restoreAll();
  g.__kuizzRoomsReady.catch(() => {});
  const startFlushing = () => {
    const t = setInterval(() => {
      flushRooms().catch(() => {});
    }, 1000);
    t.unref?.();
  };
  g.__kuizzRoomsReady.then(startFlushing, startFlushing);
}

export const roomsReady = g.__kuizzRoomsReady ?? Promise.resolve();

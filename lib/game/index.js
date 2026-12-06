import { MODES } from "./modes/index.js";
import { getRoom, rooms } from "./rooms.js";
import { broadcastRoom, publicState } from "./engine.js";

function call(room, action, payload) {
  const mode = MODES[room.mode];
  const fn = mode.actions?.[action];
  if (!fn) throw new Error(`action "${action}" not supported in mode "${room.mode}"`);
  return fn(room, payload);
}

function mutated(room, ok) {
  if (ok) {
    room.lastActivity = Date.now();
    broadcastRoom(room);
  }
  return ok;
}

export function createParty(username, numQuestions, questionMs) {
  const room = MODES.party.create({ username, numQuestions, questionMs });
  broadcastRoom(room);
  return room;
}

export function joinParty(code, username) {
  const room = getRoom(code);
  if (!room || room.mode !== "party") return null;
  return mutated(room, call(room, "join", { username })) ? room : null;
}

export function pickTheme(code, username, theme) {
  const room = getRoom(code);
  if (!room) return false;
  return mutated(room, call(room, "pickTheme", { username, theme }));
}

export function startParty(code, username) {
  const room = getRoom(code);
  if (!room) return false;
  return mutated(room, call(room, "start", { username }));
}

export function answer(code, username, idx) {
  const room = getRoom(code);
  if (!room) return false;
  return mutated(room, call(room, "answer", { username, answer: idx }));
}

export function next(code, username) {
  const room = getRoom(code);
  if (!room) return false;
  return mutated(room, call(room, "next", { username }));
}

export function pauseParty(code, username) {
  const room = getRoom(code);
  if (!room) return false;
  return mutated(room, call(room, "pause", { username }));
}

export function resumeParty(code, username) {
  const room = getRoom(code);
  if (!room) return false;
  return mutated(room, call(room, "resume", { username }));
}

export function listRooms() {
  return [...rooms.values()]
    .filter((r) => r.mode === "party" && r.phase !== "ended")
    .sort((a, b) => a.createdAt - b.createdAt)
    .map((r) => ({
      code: r.code,
      host: r.host,
      phase: r.phase,
      players: r.order.length,
      qIndex: r.qIndex,
      numQuestions: r.numQuestions,
      questionMs: r.config.questionMs,
      createdAt: r.createdAt,
    }));
}

export async function challengeDuel(from, to) {
  await MODES.duel.challenge({ from, to });
}

export async function respondDuel(from, to, accept) {
  const room = await MODES.duel.respond({ from, to, accept });
  if (room) broadcastRoom(room);
  return room;
}

export function roomState(code) {
  return publicState(getRoom(code));
}

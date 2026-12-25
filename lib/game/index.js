import { MODES } from "./modes/index.js";
import { listDuelChallenges, listSentDuelChallenges } from "./modes/duel.js";
import { getRoom, rooms } from "./rooms.js";
import { broadcastRoom, destroyRoom, publicState, roomLevels } from "./engine.js";
import { bus, userKey } from "./bus.js";
import { cleanName } from "../shared.js";
import "./persist.js";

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

export function createParty(username, numQuestions, questionMs, levels, killer) {
  const room = MODES.party.create({ username, numQuestions, questionMs, levels, killer });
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

export function endParty(code, username) {
  const room = getRoom(code);
  if (!room || room.mode !== "party") return false;
  return mutated(room, call(room, "end", { username }));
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

export function leaveParty(code, username) {
  const room = getRoom(code);
  if (!room || room.mode !== "party" || room.phase === "ended") return null;
  if (room.host === username) {
    destroyRoom(room.code);
    return { cancelled: true };
  }
  return mutated(room, call(room, "leave", { username })) ? room : null;
}

export function kickParty(code, username, target) {
  const room = getRoom(code);
  if (!room || room.mode !== "party") return false;
  const name = cleanName(target);
  const kicked = call(room, "kick", { username, target: name });
  if (kicked) bus.publish(userKey(name), { type: "party-kicked", code: room.code, by: username });
  return mutated(room, kicked);
}

export function cancelDuel(code, username) {
  const room = getRoom(code);
  if (!room || room.mode !== "duel" || room.phase !== "lobby" || !room.order.includes(username)) return false;
  for (const name of room.order) {
    if (name !== username) bus.publish(userKey(name), { type: "duel-cancelled", by: username });
  }
  destroyRoom(room.code);
  return true;
}

export function forfeitDuel(code, username) {
  const room = getRoom(code);
  if (!room || room.mode !== "duel") return false;
  return mutated(room, call(room, "forfeit", { username }));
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
      levels: roomLevels(r),
      killer: r.config?.killer === true,
      questionMs: r.config.questionMs,
      createdAt: r.createdAt,
    }));
}

export async function challengeDuel(from, to, config) {
  return MODES.duel.challenge({ from, to, config });
}

export async function respondDuel(from, to, accept) {
  const room = await MODES.duel.respond({ from, to, accept });
  if (room) broadcastRoom(room);
  return room;
}

export async function pendingDuelChallenges(username) {
  return listDuelChallenges(username);
}

export async function sentDuelChallenges(username) {
  return listSentDuelChallenges(username);
}

export async function withdrawDuel(from, to) {
  return MODES.duel.withdraw({ from, to });
}

export function listActiveDuels(username) {
  return [...rooms.values()]
    .filter((room) => room.mode === "duel" && room.phase !== "ended" && room.order.includes(username))
    .map((room) => ({
      code: room.code,
      host: room.host,
      phase: room.phase,
      players: room.order,
      qIndex: room.qIndex,
      numQuestions: room.numQuestions,
      levels: roomLevels(room),
    }));
}

export function roomState(code) {
  return publicState(getRoom(code));
}

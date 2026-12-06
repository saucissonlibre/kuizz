import { MODES } from "./modes/index.js";
import { getRoom } from "./rooms.js";
import { broadcastRoom, publicState } from "./engine.js";

function call(room, action, payload) {
  const mode = MODES[room.mode];
  const fn = mode.actions?.[action];
  if (!fn) throw new Error(`action "${action}" not supported in mode "${room.mode}"`);
  return fn(room, payload);
}

function mutated(room, ok) {
  if (ok) broadcastRoom(room);
  return ok;
}

export function createParty(username, numQuestions) {
  const room = MODES.party.create({ username, numQuestions });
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

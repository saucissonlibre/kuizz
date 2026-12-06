const g = globalThis;

if (!g.__kuizzRooms) g.__kuizzRooms = new Map();

export const rooms = g.__kuizzRooms;

export function getRoom(code) {
  return rooms.get(String(code ?? "").toUpperCase());
}

export function roomExists(code) {
  return rooms.has(String(code ?? "").toUpperCase());
}

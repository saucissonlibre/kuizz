// When each question was last played, shared by every room so that consecutive
// games do not keep serving the same questions. Persisted by persist.js.
const g = globalThis;
if (!g.__kuizzHistory) g.__kuizzHistory = { played: new Map(), dirty: new Set() };
const { played, dirty } = g.__kuizzHistory;

// The same track or prompt can exist in several themes: it counts as one question.
export function questionKey(q) {
  if (q.type === "audio") return `audio:${q.visual}`;
  return `${q.prompt}:${q.visual ?? ""}`.toLowerCase();
}

export function lastPlayed(q) {
  return played.get(questionKey(q)) ?? 0;
}

export function markPlayed(questions, now = Date.now()) {
  for (const q of questions) {
    const key = questionKey(q);
    played.set(key, now);
    dirty.add(key);
  }
}

export function restoreHistory(rows) {
  for (const { key, playedAt } of rows) {
    if (playedAt > (played.get(key) ?? 0)) played.set(key, playedAt);
  }
}

export async function flushHistory(store) {
  if (!dirty.size) return;
  const rows = [...dirty].map((key) => ({ key, playedAt: played.get(key) }));
  await store.save(rows);
  for (const { key, playedAt } of rows) {
    if (played.get(key) === playedAt) dirty.delete(key);
  }
}

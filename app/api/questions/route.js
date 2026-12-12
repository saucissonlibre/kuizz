import { ALL_QUESTIONS, THEMES } from "../../../lib/questions/loader.js";
import { QUESTION_TYPES } from "../../../lib/questions/types.js";
import { currentPlayer } from "../../../lib/auth.js";
import { ok, err } from "../_util.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const player = await currentPlayer();
  if (!player) return err("sign in required", 401);
  const counts = {};
  for (const q of ALL_QUESTIONS) counts[q.type] = (counts[q.type] ?? 0) + 1;
  return ok({
    themes: THEMES,
    types: Object.entries(QUESTION_TYPES).map(([id, t]) => ({
      id,
      label: t.label,
      needsVisual: Boolean(t.needsVisual),
      count: counts[id] ?? 0,
    })),
    questions: ALL_QUESTIONS.map((q, idx) => ({ idx, ...q })),
  });
}

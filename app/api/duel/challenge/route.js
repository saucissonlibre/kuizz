import { challengeDuel } from "../../../../lib/game/index.js";
import { currentPlayer } from "../../../../lib/auth.js";
import { rateLimit } from "../../../../lib/rate-limit.js";
import { jsonBody, ok, err } from "../../_util.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req) {
  const player = await currentPlayer();
  if (!player) return err("sign in required", 401);
  const limited = rateLimit(req, "duel-challenge", 20);
  if (!limited.ok) return err("too many requests", 429, { "Retry-After": String(limited.retryAfter) });
  const { to, numQuestions, levels, level } = await jsonBody(req);
  try {
    await challengeDuel(player.name, to, { numQuestions, levels: levels ?? level });
    return ok({ ok: true });
  } catch (e) {
    return err(e.message, e.status ?? 400);
  }
}

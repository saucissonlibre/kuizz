import { createParty } from "../../../../lib/game/index.js";
import { currentPlayer } from "../../../../lib/auth.js";
import { rateLimit } from "../../../../lib/rate-limit.js";
import { jsonBody, ok, err } from "../../_util.js";

export async function POST(req) {
  const player = await currentPlayer();
  if (!player) return err("sign in required", 401);
  const limited = rateLimit(req, "party-create", 15);
  if (!limited.ok) return err("too many requests", 429, { "Retry-After": String(limited.retryAfter) });
  const { numQuestions, questionMs, levels, level, killer } = await jsonBody(req);
  try {
    const room = createParty(player.name, numQuestions, questionMs, levels ?? level, killer);
    return ok({ code: room.code });
  } catch (e) {
    return err(e.message, 400);
  }
}

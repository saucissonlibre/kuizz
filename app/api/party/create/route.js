import { createParty } from "../../../../lib/game/index.js";
import { currentPlayer } from "../../../../lib/auth.js";
import { jsonBody, ok, err } from "../../_util.js";

export async function POST(req) {
  const { numQuestions, questionMs } = await jsonBody(req);
  const player = await currentPlayer();
  if (!player) return err("sign in required", 401);
  try {
    const room = createParty(player.name, numQuestions, questionMs);
    return ok({ code: room.code });
  } catch (e) {
    return ok({ error: e.message }, 400);
  }
}

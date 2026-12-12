import { respondDuel } from "../../../../lib/game/index.js";
import { currentPlayer } from "../../../../lib/auth.js";
import { jsonBody, ok, err } from "../../_util.js";

export async function POST(req) {
  const { from, accept } = await jsonBody(req);
  const player = await currentPlayer();
  if (!player) return err("sign in required", 401);
  const room = await respondDuel(from, player.name, Boolean(accept));
  if (room) return ok({ ok: true, code: room.code });
  return ok({ ok: true, declined: !accept });
}

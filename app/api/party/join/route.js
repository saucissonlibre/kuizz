import { joinParty } from "../../../../lib/game/index.js";
import { currentPlayer } from "../../../../lib/auth.js";
import { jsonBody, ok, err } from "../../_util.js";

export async function POST(req) {
  const { code } = await jsonBody(req);
  const player = await currentPlayer();
  if (!player) return err("sign in required", 401);
  const room = joinParty(code, player.name);
  if (!room) return err("room not found or already started", 404);
  return ok({ code: room.code });
}

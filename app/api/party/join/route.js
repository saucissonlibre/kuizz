import { joinParty } from "../../../../lib/game/index.js";
import { jsonBody, ok, err } from "../../_util.js";

export async function POST(req) {
  const { code, username } = await jsonBody(req);
  const room = joinParty(code, username);
  if (!room) return err("room not found or already started", 404);
  return ok({ code: room.code });
}

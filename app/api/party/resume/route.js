import { resumeParty } from "../../../../lib/game/index.js";
import { currentPlayer } from "../../../../lib/auth.js";
import { jsonBody, ok, err } from "../../_util.js";

export async function POST(req) {
  const { code } = await jsonBody(req);
  const player = await currentPlayer();
  if (!player) return err("sign in required", 401);
  return resumeParty(code, player.name) ? ok({ ok: true }) : err("cannot resume", 400);
}

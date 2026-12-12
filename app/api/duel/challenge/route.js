import { challengeDuel } from "../../../../lib/game/index.js";
import { currentPlayer } from "../../../../lib/auth.js";
import { jsonBody, ok, err } from "../../_util.js";

export async function POST(req) {
  const { to } = await jsonBody(req);
  const player = await currentPlayer();
  if (!player) return err("sign in required", 401);
  try {
    await challengeDuel(player.name, to);
    return ok({ ok: true });
  } catch (e) {
    return err(e.message);
  }
}

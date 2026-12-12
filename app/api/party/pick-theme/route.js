import { pickTheme } from "../../../../lib/game/index.js";
import { currentPlayer } from "../../../../lib/auth.js";
import { jsonBody, ok, err } from "../../_util.js";

export async function POST(req) {
  const { code, theme } = await jsonBody(req);
  const player = await currentPlayer();
  if (!player) return err("sign in required", 401);
  return pickTheme(code, player.name, theme) ? ok({ ok: true }) : err("cannot pick theme", 400);
}

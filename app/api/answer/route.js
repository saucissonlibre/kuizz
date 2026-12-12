import { answer } from "../../../lib/game/index.js";
import { currentPlayer } from "../../../lib/auth.js";
import { jsonBody, ok, err } from "../_util.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req) {
  const { code, answer: idx } = await jsonBody(req);
  const player = await currentPlayer();
  if (!player) return err("sign in required", 401);
  if (!code || !Number.isInteger(idx)) return err("code and answer required");
  return answer(code, player.name, idx) ? ok({ ok: true }) : err("cannot answer", 400);
}

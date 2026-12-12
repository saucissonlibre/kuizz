import { currentPlayer } from "../../../lib/auth.js";
import { ok, err } from "../_util.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const player = await currentPlayer();
  if (!player) return err("not signed in", 401);
  return ok({ player });
}

import { roomState } from "../../../lib/game/index.js";
import { ok, err  } from "../_util.js";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req) {
  const code = new URL(req.url).searchParams.get("code") || "";
  const state = roomState(code);
  if (!state) return err("room not found", 404);
  return ok({ state });
}

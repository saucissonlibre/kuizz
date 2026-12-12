import { listRooms } from "../../../lib/game/index.js";
import { ok } from "../_util.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  return ok({ rooms: listRooms() });
}

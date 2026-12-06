import { respondDuel } from "../../../../lib/game/index.js";
import { jsonBody, ok, err } from "../../_util.js";

export async function POST(req) {
  const { from, to, accept } = await jsonBody(req);
  const room = await respondDuel(from, to, Boolean(accept));
  if (room) return ok({ ok: true, code: room.code });
  return ok({ ok: true, declined: !accept });
}

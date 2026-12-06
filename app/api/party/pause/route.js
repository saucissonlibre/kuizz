import { pauseParty } from "../../../../lib/game/index.js";
import { jsonBody, ok, err } from "../../_util.js";

export async function POST(req) {
  const { code, username } = await jsonBody(req);
  return pauseParty(code, username) ? ok({ ok: true }) : err("cannot pause", 400);
}

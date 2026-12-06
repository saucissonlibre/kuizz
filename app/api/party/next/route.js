import { next } from "../../../../lib/game/index.js";
import { jsonBody, ok, err } from "../../_util.js";

export async function POST(req) {
  const { code, username } = await jsonBody(req);
  return next(code, username) ? ok({ ok: true }) : err("cannot advance", 400);
}

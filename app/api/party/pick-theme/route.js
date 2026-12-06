import { pickTheme } from "../../../../lib/game/index.js";
import { jsonBody, ok, err } from "../../_util.js";

export async function POST(req) {
  const { code, username, theme } = await jsonBody(req);
  return pickTheme(code, username, theme) ? ok({ ok: true }) : err("cannot pick theme", 400);
}

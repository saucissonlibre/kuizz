import { answer } from "../../../lib/game/index.js";
import { jsonBody, ok, err  } from "../_util.js";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req) {
  const { code, username, answer: idx } = await jsonBody(req);
  if (!code || !username || !Number.isInteger(idx)) return err("code, username and answer required");
  return answer(code, username, idx) ? ok({ ok: true }) : err("cannot answer", 400);
}

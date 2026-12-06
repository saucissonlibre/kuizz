import { challengeDuel } from "../../../../lib/game/index.js";
import { jsonBody, ok, err } from "../../_util.js";

export async function POST(req) {
  const { from, to } = await jsonBody(req);
  try {
    await challengeDuel(from, to);
    return ok({ ok: true });
  } catch (e) {
    return err(e.message);
  }
}

import { createParty } from "../../../../lib/game/index.js";
import { jsonBody, ok } from "../../_util.js";

export async function POST(req) {
  const { username, numQuestions, questionMs } = await jsonBody(req);
  try {
    const room = createParty(username, numQuestions, questionMs);
    return ok({ code: room.code });
  } catch (e) {
    return ok({ error: e.message }, 400);
  }
}

import { getPlayerStore } from "../../../../lib/store/players.js";
import { cleanName } from "../../../../lib/shared.js";
import { hashPassword, passwordProblem, signIn } from "../../../../lib/auth.js";
import { jsonBody, ok, err } from "../../_util.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req) {
  const { username, password } = await jsonBody(req);
  const name = cleanName(username);
  if (!name) return err("username required");
  const problem = passwordProblem(password);
  if (problem) return err(problem);
  const store = await getPlayerStore();
  const existing = await store.credentials(name);
  if (existing?.hash) return err("username already taken", 409);
  const { salt, hash } = await hashPassword(password);
  await store.setCredentials(name, salt, hash);
  await signIn(name);
  return ok({ player: await store.get(name) });
}

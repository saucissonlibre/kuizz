import { getPlayerStore } from "../../../../lib/store/players.js";
import { cleanName } from "../../../../lib/shared.js";
import { signIn, verifyPassword } from "../../../../lib/auth.js";
import { jsonBody, ok, err } from "../../_util.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req) {
  const { username, password } = await jsonBody(req);
  const name = cleanName(username);
  if (!name || !password) return err("username and password required");
  const store = await getPlayerStore();
  const credentials = await store.credentials(name);
  if (!(await verifyPassword(password, credentials))) return err("wrong username or password", 401);
  await signIn(name);
  return ok({ player: await store.get(name) });
}

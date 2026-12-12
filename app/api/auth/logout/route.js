import { signOut } from "../../../../lib/auth.js";
import { ok } from "../../_util.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST() {
  await signOut();
  return ok({ ok: true });
}

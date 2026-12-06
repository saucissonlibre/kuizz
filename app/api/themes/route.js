import { THEMES } from "../../../lib/questions/loader.js";
import { ok  } from "../_util.js";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  return ok({ themes: THEMES });
}

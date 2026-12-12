import { bus, userKey, roomKey } from "../../../lib/game/bus.js";
import { roomState } from "../../../lib/game/index.js";
import { currentName } from "../../../lib/auth.js";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const code = (searchParams.get("code") || "").toUpperCase();
  const username = await currentName();

  const stream = new ReadableStream({
    start(controller) {
      const enc = new TextEncoder();
      const send = (ev) => {
        try {
          controller.enqueue(enc.encode(`data: ${JSON.stringify(ev)}\n\n`));
        } catch {
          /* closed */
        }
      };
      const unsubs = [];
      if (username) unsubs.push(bus.subscribe(userKey(username), send));
      if (code) {
        unsubs.push(bus.subscribe(roomKey(code), send));
        const st = roomState(code);
        if (st) send({ type: "state", state: st });
      }
      req.signal.addEventListener("abort", () => {
        for (const u of unsubs) u();
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}

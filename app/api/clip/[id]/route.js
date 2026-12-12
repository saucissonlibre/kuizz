import { NextResponse } from "next/server";
import { AUDIO_CLIPS } from "../../../../lib/questions/clips.js";
import { err } from "../../_util.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_CACHE_MS = 20 * 60_000;
const cache = new Map();

function expiryOf(preview) {
  const exp = Number(/exp=(\d+)/.exec(String(preview))?.[1] ?? 0) * 1000;
  return Math.min(exp || Number.POSITIVE_INFINITY, Date.now() + MAX_CACHE_MS);
}

async function previewUrl(id) {
  const hit = cache.get(id);
  if (hit && hit.until > Date.now()) return hit.url;
  const r = await fetch(`https://api.deezer.com/track/${id}`, { cache: "no-store" });
  if (!r.ok) throw new Error(`deezer ${r.status}`);
  const track = await r.json();
  if (!track?.preview) throw new Error("track has no preview");
  cache.set(id, { url: track.preview, until: expiryOf(track.preview) });
  return track.preview;
}

export async function GET(request, { params }) {
  const { id } = await params;
  if (!/^\d+$/.test(String(id)) || !AUDIO_CLIPS[id]) return err("unknown clip", 404);
  try {
    const url = await previewUrl(id);
    return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "no-store" } });
  } catch {
    return err("preview unavailable", 502);
  }
}

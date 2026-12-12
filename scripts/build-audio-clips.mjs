import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BANK = path.join(root, "questions/bank.json");
const OUTPUT = path.join(root, "lib/questions/clips.js");
const FORCE = process.argv.includes("--force");
const DEEZER = "https://api.deezer.com/track";

function normalize(text) {
  return String(text ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const bank = JSON.parse(readFileSync(BANK, "utf8"));
const audio = bank.questions.filter((q) => q.type === "audio");
if (!audio.length) {
  console.log("bank.json has no audio questions — nothing to resolve");
  process.exit(0);
}

const ids = [...new Set(audio.map((q) => String(q.visual)))];
const clips = {};
const problems = [];

for (const id of ids) {
  if (!/^\d+$/.test(id)) {
    problems.push(`"${id}" is not a Deezer track id`);
    continue;
  }
  let track;
  try {
    const r = await fetch(`${DEEZER}/${id}`, { cache: "no-store" });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    track = await r.json();
  } catch (e) {
    problems.push(`track ${id}: ${e.message}`);
    continue;
  }
  if (!track?.preview) {
    problems.push(`track ${id}: no preview stream, the TV could not play it`);
    continue;
  }
  clips[id] = { title: track.title, artist: track.artist?.name ?? null, album: track.album?.title ?? null };
  console.log(`ok   - ${id} ${track.artist?.name ?? "?"} — ${track.title}`);
}

for (const q of audio) {
  const meta = clips[String(q.visual)];
  if (!meta) continue;
  const answer = normalize(q.options[q.answer]);
  const haystack = normalize(`${q.source} ${meta.title} ${meta.artist}`);
  if (!answer || !haystack.includes(answer)) {
    problems.push(`"${q.source}": answer "${q.options[q.answer]}" does not match the track (${meta.artist} — ${meta.title})`);
  }
}

if (problems.length) {
  for (const p of problems) console.log(`FAIL - ${p}`);
  if (!FORCE) {
    console.log(`\n${problems.length} problem(s) — fix them, or pass --force to write clips.js anyway`);
    process.exit(1);
  }
}

const body = Object.entries(clips)
  .map(([id, c]) => `  ${JSON.stringify(id)}: { title: ${JSON.stringify(c.title)}, artist: ${JSON.stringify(c.artist)}, album: ${JSON.stringify(c.album)} },`)
  .join("\n");

writeFileSync(OUTPUT, `export const AUDIO_CLIPS = {\n${body}\n};\n`);
console.log(`\n${Object.keys(clips).length} clip(s) written to lib/questions/clips.js`);

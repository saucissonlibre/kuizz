import { readFileSync } from "node:fs";
import path from "node:path";
import { QUESTION_TYPES, isQuestionType, optionsFor } from "./types.js";
import { COUNTRY_PATHS } from "./countries.js";
import { AUDIO_CLIPS } from "./clips.js";

const bankFile = path.resolve(process.cwd(), "questions/bank.json");

function load() {
  const raw = JSON.parse(readFileSync(bankFile, "utf8"));
  const themes = raw.themes;
  const themeSet = new Set(themes.map((t) => t.id));
  const questions = raw.questions.map((q, i) => {
    const where = `question #${i} (${q.prompt ?? "?"})`;
    if (!themeSet.has(q.theme)) throw new Error(`${where}: unknown theme "${q.theme}"`);
    if (!isQuestionType(q.type)) throw new Error(`${where}: unknown type "${q.type}"`);
    const options = optionsFor(q.type, q);
    if (!Array.isArray(options) || options.length < 2) throw new Error(`${where}: needs at least 2 options`);
    if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= options.length) throw new Error(`${where}: answer index out of range`);
    if (QUESTION_TYPES[q.type].needsVisual && !q.visual) throw new Error(`${where}: type "${q.type}" requires a visual`);
    if (q.type === "map" && !COUNTRY_PATHS[q.visual]) throw new Error(`${where}: unknown map silhouette "${q.visual}" (run npm run countries)`);
    if (QUESTION_TYPES[q.type].needsSource && !q.source) throw new Error(`${where}: type "${q.type}" requires a source credit`);
    if (q.type === "audio" && !AUDIO_CLIPS[q.visual]) throw new Error(`${where}: unknown audio track "${q.visual}" (run npm run clips)`);
    return { theme: q.theme, type: q.type, prompt: q.prompt, visual: q.visual ?? null, source: q.source ?? null, options, answer: q.answer };
  });
  if (!questions.length) throw new Error("bank.json has no questions");
  return { themes, questions };
}

const g = globalThis;
if (!g.__kuizzBank) g.__kuizzBank = load();

export const THEMES = g.__kuizzBank.themes;
export const ALL_QUESTIONS = g.__kuizzBank.questions;

export function themeIds() {
  return THEMES.map((t) => t.id);
}

export function questionsByTheme(themeId) {
  return ALL_QUESTIONS.filter((q) => q.theme === themeId);
}

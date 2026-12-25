import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { QUESTION_TYPES, isQuestionType, isLevel, optionsFor } from "./types.js";
import { COUNTRY_PATHS } from "./countries.js";
import { AUDIO_CLIPS } from "./clips.js";

const bankFile = path.resolve(process.cwd(), "questions/bank.json");
const MEDIA_FOLDERS = { image: "/images/questions/", sound: "/media/sounds/", video: "/media/videos/" };

function uniqueAnswers(values) {
  return [...new Set(values.filter((value) => typeof value === "string" && value.trim()).map((value) => value.trim()))];
}

function cleanAudioTitle(value) {
  return String(value ?? "")
    .replace(/\s*[\(\[][^\)\]]*[\)\]]/g, " ")
    .replace(/\s+(?:remaster(?:ed)?|radio edit)$/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function audioAnswerVariants(value) {
  const original = String(value ?? "").trim();
  const cleaned = cleanAudioTitle(original);
  return uniqueAnswers([
    original,
    cleaned,
    original.replace(/^the\s+/i, ""),
    cleaned.replace(/^the\s+/i, ""),
  ]);
}

function audioAnswers(q) {
  const clip = AUDIO_CLIPS[q.visual];
  const values = [
    clip?.title,
    clip?.artist,
    clip ? `${clip.artist} — ${clip.title}` : null,
    clip ? `${clip.artist} — ${cleanAudioTitle(clip.title)}` : null,
    q.options?.[q.answer],
    ...String(q.source ?? "").split("—").map((part) => part.trim()),
  ];
  for (const value of [...values]) values.push(...audioAnswerVariants(value));
  return uniqueAnswers(values);
}

function audioAnswerText(q) {
  const clip = AUDIO_CLIPS[q.visual];
  if (!clip) return q.options?.[q.answer] ?? "";
  return `${clip.artist} — ${cleanAudioTitle(clip.title) || clip.title}`;
}

function load() {
  const raw = JSON.parse(readFileSync(bankFile, "utf8"));
  const themes = raw.themes;
  const themeSet = new Set(themes.map((t) => t.id));
  const questions = raw.questions.map((q, i) => {
    const where = `question #${i} (${q.prompt ?? "?"})`;
    if (!themeSet.has(q.theme)) throw new Error(`${where}: unknown theme "${q.theme}"`);
    if (!q.level || !isLevel(q.level)) throw new Error(`${where}: missing or unknown level "${q.level}" (easy, medium or hard)`);
    if (!isQuestionType(q.type)) throw new Error(`${where}: unknown type "${q.type}"`);
    const options = optionsFor(q.type, q);
    if (!Array.isArray(options) || options.length < 2) throw new Error(`${where}: needs at least 2 options`);
    if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= options.length) throw new Error(`${where}: answer index out of range`);
    if (QUESTION_TYPES[q.type].needsVisual && !q.visual) throw new Error(`${where}: type "${q.type}" requires a visual`);
    if (q.type === "map" && !COUNTRY_PATHS[q.visual]) throw new Error(`${where}: unknown map silhouette "${q.visual}" (run npm run countries)`);
    if (QUESTION_TYPES[q.type].needsSource && !q.source) throw new Error(`${where}: type "${q.type}" requires a source credit`);
    if (q.type === "audio" && !AUDIO_CLIPS[q.visual]) throw new Error(`${where}: unknown audio track "${q.visual}" (run npm run clips)`);
    const { mediaPath } = QUESTION_TYPES[q.type];
    if (mediaPath) {
      if (typeof q.visual !== "string" || !mediaPath.test(q.visual)) throw new Error(`${where}: ${q.type} visual must be a file in ${MEDIA_FOLDERS[q.type]}`);
      if (!existsSync(path.resolve(process.cwd(), "public", q.visual.slice(1)))) throw new Error(`${where}: ${q.type} file not found "${q.visual}"`);
    }
    const freeText = Boolean(QUESTION_TYPES[q.type].freeText);
    const acceptedAnswers = freeText ? audioAnswers(q) : [];
    if (freeText && !acceptedAnswers.length) throw new Error(`${where}: free-text question needs an accepted answer`);
    return {
      theme: q.theme,
      level: q.level,
      type: q.type,
      prompt: q.prompt,
      visual: q.visual ?? null,
      source: q.source ?? null,
      options,
      answer: q.answer,
      ...(freeText ? { freeText: true, acceptedAnswers, answerText: audioAnswerText(q) } : {}),
    };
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

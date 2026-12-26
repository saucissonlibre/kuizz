export const QUESTION_TYPES = {
  text: { label: "Texte", needsVisual: false },
  truefalse: { label: "Vrai / Faux", needsVisual: false, fixedOptions: ["Vrai", "Faux"] },
  flag: { label: "Drapeau", needsVisual: true },
  map: { label: "Silhouette de carte", needsVisual: true },
  image: { label: "Image", needsVisual: true, needsSource: true, mediaPath: /^\/images\/questions\/[a-z0-9][a-z0-9-]*\.(?:jpg|jpeg|png|webp|svg)$/i },
  sound: { label: "Son", needsVisual: true, needsSource: true, mediaPath: /^\/media\/sounds\/[a-z0-9][a-z0-9-]*\.mp3$/ },
  video: { label: "Vidéo", needsVisual: true, needsSource: true, mediaPath: /^\/media\/videos\/[a-z0-9][a-z0-9-]*\.mp4$/ },
  audio: { label: "Extrait audio", needsVisual: true, needsSource: true, freeText: true },
  spelling: { label: "Orthographe", needsVisual: false },
};

// Types that show or play something, as opposed to a plain written question.
export function isMediaType(id) {
  return QUESTION_TYPES[id]?.needsVisual === true;
}

// Types that make noise or move on their own: no waiting jingle over them.
export const NOISY_TYPES = ["audio", "sound", "video"];

// Videos that uncover their answer little by little: the sooner, the better.
const REVEALING = /^\/media\/videos\/(?:zoom|photo|contour|drapeau|ciel|emoji)-/;

export function isRevealing(q) {
  return q?.type === "video" && REVEALING.test(q.visual ?? "");
}

export const LEVELS = {
  easy: { label: "Facile" },
  medium: { label: "Moyen" },
  hard: { label: "Difficile" },
};

export function isQuestionType(id) {
  return Object.hasOwn(QUESTION_TYPES, id);
}

export const DEFAULT_LEVEL = "medium";

export function isLevel(id) {
  return Object.hasOwn(LEVELS, id);
}

// A game can mix several levels. Accepts a list or a single id, in any order.
export function cleanLevels(value) {
  const asked = Array.isArray(value) ? value : [value];
  const levels = Object.keys(LEVELS).filter((id) => asked.includes(id));
  return levels.length ? levels : [DEFAULT_LEVEL];
}

export function levelsLabel(value) {
  const levels = cleanLevels(value);
  return levels.length === Object.keys(LEVELS).length ? "Tous niveaux" : levels.map((id) => LEVELS[id].label).join(" + ");
}

export function optionsFor(type, q) {
  const t = QUESTION_TYPES[type];
  if (t.fixedOptions) return t.fixedOptions;
  return q.options;
}

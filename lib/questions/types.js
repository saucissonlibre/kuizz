export const QUESTION_TYPES = {
  text: { label: "Texte", needsVisual: false },
  odd: { label: "Intrus", needsVisual: true },
  truefalse: { label: "Vrai / Faux", needsVisual: false, fixedOptions: ["Vrai", "Faux"] },
  emoji: { label: "Emoji", needsVisual: true },
  flag: { label: "Drapeau", needsVisual: true },
  map: { label: "Silhouette de carte", needsVisual: true },
  audio: { label: "Extrait audio", needsVisual: true, needsSource: true },
};

export const LEVELS = {
  easy: { label: "Facile" },
  medium: { label: "Moyen" },
  hard: { label: "Difficile" },
};

export function isQuestionType(id) {
  return Object.hasOwn(QUESTION_TYPES, id);
}

export function isLevel(id) {
  return Object.hasOwn(LEVELS, id);
}

export function optionsFor(type, q) {
  const t = QUESTION_TYPES[type];
  if (t.fixedOptions) return t.fixedOptions;
  return q.options;
}

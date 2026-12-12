export const QUESTION_TYPES = {
  text: { label: "Text", needsVisual: false },
  truefalse: { label: "True / False", needsVisual: false, fixedOptions: ["True", "False"] },
  emoji: { label: "Emoji", needsVisual: true },
  flag: { label: "Flag", needsVisual: true },
  map: { label: "Map silhouette", needsVisual: true },
  audio: { label: "Audio clip", needsVisual: true, needsSource: true },
};

export function isQuestionType(id) {
  return Object.hasOwn(QUESTION_TYPES, id);
}

export function optionsFor(type, q) {
  const t = QUESTION_TYPES[type];
  if (t.fixedOptions) return t.fixedOptions;
  return q.options;
}

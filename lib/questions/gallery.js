export function galleryExamples(questions, types, { theme = "all", level = "all" } = {}) {
  return types.map((type) => ({
    ...type,
    example:
      questions.find(
        (q) =>
          q.type === type.id &&
          (theme === "all" || q.theme === theme) &&
          (level === "all" || q.level === level)
      ) ?? null,
  }));
}

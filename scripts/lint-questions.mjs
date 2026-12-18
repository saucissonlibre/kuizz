import { ALL_QUESTIONS, THEMES } from "../lib/questions/loader.js";
import { LEVELS } from "../lib/questions/types.js";

const errors = [];
const questions = ALL_QUESTIONS;

for (const theme of THEMES) {
  const themed = questions.filter((q) => q.theme === theme.id);
  if (themed.length < 60) errors.push(`${theme.id}: ${themed.length} questions, at least 60 required`);
  for (const level of Object.keys(LEVELS)) {
    const count = themed.filter((q) => q.level === level).length;
    if (count < 20) errors.push(`${theme.id}/${level}: ${count} questions, at least 20 required`);
  }
  const trueFalse = themed.filter((q) => q.type === "truefalse");
  const answers = new Set(trueFalse.map((q) => q.answer));
  if (trueFalse.length > 1 && answers.size < 2) errors.push(`${theme.id}: true/false answers are not balanced`);
}

const trueFalse = questions.filter((q) => q.type === "truefalse");
for (const answer of [0, 1]) {
  const ratio = trueFalse.filter((q) => q.answer === answer).length / trueFalse.length;
  if (ratio < 0.35 || ratio > 0.65) errors.push(`true/false answer ${answer}: ratio ${ratio.toFixed(2)} outside 0.35..0.65`);
}

const seen = new Set();
for (const [index, q] of questions.entries()) {
  const where = `question #${index} (${q.prompt})`;
  if (!q.prompt?.trim()) errors.push(`${where}: empty prompt`);
  const expectedOptions = q.type === "truefalse" ? 2 : 4;
  if (q.options.length !== expectedOptions) errors.push(`${where}: expected ${expectedOptions} options for ${q.type}`);
  if (q.type === "odd" && !q.visual) errors.push(`${where}: Intrus question requires a visual`);
  if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.options.length) errors.push(`${where}: invalid answer`);
  const options = q.options.map((option) => String(option).trim().toLowerCase());
  if (new Set(options).size !== options.length) errors.push(`${where}: duplicate options`);
  const key = `${q.theme}:${q.prompt}:${q.visual ?? ""}`.toLowerCase();
  if (seen.has(key)) errors.push(`${where}: duplicate question`);
  seen.add(key);
}

if (errors.length) {
  for (const error of errors) console.error(`FAIL ${error}`);
  process.exit(1);
}

const distribution = {};
for (const q of questions) distribution[q.answer] = (distribution[q.answer] ?? 0) + 1;
console.log(`OK ${questions.length} questions, ${THEMES.length} themes, true/false ${trueFalse.filter((q) => q.answer === 0).length}/${trueFalse.filter((q) => q.answer === 1).length}`);
console.log(`Raw answer positions (shuffled at draw time): ${JSON.stringify(distribution)}`);

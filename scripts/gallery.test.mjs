import test from "node:test";
import assert from "node:assert/strict";
import { galleryExamples } from "../lib/questions/gallery.js";

const types = [
  { id: "text", label: "Texte", count: 3 },
  { id: "image", label: "Image", count: 1 },
  { id: "audio", label: "Extrait audio", count: 0 },
];

const questions = [
  { idx: 0, type: "text", theme: "geography", level: "easy" },
  { idx: 1, type: "text", theme: "history", level: "hard" },
  { idx: 2, type: "text", theme: "history", level: "hard" },
  { idx: 3, type: "image", theme: "geography", level: "easy" },
];

test("gallery selects only one example per question type", () => {
  const examples = galleryExamples(questions, types);
  assert.deepEqual(examples.map((group) => group.example?.idx ?? null), [0, 3, null]);
  assert.equal(examples[0].label, "Texte");
  assert.equal(examples[0].count, 3);
});

test("gallery examples respect theme and level filters", () => {
  const historyHard = galleryExamples(questions, types, { theme: "history", level: "hard" });
  assert.deepEqual(historyHard.map((group) => group.example?.idx ?? null), [1, null, null]);

  const easy = galleryExamples(questions, types, { level: "easy" });
  assert.deepEqual(easy.map((group) => group.example?.idx ?? null), [0, 3, null]);
});

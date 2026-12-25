import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const loaderUrl = new URL("../lib/questions/loader.js", import.meta.url).href;

function loadWithImage(t, visual, createFile = false, type = "image") {
  const directory = mkdtempSync(path.join(tmpdir(), "kuizz-image-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  mkdirSync(path.join(directory, "questions"), { recursive: true });
  const question = {
    theme: "geography",
    level: "easy",
    type,
    prompt: "Que voit-on ?",
    visual,
    source: "Test",
    options: ["A", "B"],
    answer: 0,
  };
  writeFileSync(path.join(directory, "questions/bank.json"), JSON.stringify({
    themes: [{ id: "geography", name: "Géographie", icon: "🌍" }],
    questions: [question],
  }));
  if (createFile) {
    mkdirSync(path.join(directory, "public/images/questions"), { recursive: true });
    writeFileSync(path.join(directory, "public/images/questions/test.jpg"), "test");
  }
  return spawnSync(process.execPath, ["--input-type=module", "--eval", `await import(${JSON.stringify(loaderUrl)});`], {
    cwd: directory,
    encoding: "utf8",
  });
}

test("image questions accept an existing local asset", (t) => {
  const result = loadWithImage(t, "/images/questions/test.jpg", true);
  assert.equal(result.status, 0, result.stderr);
});

test("image questions reject a missing local asset", (t) => {
  const result = loadWithImage(t, "/images/questions/test.jpg");
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /image file not found/);
});

test("image questions reject remote and traversal paths", (t) => {
  for (const visual of ["https://example.com/test.jpg", "/images/questions/../secret.jpg"]) {
    const result = loadWithImage(t, visual);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /image visual must be a file in \/images\/questions\//);
  }
});

test("sound and video questions only accept existing files from their folder", (t) => {
  for (const [type, visual, error] of [
    ["sound", "/media/sounds/none.mp3", /sound file not found/],
    ["sound", "/media/videos/none.mp4", /sound visual must be a file in \/media\/sounds\//],
    ["video", "/media/videos/none.mp4", /video file not found/],
    ["video", "https://example.com/a.mp4", /video visual must be a file in \/media\/videos\//],
  ]) {
    const result = loadWithImage(t, visual, false, type);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, error);
  }
});

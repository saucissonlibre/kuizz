import { ALL_QUESTIONS, questionsByTheme } from "../questions/loader.js";
import { lastPlayed, markPlayed, questionKey } from "./history.js";
import { shuffleQuestion } from "./questions.js";
import { roomLevels } from "./engine.js";
import { isMediaType } from "../questions/types.js";
import { shuffle } from "../shared.js";

// Never-played questions first; once they have all been served, pick among the
// quarter that was played the longest ago.
function freshest(candidates) {
  const unplayed = candidates.filter((q) => !lastPlayed(q));
  if (unplayed.length) return unplayed;
  return [...candidates]
    .sort((a, b) => lastPlayed(a) - lastPlayed(b))
    .slice(0, Math.ceil(candidates.length / 4));
}

const pick = (list) => list[Math.floor(Math.random() * list.length)];

const MEDIA_SHARE = 0.7;
// Below this, a theme's played media would come back too often: use its written questions.
const REPLAYABLE_MEDIA = 20;

// Mostly questions with a picture, a sound or a video, without wearing out a
// theme that only has a few of them.
function mediaFirst(candidates) {
  if (Math.random() >= MEDIA_SHARE) return candidates;
  const media = candidates.filter((q) => isMediaType(q.type));
  return media.length >= REPLAYABLE_MEDIA || media.some((q) => !lastPlayed(q)) ? media : candidates;
}

// A level holds fewer questions per theme than a long party can ask for, so the
// other chosen levels, then all of them, take over once it runs out.
function drawQuestion(themeId, level, levels, used) {
  const bank = themeId === "random" ? ALL_QUESTIONS : questionsByTheme(themeId);
  const unused = bank.filter((q) => !used.has(questionKey(q)));
  const pools = [unused.filter((q) => q.level === level), unused.filter((q) => levels.includes(q.level)), unused];
  const candidates = freshest(mediaFirst(pools.find((pool) => pool.length) ?? []));
  if (!candidates.length) {
    const scope = themeId === "random" ? "tous les thèmes" : `le thème "${themeId}"`;
    throw new Error(`Plus de questions disponibles dans ${scope}`);
  }
  // Theme first, then type, so that neither the largest theme nor the most
  // common type takes over the game.
  const theme = pick([...new Set(candidates.map((q) => q.theme))]);
  const inTheme = candidates.filter((q) => q.theme === theme);
  const media = pick([...new Set(inTheme.map((q) => q.type))].filter(isMediaType));
  const written = inTheme.filter((q) => !isMediaType(q.type));
  const question = pick(written.length ? inTheme : inTheme.filter((q) => q.type === media));
  used.add(questionKey(question));
  return question;
}

// Questions alternate between players, each drawn from its owner's theme. Every
// player gets the same level within a round, and the chosen levels take turns.
export function buildQueue(room) {
  const used = new Set();
  const drawn = [];
  const levels = shuffle(roomLevels(room));
  for (let i = 0; i < room.numQuestions; i++) {
    const owner = room.order[i % room.order.length];
    const level = levels[Math.floor(i / room.order.length) % levels.length];
    drawn.push({ owner, question: drawQuestion(room.players.get(owner).theme, level, levels, used) });
  }
  markPlayed(drawn.map((d) => d.question));
  return drawn.map(({ owner, question }) => ({ owner, ...shuffleQuestion(question) }));
}

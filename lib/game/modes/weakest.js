import { makeCode, clamp, cleanName, shuffle } from "../../shared.js";
import { themeIds } from "../../questions/loader.js";
import { cleanLevels } from "../../questions/types.js";
import { rooms, roomExists } from "../rooms.js";
import { FAST, VIEWS, addPlayer, after, broadcastRoom, clearTimers, finishRoom, publicState } from "../engine.js";
import { drawFor } from "../draw.js";
import { weakestHighlights } from "../weakest-highlights.js";

// « Le maillon faible »: players answer in turn to raise a shared chain of money,
// vote somebody out at the end of each round, and the ones who left can earn
// their way back with a flawless minute on their phone.
//
// Everything specific to the mode lives in `room.wl`, which only holds plain
// JSON so that the room survives a restart. Every deadline is stored there, and
// `arm` sets the single timer that wakes the room up at the earliest one.

export const CHAIN = [20, 50, 100, 200, 300, 450, 600, 800, 1000];
export const FINAL_QUESTIONS = 5;
const NEWS_MS = 15_000;
const FINAL_LIMIT = 10;
export const MIN_PLAYERS = 3;
export const BLANK_VOTE = "";

const TIMES = FAST
  ? { question: 1500, minQuestion: 500, round: 3000, minRound: 1000, intro: 200, reveal: 300, vote: 2000, verdict: 400, comeback: 1500, comebackStep: 500, comebackQuestion: 1000, comebackLock: 200 }
  : { question: 15000, minQuestion: 5000, round: 180_000, minRound: 60_000, intro: 6000, reveal: 6000, vote: 45_000, verdict: 14_000, comeback: 60_000, comebackStep: 15_000, comebackQuestion: 12_000, comebackLock: 8000 };

// The turn player reads the TV; people on their way back only have their phone,
// in a room where the TV is already making noise.
const TV_TYPES = (q) => q.type !== "audio";
const PHONE_TYPES = (q) => !["audio", "sound", "video"].includes(q.type);

const pick = (list) => list[Math.floor(Math.random() * list.length)];
export const chainValue = (step) => (step > 0 ? CHAIN[step - 1] : 0);
export const activeNames = (room) => room.order.filter((name) => !room.wl?.out[name]);

const newStats = () => ({ asked: 0, correct: 0, ms: 0, banked: 0, broken: 0 });
const statsOf = (table, name) => (table[name] ??= newStats());

// Best first: success rate, then money banked, then speed.
export function byStrength(table) {
  const rate = (s) => (s.asked ? s.correct / s.asked : -1);
  return (a, b) => {
    const x = table[a] ?? newStats();
    const y = table[b] ?? newStats();
    return rate(y) - rate(x) || y.banked - x.banked || x.ms / (x.asked || 1) - y.ms / (y.asked || 1);
  };
}

// The theme a player picks is for the others: they are never asked about it.
function draw(room, player, accept) {
  const mine = room.players.get(player)?.theme;
  const themes = room.order.map((name) => room.players.get(name).theme).filter((theme) => theme === "random" || theme !== mine);
  return drawFor({ themes, levels: cleanLevels(room.meta.levels), used: room.wl.used, accept: (q) => accept(q) && q.theme !== mine });
}

const isRight = (question, answer) => answer === question.answer;
const answerText = (question) => question.options[question.answer];

function nextPlayer(room, after) {
  const active = activeNames(room);
  const from = room.order.indexOf(after);
  return active.find((name) => room.order.indexOf(name) > from) ?? active[0] ?? null;
}

// Who plays now, then who plays after, as far as the active players go.
function turnOrder(room) {
  const { final, current, next } = room.wl;
  const names = final ? final.players : activeNames(room);
  const first = next ?? current?.player;
  const from = names.indexOf(first);
  if (from >= 0) return [...names.slice(from), ...names.slice(0, from)];
  const follower = nextPlayer(room, first);
  return follower ? [...names.slice(names.indexOf(follower)), ...names.slice(0, names.indexOf(follower))] : names;
}

function setPhase(room, phase, ms) {
  room.phase = phase;
  room.wl.deadline = Date.now() + ms;
  room.wl.total = ms;
}

function announce(room, icon, text) {
  room.wl.news = { id: ++room.wl.seq, icon, text, at: Date.now() };
}

function startRound(room) {
  const wl = room.wl;
  wl.round += 1;
  wl.chain = 0;
  wl.roundPot = 0;
  wl.roundStats = {};
  wl.current = null;
  wl.result = null;
  wl.votes = {};
  wl.verdict = null;
  const active = activeNames(room);
  // As on television, the strongest link of the last round opens the next one.
  wl.next = active.includes(wl.strongest) ? wl.strongest : active[0];
  wl.roundDeadline = Date.now() + TIMES.intro + wl.roundMs;
  setPhase(room, "intro", TIMES.intro);
}

function startTurn(room) {
  const wl = room.wl;
  const player = activeNames(room).includes(wl.next) ? wl.next : nextPlayer(room, wl.next);
  if (wl.news && Date.now() - wl.news.at > NEWS_MS) wl.news = null;
  wl.seq += 1;
  wl.current = { ...draw(room, player, TV_TYPES), id: wl.seq, player };
  wl.result = null;
  wl.next = null;
  setPhase(room, "question", room.config.questionMs);
}

function resolveTurn(room, answer, { skipped = false } = {}) {
  const wl = room.wl;
  const { current } = wl;
  const answered = answer !== undefined;
  const correct = answered && isRight(current, answer);
  const ms = Math.min(room.config.questionMs, Math.max(0, room.config.questionMs - (wl.deadline - Date.now())));
  const result = { player: current.player, answered, correct, skipped, answer: answer ?? null, lost: 0, jackpot: false };
  if (!skipped) {
    for (const table of [wl.roundStats, wl.totals]) {
      const stats = statsOf(table, current.player);
      stats.asked += 1;
      stats.ms += ms;
      if (correct) stats.correct += 1;
    }
    room.rounds.push({
      theme: current.theme,
      type: current.type,
      results: { [current.player]: { correct, gained: 0, answered, passed: false, ms: answered ? ms : null } },
    });
    if (wl.final) wl.final.answers[current.player].push(correct);
    else if (correct) {
      wl.chain += 1;
      if (wl.chain === CHAIN.length) {
        result.jackpot = true;
        bankChain(room, current.player);
      }
    } else {
      result.lost = chainValue(wl.chain);
      statsOf(wl.totals, current.player).broken += result.lost;
      wl.chain = 0;
    }
  }
  wl.result = result;
  wl.next = wl.final ? wl.final.players.find((name) => name !== current.player) : nextPlayer(room, current.player);
  setPhase(room, "reveal", TIMES.reveal);
}

function bankChain(room, name) {
  const wl = room.wl;
  const amount = chainValue(wl.chain);
  wl.pot += amount;
  wl.roundPot += amount;
  wl.chain = 0;
  for (const table of [wl.roundStats, wl.totals]) statsOf(table, name).banked += amount;
  statsOf(wl.totals, name).banks = (statsOf(wl.totals, name).banks ?? 0) + 1;
  wl.lastBank = { id: (wl.lastBank?.id ?? 0) + 1, player: name, amount };
}

function endRound(room) {
  const wl = room.wl;
  wl.lostAtGong = chainValue(wl.chain);
  wl.chain = 0;
  wl.next = null;
  const active = activeNames(room);
  if (active.length <= 2) return startFinal(room);
  const ranked = [...active].sort(byStrength(wl.roundStats));
  wl.strongest = ranked[0];
  wl.weakest = ranked.at(-1);
  statsOf(wl.totals, wl.strongest).strongest = (statsOf(wl.totals, wl.strongest).strongest ?? 0) + 1;
  wl.candidates = active;
  wl.votes = {};
  setPhase(room, "vote", TIMES.vote);
}

const GOODBYES = [
  (n) => `${n}, vous êtes le maillon faible. Au revoir !`,
  (n) => `${n}, la porte est là. Oui, celle avec écrit « sortie ».`,
  (n) => `${n}, l'équipe a parlé. Elle a surtout parlé de vous.`,
  (n) => `${n}, même la chaîne de votre vélo était plus solide. Au revoir !`,
  (n) => `${n}, on garde vos bonnes réponses en souvenir. Ça prendra peu de place.`,
];
const UNFAIR = [
  (n) => `${n} n'était pourtant pas le maillon faible. Ça s'appelle un règlement de comptes. Au revoir !`,
  (n) => `${n}, vous répondiez trop bien, c'était suspect. Au revoir !`,
];
const NOBODY = [
  () => "Personne ne part. Quelle belle bande de diplomates.",
  () => "Aucun éliminé. Le courage, c'est pour la prochaine manche.",
];

function closeVote(room) {
  const wl = room.wl;
  const present = wl.candidates.filter((name) => room.players.has(name));
  const tally = Object.fromEntries(present.map((name) => [name, 0]));
  let blanks = 0;
  for (const target of Object.values(wl.votes)) {
    if (target === BLANK_VOTE) blanks += 1;
    else if (target in tally) tally[target] += 1;
  }
  for (const [voter, target] of Object.entries(wl.votes)) {
    const mine = statsOf(wl.totals, voter);
    if (target === BLANK_VOTE) mine.blanks = (mine.blanks ?? 0) + 1;
    else statsOf(wl.totals, target).votes = (statsOf(wl.totals, target).votes ?? 0) + 1;
  }
  const top = Math.max(0, ...Object.values(tally));
  const tied = present.filter((name) => tally[name] === top);
  let out = null;
  // Sparing everybody wins ties: it takes a real majority to send somebody away.
  if (top > blanks) {
    const casting = wl.votes[wl.strongest];
    out = tied.length === 1 ? tied[0] : tied.includes(casting) ? casting : [...tied].sort(byStrength(wl.roundStats)).at(-1);
  }
  if (out) {
    wl.out[out] = { round: wl.round, order: ++wl.exits };
    const stats = statsOf(wl.totals, out);
    stats.exits = (stats.exits ?? 0) + 1;
    if (out === wl.strongest) stats.robbed = true;
  }
  wl.verdict = {
    out,
    tie: Boolean(out) && tied.length > 1,
    tally,
    blanks,
    votes: { ...wl.votes },
    strongest: wl.strongest,
    weakest: wl.weakest,
    stats: Object.fromEntries(present.map((name) => [name, { asked: 0, correct: 0, banked: 0, ...wl.roundStats[name] }])),
    text: pick(!out ? NOBODY : out === wl.weakest ? GOODBYES : UNFAIR)(out),
  };
  setPhase(room, "verdict", TIMES.verdict);
}

function afterVerdict(room) {
  const wl = room.wl;
  const active = activeNames(room);
  const nobodyCanReturn = !Object.keys(wl.out).length;
  if (wl.round >= wl.rounds || (active.length <= 2 && nobodyCanReturn)) startFinal(room);
  else startRound(room);
}

function startFinal(room) {
  const wl = room.wl;
  const active = [...activeNames(room)].sort(byStrength(wl.totals));
  wl.comebacks = {};
  wl.verdict = null;
  if (active.length < 2) return finish(room, active[0] ?? null);
  const players = active.slice(0, 2);
  wl.final = { players, answers: Object.fromEntries(players.map((name) => [name, []])) };
  wl.chain = 0;
  wl.current = null;
  wl.result = null;
  wl.next = players[0];
  wl.roundDeadline = null;
  setPhase(room, "intro", TIMES.intro);
}

// The name of the winner, or null while the final is still open.
export function finalWinner({ players: [a, b], answers }, totals = {}) {
  const right = (name) => answers[name].filter(Boolean).length;
  const left = (name) => Math.max(0, FINAL_QUESTIONS - answers[name].length);
  if (right(a) > right(b) + left(b) && left(a) + left(b) > 0) return a;
  if (right(b) > right(a) + left(a) && left(a) + left(b) > 0) return b;
  if (answers[a].length !== answers[b].length || answers[a].length < FINAL_QUESTIONS) return null;
  if (right(a) !== right(b)) return right(a) > right(b) ? a : b;
  // Sudden death cannot last forever: the best record of the game settles it.
  return answers[a].length >= FINAL_LIMIT ? [a, b].sort(byStrength(totals))[0] : null;
}

function finish(room, winner) {
  const wl = room.wl;
  const strength = byStrength(wl.totals);
  const finalists = wl.final?.players ?? [];
  const place = (name) => (name === winner ? 0 : finalists.includes(name) ? 1 : wl.out[name] ? 3 : 2);
  const ranking = [...room.order]
    .sort((a, b) => place(a) - place(b) || (wl.out[b]?.order ?? 0) - (wl.out[a]?.order ?? 0) || strength(a, b))
    .map((name, index) => ({ name, rank: index + 1, score: name === winner ? wl.pot : 0 }));
  wl.comebacks = {};
  wl.deadline = null;
  finishRoom(room, {
    ranking,
    winner,
    winners: winner ? [winner] : [],
    draw: false,
    pot: wl.pot,
    rounds: room.rounds,
    ...weakestHighlights({ names: room.order, totals: wl.totals, rounds: room.rounds, winner, pot: wl.pot }),
  });
}

// What happens when the current phase runs out of time.
function step(room) {
  const wl = room.wl;
  if (room.phase === "intro") {
    // The clock of the round starts with its first question.
    if (!wl.final) wl.roundDeadline = Date.now() + wl.roundMs;
    startTurn(room);
  } else if (room.phase === "question") resolveTurn(room, undefined);
  else if (room.phase === "reveal") {
    if (wl.final) {
      const winner = finalWinner(wl.final, wl.totals);
      if (winner) finish(room, winner);
      else startTurn(room);
    } else if (Date.now() >= wl.roundDeadline) endRound(room);
    else startTurn(room);
  } else if (room.phase === "vote") closeVote(room);
  else if (room.phase === "verdict") afterVerdict(room);
}

// ---------- coming back ----------

function askComeback(room, name, attempt) {
  room.wl.seq += 1;
  attempt.question = { ...draw(room, name, PHONE_TYPES), id: room.wl.seq };
  attempt.deadline = Date.now() + TIMES.comebackQuestion;
}

function comebackMs(room, name) {
  return TIMES.comeback + TIMES.comebackStep * (room.wl.totals[name]?.returns ?? 0);
}

function startComeback(room, name) {
  const wl = room.wl;
  const previous = wl.comebacks[name];
  if (!wl.out[name] || wl.final || previous?.question || (previous?.lockedUntil ?? 0) > Date.now()) return false;
  if (!["intro", "question", "reveal", "vote", "verdict"].includes(room.phase)) return false;
  const total = comebackMs(room, name);
  const attempt = { startedAt: Date.now(), goal: Date.now() + total, total, done: 0 };
  wl.comebacks[name] = attempt;
  const stats = statsOf(wl.totals, name);
  stats.attempts = (stats.attempts ?? 0) + 1;
  askComeback(room, name, attempt);
  return true;
}

function failComeback(room, name, answer) {
  const { question, done, startedAt } = room.wl.comebacks[name];
  room.wl.comebacks[name] = {
    lockedUntil: Date.now() + TIMES.comebackLock,
    failed: {
      prompt: question.prompt,
      answerText: answerText(question),
      yours: answer === undefined ? null : question.options[answer],
      done,
      seconds: Math.round((Date.now() - startedAt) / 1000),
    },
  };
}

// The minute is up only once a last question has been answered: running down the
// clock on an open question does not count.
function answerComeback(room, name, answer) {
  const wl = room.wl;
  const attempt = wl.comebacks[name];
  if (!isRight(attempt.question, answer)) {
    failComeback(room, name, answer);
    return;
  }
  attempt.done += 1;
  if (Date.now() < attempt.goal) {
    askComeback(room, name, attempt);
    return;
  }
  delete wl.comebacks[name];
  delete wl.out[name];
  const stats = statsOf(wl.totals, name);
  stats.returns = (stats.returns ?? 0) + 1;
  announce(room, "🧟", pick([
    `${name} revient d'entre les éliminés !`,
    `${name} est de retour, et n'a pas oublié qui a voté contre.`,
    `Sans-faute de ${name} : retour dans la partie !`,
  ]));
}

// ---------- clock ----------

export function arm(room) {
  const { wl } = room;
  if (!wl || !running(room)) return;
  clearTimers(room);
  const deadlines = [wl.deadline, ...Object.values(wl.comebacks).map((c) => (c.question ? c.deadline : null))].filter(Boolean);
  if (deadlines.length) after(room, Math.max(0, Math.min(...deadlines) - Date.now()), () => tick(room));
}

function tick(room) {
  const now = Date.now();
  for (const [name, attempt] of Object.entries(room.wl.comebacks)) {
    if (attempt.question && attempt.deadline <= now) failComeback(room, name, undefined);
  }
  if (room.wl.deadline <= now) step(room);
  settle(room);
}

function settle(room) {
  if (room.phase === "ended") return;
  arm(room);
  broadcastRoom(room);
}

function shiftDeadlines(room, ms) {
  const wl = room.wl;
  wl.deadline += ms;
  if (wl.roundDeadline) wl.roundDeadline += ms;
  for (const attempt of Object.values(wl.comebacks)) {
    for (const key of ["startedAt", "goal", "deadline", "lockedUntil"]) if (attempt[key]) attempt[key] += ms;
  }
}

const running = (room) => !["lobby", "paused", "ended"].includes(room.phase);

function freeze(room) {
  room.prePause = room.phase;
  room.pausedAt = Date.now();
  room.phase = "paused";
}

function closeVoteIfComplete(room) {
  if (room.phase !== "vote") return;
  const present = room.wl.candidates.filter((name) => room.players.has(name));
  // People left during the vote: two players do not eliminate each other.
  if (present.length <= 2) room.wl.votes = {};
  else if (!present.every((name) => name in room.wl.votes)) return;
  closeVote(room);
}

function removePlayer(room, name) {
  const { wl } = room;
  const finalist = wl?.final?.players.includes(name);
  const wasNext = wl?.next === name;
  const successor = wl ? nextPlayer(room, name) : null;
  room.players.delete(name);
  room.order = room.order.filter((player) => player !== name);
  if (!wl || room.phase === "ended") return;
  delete wl.out[name];
  delete wl.comebacks[name];
  delete wl.votes[name];
  for (const [voter, target] of Object.entries(wl.votes)) if (target === name) delete wl.votes[voter];
  const active = activeNames(room);
  if (finalist) return finish(room, wl.final.players.find((player) => player !== name));
  if (active.length < 2 && !wl.final) return finish(room, active[0] ?? null);
  if (wasNext) wl.next = successor === name ? active[0] : successor;
  const phase = room.phase === "paused" ? room.prePause : room.phase;
  if (phase === "question" && wl.current.player === name) {
    // The question leaves with the player; the chain goes on.
    const paused = room.phase === "paused";
    if (paused) shiftDeadlines(room, Date.now() - room.pausedAt);
    wl.next = successor;
    startTurn(room);
    if (paused) freeze(room);
  } else closeVoteIfComplete(room);
  arm(room);
}

function view(room, state) {
  const { wl } = room;
  if (!wl) return {};
  const paused = room.phase === "paused";
  const phase = paused ? room.prePause : room.phase;
  // While paused, clients count from the moment the pause started.
  const now = paused ? room.pausedAt : null;
  const c = wl.current;
  const showQuestion = (phase === "question" || phase === "reveal") && c;
  return {
    question: undefined,
    paused,
    weakest: {
      phase,
      now,
      round: wl.round,
      rounds: wl.rounds,
      roundMs: wl.roundMs,
      roundDeadline: wl.roundDeadline,
      deadline: wl.deadline,
      total: wl.total,
      pot: wl.pot,
      roundPot: wl.roundPot,
      steps: CHAIN,
      chain: wl.chain,
      next: wl.next,
      turns: turnOrder(room),
      news: wl.news ?? null,
      lastBank: wl.lastBank ?? null,
      active: activeNames(room),
      out: room.order.filter((name) => wl.out[name]),
      result: phase === "reveal" ? wl.result : null,
      question: showQuestion ? {
        id: c.id,
        player: c.player,
        theme: c.theme,
        type: c.type,
        prompt: c.prompt,
        visual: c.visual,
        options: c.options,
        ...(phase === "reveal" ? { answer: c.answer, answerText: answerText(c), source: c.source ?? null } : {}),
      } : null,
      vote: phase === "vote" ? {
        candidates: wl.candidates.filter((name) => room.players.has(name)),
        voted: Object.keys(wl.votes),
        lostAtGong: wl.lostAtGong,
      } : null,
      verdict: phase === "verdict" ? wl.verdict : null,
      final: wl.final ?? null,
      comebacks: Object.fromEntries(Object.keys(wl.out).filter(() => !wl.final).map((name) => {
        const attempt = wl.comebacks[name] ?? {};
        const q = attempt.question;
        return [name, {
          total: attempt.total ?? comebackMs(room, name),
          startedAt: attempt.startedAt ?? null,
          goal: attempt.goal ?? null,
          done: attempt.done ?? 0,
          lockedUntil: attempt.lockedUntil ?? null,
          failed: attempt.failed ?? null,
          question: q ? { id: q.id, theme: q.theme, type: q.type, prompt: q.prompt, visual: q.visual, options: q.options, deadline: attempt.deadline, total: TIMES.comebackQuestion } : null,
        }];
      })),
    },
    numQuestions: state.numQuestions,
  };
}
VIEWS.weakest = view;

export default {
  id: "weakest",
  create({ username, questionMs, levels, roundMs, rounds }) {
    const host = cleanName(username);
    if (!host) throw new Error("username required");
    const code = makeCode("M", roomExists);
    const room = {
      code,
      mode: "weakest",
      phase: "lobby",
      host,
      players: new Map(),
      order: [],
      queue: [],
      qIndex: -1,
      numQuestions: 0,
      current: null,
      answers: new Map(),
      results: null,
      rounds: [],
      final: null,
      kicked: [],
      timers: [],
      meta: { levels: cleanLevels(levels) },
      config: {
        questionMs: clamp(questionMs, TIMES.minQuestion, 60_000, TIMES.question),
        roundMs: clamp(roundMs, TIMES.minRound, 600_000, TIMES.round),
        rounds: clamp(rounds, 2, 12, 6),
      },
      wl: null,
      createdAt: Date.now(),
      lastActivity: Date.now(),
      onEnd: null,
    };
    addPlayer(room, host);
    rooms.set(code, room);
    return room;
  },
  actions: {
    join(room, { username }) {
      const name = cleanName(username);
      if (!name || room.phase !== "lobby" || room.kicked.includes(name)) return false;
      addPlayer(room, name);
      return true;
    },
    leave(room, { username }) {
      const name = cleanName(username);
      if (room.phase === "ended" || room.host === name || !room.players.has(name)) return false;
      removePlayer(room, name);
      return true;
    },
    kick(room, { username, target }) {
      const name = cleanName(target);
      if (room.host !== cleanName(username) || room.phase === "ended" || name === room.host || !room.players.has(name)) return false;
      if (!room.kicked.includes(name)) room.kicked.push(name);
      removePlayer(room, name);
      return true;
    },
    pickTheme(room, { username, theme }) {
      const p = room.players.get(cleanName(username));
      if (!p || room.phase !== "lobby") return false;
      if (theme !== "random" && !themeIds().includes(theme)) return false;
      p.theme = theme;
      return true;
    },
    start(room, { username }) {
      if (room.host !== cleanName(username) || room.phase !== "lobby") return false;
      if (room.order.length < MIN_PLAYERS) throw new Error(`Il faut au moins ${MIN_PLAYERS} joueurs pour le Maillon faible`);
      for (const p of room.players.values()) p.theme ??= "random";
      room.order = shuffle(room.order);
      room.wl = {
        round: 0,
        rounds: room.config.rounds,
        roundMs: room.config.roundMs,
        pot: 0,
        out: {},
        exits: 0,
        comebacks: {},
        votes: {},
        candidates: [],
        totals: {},
        used: [],
        seq: 0,
      };
      startRound(room);
      arm(room);
      return true;
    },
    answer(room, { username, answer, question }) {
      const name = cleanName(username);
      if (!running(room) || !room.players.has(name)) return false;
      const { wl } = room;
      const attempt = wl.comebacks[name]?.question ? wl.comebacks[name] : null;
      const asked = attempt ? attempt.question : room.phase === "question" && wl.current.player === name ? wl.current : null;
      if (!asked || (question !== undefined && question !== asked.id)) return false;
      if (!Number.isInteger(answer) || answer < 0 || answer >= asked.options.length) return false;
      if (attempt) answerComeback(room, name, answer);
      else resolveTurn(room, answer);
      arm(room);
      return true;
    },
    // Only before the question shows up: seeing it first would make banking free.
    bank(room, { username }) {
      const name = cleanName(username);
      const { wl } = room;
      if (room.phase !== "reveal" || wl.final || wl.next !== name || wl.chain === 0) return false;
      bankChain(room, name);
      return true;
    },
    vote(room, { username, target }) {
      const name = cleanName(username);
      const { wl } = room;
      if (room.phase !== "vote" || !wl.candidates.includes(name) || !room.players.has(name)) return false;
      const chosen = target === null || target === BLANK_VOTE ? BLANK_VOTE : cleanName(target);
      if (chosen !== BLANK_VOTE && (chosen === name || !wl.candidates.includes(chosen) || !room.players.has(chosen))) return false;
      wl.votes[name] = chosen;
      closeVoteIfComplete(room);
      arm(room);
      return true;
    },
    comeback(room, { username }) {
      if (!running(room) || !startComeback(room, cleanName(username))) return false;
      arm(room);
      return true;
    },
    // Skips the question without breaking the chain, or shortens the other screens.
    next(room, { username }) {
      if (room.host !== cleanName(username) || !running(room)) return false;
      if (room.phase === "question") resolveTurn(room, undefined, { skipped: true });
      else step(room);
      if (room.phase !== "ended") arm(room);
      return true;
    },
    end(room, { username }) {
      if (room.host !== cleanName(username) || room.phase === "lobby" || room.phase === "ended") return false;
      const contenders = room.wl.final?.players ?? activeNames(room);
      finish(room, [...contenders].sort(byStrength(room.wl.totals))[0] ?? null);
      return true;
    },
    pause(room, { username }) {
      if (room.host !== cleanName(username) || !running(room)) return false;
      clearTimers(room);
      freeze(room);
      return true;
    },
    resume(room, { username }) {
      if (room.host !== cleanName(username) || room.phase !== "paused") return false;
      shiftDeadlines(room, Date.now() - room.pausedAt);
      room.phase = room.prePause;
      room.pausedAt = null;
      arm(room);
      return true;
    },
  },
  state: publicState,
};

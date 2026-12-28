// « Nuit de Brume »: a deduction board game. The lens of the lighthouse has been
// stolen; three secret cards say by whom, with what, and where it is hidden.
// Players are detectives, never suspects, and only their own moves move them.
// They walk around the island, question each other and show cards in secret.
// Nothing secret goes through publicState(): see secretOf().
import { randomInt } from "node:crypto";
import { makeCode, shuffle, clamp, cleanName } from "../../shared.js";
import { rooms, roomExists } from "../rooms.js";
import { FAST, VIEWS, addPlayer, after, broadcastRoom, clearTimers, finishRoom, publicState } from "../engine.js";
import { CARDS, DETECTIVES, PLACES, SUSPECTS, TOOLS, cardOf, isPlace, placeOf, wayTo } from "../brume/board.js";
import { FILM_MS } from "../brume/film.js";

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = DETECTIVES.length;
const LOG_SIZE = 40;
const TURN_PHASES = ["roll", "move", "ask", "wrap"];
const RUNNING = ["intro", ...TURN_PHASES, "show"];

const pick = (list) => list[randomInt(list.length)];
const nameOf = (id) => cardOf(id)?.name ?? id;
const isOut = (room, name) => Boolean(room.br.players[name]?.out);
const contenders = (room) => room.order.filter((name) => !isOut(room, name));
const roleOwner = (room, role) => room.order.find((name) => room.br.players[name].role === role) ?? null;
const isTurn = (room, name, phases) => room.br.turn === name && phases.includes(room.phase);

function log(room, icon, text) {
  const br = room.br;
  br.logId += 1;
  br.log = [...br.log, { id: br.logId, icon, text }].slice(-LOG_SIZE);
}

function freeRole(room) {
  return DETECTIVES.find((detective) => !roleOwner(room, detective.id))?.id;
}

function seat(room, name) {
  const role = freeRole(room);
  addPlayer(room, name);
  room.br.players[name] = { role, hand: [], seen: [], out: false, asked: 0, shown: 0 };
}

export function arm(room) {
  // Games saved when players were suspects cannot go on.
  if (Object.values(room.br.players).some(({ role }) => !DETECTIVES.some((detective) => detective.id === role))) throw new Error("outdated game");
  clearTimers(room);
  if (RUNNING.includes(room.phase)) after(room, Math.max(0, room.br.deadline - Date.now()), () => expire(room));
}

function setPhase(room, phase, ms = room.config.questionMs) {
  room.phase = phase;
  room.br.total = ms;
  room.br.deadline = Date.now() + ms;
  arm(room);
}

function startTurn(room, name) {
  const br = room.br;
  br.turn = name;
  br.dice = null;
  br.ask = null;
  br.round += 1;
  setPhase(room, "roll");
}

function nextTurn(room) {
  const { order } = room;
  const at = order.indexOf(room.br.turn);
  for (let i = 1; i <= order.length; i++) {
    const name = order[(at + i) % order.length];
    if (!isOut(room, name)) return startTurn(room, name);
  }
}

function finish(room, winner, reason) {
  const br = room.br;
  const ranking = room.order
    .map((name) => {
      const { role, asked, shown, out } = br.players[name];
      return { name, role, asked, shown, out, score: 0, rank: name === winner ? 1 : 2 };
    })
    .sort((a, b) => a.rank - b.rank);
  finishRoom(room, {
    winner,
    winners: winner ? [winner] : [],
    draw: false,
    ranking,
    reason,
    solution: br.solution,
    turns: br.round,
  });
}

// True when the game stopped because nobody is left to compete.
function settle(room) {
  const left = contenders(room);
  if (left.length > 1) return false;
  finish(room, left[0] ?? null, "last");
  return true;
}

function walk(room, role, path, how) {
  room.br.pos[role] = path.at(-1);
  room.br.trip = { id: (room.br.trip?.id ?? 0) + 1, role, path, how };
}

// After a question, the first player who holds one of its cards must show one.
function passQuestion(room) {
  const { ask } = room.br;
  while (ask.waiting.length) {
    const name = ask.waiting[0];
    const choices = room.br.players[name].hand.filter((id) => ask.cards.includes(id));
    if (choices.length) {
      ask.holder = name;
      return setPhase(room, "show");
    }
    ask.waiting.shift();
    ask.empty.push(name);
    log(room, "🤷", `${name} n’a rien à montrer`);
  }
  ask.holder = null;
  ask.status = "nobody";
  log(room, "😶", "Personne ne peut contredire cette hypothèse…");
  setPhase(room, "wrap");
}

function learn(room, name, card, from, how) {
  const me = room.br.players[name];
  if (!me.seen.some((seen) => seen.card === card)) me.seen.push({ card, from, how });
}

function show(room, name, card) {
  const { ask, turn, players } = room.br;
  learn(room, turn, card, name, "shown");
  players[name].shown += 1;
  ask.status = "shown";
  ask.shownBy = name;
  ask.card = card;
  ask.holder = null;
  log(room, "🤫", `${name} montre une carte à ${turn}, en secret`);
  setPhase(room, "wrap");
}

// A double lights up the island: the player glimpses a card they did not know.
function lightning(room, name) {
  const known = new Set([...room.br.players[name].seen.map((seen) => seen.card), ...room.br.open]);
  const options = room.order
    .filter((other) => other !== name)
    .flatMap((other) => room.br.players[other].hand.filter((card) => !known.has(card)).map((card) => ({ card, from: other })));
  if (!options.length) return;
  const { card, from } = pick(options);
  learn(room, name, card, from, "flash");
  room.br.flash = { id: (room.br.flash?.id ?? 0) + 1, player: name };
  log(room, "⚡", `Double ! Un éclair révèle un indice à ${name}`);
}

// Time is up, or the host moves the game along: play the quietest move.
function skipPhase(room) {
  if (room.phase === "intro") startTurn(room, room.order[0]);
  else if (room.phase === "show") {
    const { holder, cards } = room.br.ask;
    show(room, holder, pick(room.br.players[holder].hand.filter((id) => cards.includes(id))));
  } else {
    log(room, "⏳", `${room.br.turn} laisse passer son tour`);
    nextTurn(room);
  }
}

function expire(room) {
  if (!RUNNING.includes(room.phase)) return;
  if (room.phase !== "intro") room.br.idle += 1;
  skipPhase(room);
  // Everybody left the table: stop there, the sweeper closes forgotten rooms.
  if (room.br.idle >= room.order.length * 2) pause(room);
  broadcastRoom(room);
}

function pause(room) {
  if (!RUNNING.includes(room.phase)) return false;
  clearTimers(room);
  room.prePause = room.phase;
  room.pausedAt = Date.now();
  room.phase = "paused";
  return true;
}

function removePlayer(room, name) {
  const br = room.br;
  if (room.phase === "lobby") {
    room.players.delete(name);
    room.order = room.order.filter((player) => player !== name);
    delete br.players[name];
    return;
  }
  const paused = room.phase === "paused";
  if (paused) resume(room);
  const { hand } = br.players[name];
  const wasTurn = br.turn === name;
  const wasHolder = room.phase === "show" && br.ask.holder === name;
  br.open.push(...hand);
  log(room, "🚪", `${name} quitte l’île${hand.length ? " et laisse ses cartes face visible" : ""}`);
  const at = room.order.indexOf(name);
  const following = room.order[(at - 1 + room.order.length) % room.order.length];
  room.players.delete(name);
  room.order = room.order.filter((player) => player !== name);
  delete br.players[name];
  if (br.ask) br.ask.waiting = br.ask.waiting.filter((player) => player !== name);
  if (settle(room)) return;
  if (wasTurn) {
    br.turn = following;
    nextTurn(room);
  } else if (wasHolder) passQuestion(room);
  if (paused) pause(room);
}

function resume(room) {
  if (room.phase !== "paused") return false;
  room.br.deadline += Date.now() - room.pausedAt;
  room.br.idle = 0;
  room.phase = room.prePause;
  room.pausedAt = null;
  room.prePause = null;
  arm(room);
  return true;
}

// The actions of a player whose turn it is share the same checks.
const onTurn = (phases, fn) => (room, { username, ...payload }) => {
  const name = cleanName(username);
  if (!isTurn(room, name, phases)) return false;
  if (fn(room, name, payload) === false) return false;
  room.br.idle = 0;
  return true;
};

function validTrio(suspect, tool, place) {
  return SUSPECTS.some((s) => s.id === suspect) && TOOLS.some((t) => t.id === tool) && isPlace(place);
}

const actions = {
  join(room, { username }) {
    const name = cleanName(username);
    if (!name || room.phase !== "lobby" || room.kicked.includes(name)) return false;
    if (room.players.has(name)) return true;
    if (room.order.length >= MAX_PLAYERS) return false;
    seat(room, name);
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
  role(room, { username, role }) {
    const me = room.br.players[cleanName(username)];
    if (!me || room.phase !== "lobby" || !DETECTIVES.some((d) => d.id === role) || roleOwner(room, role)) return false;
    me.role = role;
    return true;
  },
  start(room, { username }) {
    if (room.host !== cleanName(username) || room.phase !== "lobby") return false;
    if (room.order.length < MIN_PLAYERS) throw new Error(`Il faut au moins ${MIN_PLAYERS} joueurs`);
    const br = room.br;
    br.solution = { suspect: pick(SUSPECTS).id, tool: pick(TOOLS).id, place: pick(PLACES).id };
    const secret = Object.values(br.solution);
    room.order = shuffle(room.order);
    shuffle(CARDS.map((card) => card.id).filter((id) => !secret.includes(id)))
      .forEach((card, i) => br.players[room.order[i % room.order.length]].hand.push(card));
    br.pos = Object.fromEntries(room.order.map((name) => [br.players[name].role, "phare"]));
    log(room, "🌫️", "La lentille du phare a disparu. L’enquête commence !");
    // The TV explains the rules first; the host may skip that.
    setPhase(room, "intro", FILM_MS);
    return true;
  },
  roll: onTurn(["roll"], (room, name) => {
    const values = [1 + randomInt(6), 1 + randomInt(6)];
    room.br.dice = { id: (room.br.diceId = (room.br.diceId ?? 0) + 1), values };
    log(room, "🎲", `${name} lance les dés : ${values[0] + values[1]}`);
    if (values[0] === values[1]) lightning(room, name);
    setPhase(room, "move");
  }),
  move: onTurn(["move"], (room, name, { place }) => {
    const me = room.br.players[name];
    const from = room.br.pos[me.role];
    if (!isPlace(place) || place === from) return false;
    const [a, b] = room.br.dice.values;
    const path = wayTo(from, place).slice(0, a + b);
    walk(room, me.role, path, "walk");
    if (path.at(-1) === place) {
      log(room, "🚶", `${name} arrive : ${placeOf(place).name}`);
      setPhase(room, "ask");
    } else {
      log(room, "🚶", `${name} est en chemin : ${placeOf(place).name}`);
      setPhase(room, "wrap");
    }
  }),
  // The ferry replaces the dice.
  ferry: onTurn(["roll"], (room, name, { place }) => {
    const me = room.br.players[name];
    const from = room.br.pos[me.role];
    if (place === from || !placeOf(from)?.dock || !placeOf(place)?.dock) return false;
    walk(room, me.role, [place], "ferry");
    log(room, "⛴️", `${name} prend le bac : ${placeOf(place).name}`);
    setPhase(room, "ask");
  }),
  // Only on arrival: asking again means going somewhere else first.
  ask: onTurn(["ask"], (room, name, { suspect, tool }) => {
    const br = room.br;
    const me = br.players[name];
    const place = br.pos[me.role];
    if (!validTrio(suspect, tool, place)) return false;
    me.asked += 1;
    const at = room.order.indexOf(name);
    const waiting = [...room.order.slice(at + 1), ...room.order.slice(0, at)];
    br.ask = { id: (br.askId = (br.askId ?? 0) + 1), by: name, cards: [suspect, tool, place], waiting, empty: [], holder: null, status: "asking", shownBy: null, card: null };
    log(room, "💬", `${name} : « ${nameOf(suspect)}, avec : ${nameOf(tool)}, caché ici : ${nameOf(place)} ? »`);
    passQuestion(room);
  }),
  show(room, { username, card }) {
    const name = cleanName(username);
    if (room.phase !== "show" || room.br.ask.holder !== name) return false;
    if (!room.br.ask.cards.includes(card) || !room.br.players[name].hand.includes(card)) return false;
    room.br.idle = 0;
    show(room, name, card);
    return true;
  },
  done: onTurn(["ask", "wrap"], (room) => nextTurn(room)),
  // One accusation per game: right wins, wrong ends the investigation.
  accuse: onTurn(["roll", "ask", "wrap"], (room, name, { suspect, tool, place }) => {
    const br = room.br;
    if (!validTrio(suspect, tool, place)) return false;
    const right = br.solution.suspect === suspect && br.solution.tool === tool && br.solution.place === place;
    br.accusation = { id: (br.accusation?.id ?? 0) + 1, by: name, cards: [suspect, tool, place], right };
    log(room, "📢", `${name} accuse ${nameOf(suspect)}, avec : ${nameOf(tool)}, caché ici : ${nameOf(place)}`);
    if (right) return void finish(room, name, "solved");
    br.players[name].out = true;
    log(room, "❌", `C’est faux ! ${name} n’enquête plus, mais montre toujours ses cartes`);
    if (!settle(room)) nextTurn(room);
  }),
  next(room, { username }) {
    if (room.host !== cleanName(username) || !RUNNING.includes(room.phase)) return false;
    room.br.idle = 0;
    skipPhase(room);
    return true;
  },
  end(room, { username }) {
    if (room.host !== cleanName(username) || room.phase === "lobby" || room.phase === "ended") return false;
    finish(room, null, "stopped");
    return true;
  },
  pause(room, { username }) {
    return room.host === cleanName(username) && pause(room);
  },
  resume(room, { username }) {
    return room.host === cleanName(username) && resume(room);
  },
};

export default {
  id: "brume",
  create({ username, questionMs }) {
    const host = cleanName(username);
    if (!host) throw new Error("username required");
    const code = makeCode("P", roomExists);
    const room = {
      code,
      mode: "brume",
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
      final: null,
      kicked: [],
      timers: [],
      meta: {},
      config: { questionMs: clamp(questionMs, FAST ? 500 : 30_000, 300_000, 90_000), revealMs: 0 },
      br: { players: {}, pos: {}, open: [], log: [], logId: 0, round: 0, idle: 0, turn: null, dice: null, ask: null, solution: null },
      onEnd: null,
      createdAt: Date.now(),
      lastActivity: Date.now(),
    };
    seat(room, host);
    rooms.set(code, room);
    return room;
  },
  actions,
  state: publicState,
};

// What everybody may see: who holds how many cards, never which ones.
VIEWS.brume = (room) => {
  const { br } = room;
  const paused = room.phase === "paused";
  const { ask } = br;
  return {
    paused,
    brume: {
      phase: paused ? room.prePause : room.phase,
      rev: `${room._revision ?? 0}-${br.logId}`,
      turn: br.turn,
      deadline: br.deadline ?? null,
      total: br.total ?? room.config.questionMs,
      remaining: paused ? Math.max(0, br.deadline - room.pausedAt) : null,
      round: br.round,
      pos: br.pos,
      dice: br.dice,
      trip: br.trip ?? null,
      flash: br.flash ?? null,
      accusation: br.accusation ?? null,
      open: br.open,
      log: br.log,
      ask: ask && { id: ask.id, by: ask.by, cards: ask.cards, empty: ask.empty, holder: ask.holder, status: ask.status, shownBy: ask.shownBy },
      players: room.order.map((name) => {
        const { role, hand, out } = br.players[name];
        return { name, role, out, cards: hand.length };
      }),
    },
  };
};

// What one player may see on their own phone, and nobody else.
export function secretOf(room, username) {
  const me = room?.mode === "brume" ? room.br.players[cleanName(username)] : null;
  if (!me) return null;
  const { ask, turn } = room.br;
  return {
    hand: me.hand,
    seen: me.seen,
    // The card just shown to this player, and the ones they may have to show.
    shown: ask?.status === "shown" && turn === cleanName(username) ? { card: ask.card, from: ask.shownBy } : null,
    choices: ask?.holder === cleanName(username) ? me.hand.filter((id) => ask.cards.includes(id)) : [],
  };
}

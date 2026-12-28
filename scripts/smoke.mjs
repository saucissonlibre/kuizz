import { spawn } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 4123;
const base = `http://127.0.0.1:${PORT}`;
const DATA_DIR = "data/test";
const { version: appVersion } = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
rmSync(path.join(root, DATA_DIR), { recursive: true, force: true });

let failures = 0;
function check(label, cond) {
  if (cond) console.log(`ok   - ${label}`);
  else {
    failures += 1;
    console.log(`FAIL - ${label}`);
  }
}

const sessions = new Map();

async function api(p, data, as = null, method = null) {
  const headers = { "Content-Type": "application/json" };
  const cookie = as ? sessions.get(as) : "";
  if (cookie) headers.Cookie = cookie;
  const r = await fetch(base + p, {
    method: method ?? (data ? "POST" : "GET"),
    headers,
    body: data ? JSON.stringify(data) : undefined,
  });
  if (as) {
    for (const raw of r.headers.getSetCookie?.() ?? []) {
      const [pair] = raw.split(";");
      const [name, ...rest] = pair.split("=");
      if (name.trim() === "kuizz_session") sessions.set(as, pair.trim());
    }
  }
  return r.json();
}

async function state(code) {
  return (await api(`/api/state?code=${code}`)).state;
}

async function answerCurrent(code, player, index, catalogue) {
  const current = await state(code);
  if (current?.question?.freeText) {
    const original = catalogue.questions.find((q) => q.theme === current.question.theme && q.visual === current.question.visual);
    return api("/api/answer", { code, answer: original?.acceptedAnswers?.[0] }, player);
  }
  return api("/api/answer", { code, answer: index }, player);
}

async function waitPhase(code, phase, timeout = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const s = await state(code);
    if (s && s.phase === phase) return s;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`timeout waiting for phase ${phase} in ${code}`);
}

let child = null;

function startServer() {
  child = spawn(path.join(root, "node_modules/.bin/next"), ["start", "-H", "127.0.0.1", "-p", String(PORT)], {
    cwd: root,
    env: { ...process.env, KUIZZ_FAST: "1", PORT: String(PORT), KUIZZ_DATA_DIR: DATA_DIR, KUIZZ_ADMIN_USERNAMES: "alice" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stderr.on("data", (d) => process.stderr.write(d));
  return child;
}

function stopServer() {
  return new Promise((resolve) => {
    if (!child) return resolve();
    child.once("exit", () => resolve());
    child.kill("SIGTERM");
  });
}

async function waitUp() {
  const t0 = Date.now();
  while (Date.now() - t0 < 60000) {
    try {
      const r = await fetch(base + "/api/leaderboard");
      if (r.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("server did not start");
}

try {
  startServer();
  await waitUp();
  console.log("server up");

  check("me needs a session", Boolean((await api("/api/me")).error));
  check("signup needs a username", Boolean((await api("/api/auth/signup", { password: "alice-pass" })).error));
  check("signup rejects a short password", Boolean((await api("/api/auth/signup", { username: "alice", password: "abc" })).error));

  const alice = await api("/api/auth/signup", { username: "alice", password: "alice-pass" }, "alice");
  check("alice creates an account", alice.player?.name === "alice" && alice.player.elo === 1200);
  check("player payload hides credentials", alice.player && !("hash" in alice.player) && !("salt" in alice.player));
  check("duplicate username rejected", Boolean((await api("/api/auth/signup", { username: "alice", password: "another" }, "try1")).error));
  check("case-variant username rejected", Boolean((await api("/api/auth/signup", { username: "ALICE", password: "another" }, "try1")).error));
  check("login with wrong password rejected", Boolean((await api("/api/auth/login", { username: "alice", password: "nope" }, "try2")).error));
  check("login with the right password works", (await api("/api/auth/login", { username: "alice", password: "alice-pass" }, "alice2")).player?.name === "alice");
  check("login resolves a case-variant username", (await api("/api/auth/login", { username: "ALICE", password: "alice-pass" }, "alice3")).player?.name === "alice");
  check("me returns the signed-in player", (await api("/api/me", null, "alice")).player?.name === "alice");
  check("me identifies an admin", (await api("/api/me", null, "alice")).admin === true);
  check("gameplay needs a session", Boolean((await api("/api/party/create", { numQuestions: 3 })).error));

  for (const n of ["bob", "carol", "erin"]) {
    const d = await api("/api/auth/signup", { username: n, password: `${n}-pass` }, n);
    check(`${n} creates an account`, d.player?.name === n);
  }
  check("a password only opens its own account", Boolean((await api("/api/auth/login", { username: "bob", password: "alice-pass" }, "try3")).error));
  check("me does not mark a regular player as admin", (await api("/api/me", null, "bob")).admin === false);

  const homePage = await fetch(base + "/");
  const homeHtml = await homePage.text();
  check("home page shows the package version", homePage.status === 200 && homeHtml.includes(`Version ${appVersion}`));

  const galleryPage = await fetch(base + "/gallery");
  check("gallery page served", galleryPage.status === 200);
  const publicCatalogueResponse = await fetch(base + "/api/questions");
  const catalogue = await publicCatalogueResponse.json();
  check("question catalogue is public", publicCatalogueResponse.status === 200 && Array.isArray(catalogue.questions));
  const playerCatalogue = await api("/api/questions", null, "bob");
  check("question catalogue is available to regular players", Array.isArray(playerCatalogue.questions));
  check("catalogue exposes every registered type", catalogue.types?.length >= 5 && catalogue.questions.every((q) => catalogue.types.some((t) => t.id === q.type)));
  check("every question type has at least one question", catalogue.types.every((t) => t.count > 0));
  check("catalogue carries answers for the gallery", catalogue.questions.every((q) => Number.isInteger(q.answer) && q.options.length >= 2));
  check("catalogue carries themes and visuals", Array.isArray(catalogue.themes) && catalogue.questions.some((q) => q.type === "map" && q.visual));
  check("catalogue carries blindtest clips", catalogue.questions.some((q) => q.type === "audio" && q.visual && q.source));
  const imageQuestions = catalogue.questions.filter((q) => q.type === "image");
  check("catalogue carries credited image questions", imageQuestions.length > 0 && imageQuestions.every((q) => q.visual && q.source));
  const imageResponses = await Promise.all(imageQuestions.map((q) => fetch(base + q.visual)));
  check("every image question asset is served", imageResponses.every((r) => r.ok && r.headers.get("content-type")?.startsWith("image/")));
  for (const [type, mime] of [["sound", "audio/mpeg"], ["video", "video/mp4"]]) {
    const media = catalogue.questions.filter((q) => q.type === type);
    const responses = await Promise.all(media.map((q) => fetch(base + q.visual, { method: "HEAD" })));
    check(`every ${type} question asset is served`, media.length > 0 && media.every((q) => q.source) && responses.every((r) => r.ok && r.headers.get("content-type") === mime));
  }
  check("unknown clip rejected", (await fetch(base + "/api/clip/999999999999")).status === 404);
  check("non-numeric clip id rejected", (await fetch(base + "/api/clip/nope")).status === 404);

  check("anonymous logs are refused", (await fetch(base + "/api/client-log")).status === 401);
  check("regular players cannot read logs", Boolean((await api("/api/client-log", null, "bob")).error));
  check("players can submit a bounded log entry", (await api("/api/client-log", { kind: "test", message: "sensor", href: `${base}/play?code=SECRET` }, "alice")).ok);
  const adminLogs = await api("/api/client-log", null, "alice");
  const logEntry = adminLogs.logs?.find((entry) => entry.message === "sensor");
  check("admins can read logs", Boolean(logEntry));
  check("log URLs exclude query strings and room codes", logEntry?.href === `${base}/play` && !JSON.stringify(logEntry).includes("SECRET"));
  check("regular players cannot delete logs", Boolean((await api("/api/client-log", {}, "bob", "DELETE")).error));
  check("admins can delete logs", (await api("/api/client-log", {}, "alice", "DELETE")).ok);

  const themes = await api("/api/themes");
  check("themes endpoint", Array.isArray(themes.themes) && themes.themes.length >= 8);

  const manifestRes = await fetch(base + "/manifest.webmanifest");
  const manifestJson = await manifestRes.json();
  check("pwa manifest served", manifestRes.status === 200 && manifestJson.display === "standalone" && Array.isArray(manifestJson.icons) && manifestJson.icons.length >= 2);
  const swRes = await fetch(base + "/sw.js");
  check("service worker served with a push handler", swRes.status === 200 && (await swRes.text()).includes('addEventListener("push"'));
  const iconRes = await fetch(base + "/icons/icon-512.png");
  check("pwa icon served", iconRes.status === 200 && iconRes.headers.get("content-type") === "image/png");
  const vapid = await api("/api/push/vapid");
  check("vapid public key exposed", typeof vapid.publicKey === "string" && vapid.publicKey.length > 80);
  check("push subscribe needs a session", Boolean((await api("/api/push/subscribe", { endpoint: "https://push.example.com/x", keys: { p256dh: "k", auth: "a" } })).error));
  check("push subscribe rejects a non-https endpoint", Boolean((await api("/api/push/subscribe", { endpoint: "http://insecure.example.com/x", keys: { p256dh: "k", auth: "a" } }, "alice")).error));
  check("push subscribe stores the subscription", (await api("/api/push/subscribe", { endpoint: "https://push.example.com/sub/alice1", keys: { p256dh: "k", auth: "a" } }, "alice")).ok === true);
  check("push subscribe is idempotent per endpoint", (await api("/api/push/subscribe", { endpoint: "https://push.example.com/sub/alice1", keys: { p256dh: "k2", auth: "a2" } }, "alice")).ok === true);
  check("push unsubscribe removes the subscription", (await api("/api/push/unsubscribe", { endpoint: "https://push.example.com/sub/alice1" }, "alice")).ok === true);

  const created = await api("/api/party/create", { numQuestions: 6, questionMs: 6000, levels: ["hard", "easy"], killer: true }, "alice");
  check("party created", Boolean(created.code));
  const code = created.code;

  const roomsList = await api("/api/rooms", null, "alice");
  check("rooms list", Array.isArray(roomsList.rooms) && roomsList.rooms.some((r) => r.code === code && r.questionMs === 6000 && r.levels?.join() === "easy,hard" && r.killer === true));
  check("anonymous room list is refused", (await fetch(base + "/api/rooms")).status === 401);

  check("bob joins", Boolean((await api("/api/party/join", { code }, "bob")).code));
  check("carol joins", Boolean((await api("/api/party/join", { code }, "carol")).code));
  check("pick geography", (await api("/api/party/pick-theme", { code, theme: "geography" }, "alice")).ok);
  check("pick random", (await api("/api/party/pick-theme", { code, theme: "random" }, "bob")).ok);
  check("bad theme rejected", !(await api("/api/party/pick-theme", { code, theme: "nope" }, "carol")).ok);

  check("non-host cannot start", !(await api("/api/party/start", { code }, "bob")).ok);
  check("host starts", (await api("/api/party/start", { code }, "alice")).ok);
  check("late party join is rejected", Boolean((await api("/api/party/join", { code }, "erin")).error));

  let s = await waitPhase(code, "question");
  check("question phase with sanitized payload", s.question && s.question.answer === undefined && s.question.source === undefined && s.question.options.length >= 2);
  check("party level is exposed", s.levels?.join() === "easy,hard");
  check("party killer mode is exposed", s.killer === true);
  check("out-of-range answer is rejected", Boolean((await api("/api/answer", { code, answer: 99 }, "alice")).error));

  check("non-host cannot pause", !(await api("/api/party/pause", { code }, "bob")).ok);
  check("host pauses", (await api("/api/party/pause", { code }, "alice")).ok);
  s = await state(code);
  check("paused state", s.phase === "paused" && s.paused === true && s.question && s.question.answer === undefined);
  check("paused timer preserves remaining time", Number.isFinite(s.question?.remaining) && s.question.remaining >= 0 && s.question.remaining <= s.question.total);
  check("host resumes", (await api("/api/party/resume", { code }, "alice")).ok);
  s = await waitPhase(code, "question");
  check("resumed question", s.phase === "question");

  for (let i = 0; i < 6; i++) {
    s = await waitPhase(code, "question");
    await answerCurrent(code, "alice", 0, catalogue);
    await answerCurrent(code, "bob", 1, catalogue);
    if (i === 0) check("je ne sais pas is accepted in killer mode", (await api("/api/answer", { code, answer: -1 }, "carol")).ok);
    else await answerCurrent(code, "carol", 2, catalogue);
    s = await waitPhase(code, "reveal");
    check(`q${i + 1} reveal has answer + results`, Number.isInteger(s.question?.answer) && !!s.results);
    const original = catalogue.questions.find((q) => q.theme === s.question.theme && q.prompt === s.question.prompt && (q.visual ?? null) === (s.question.visual ?? null));
    check(`q${i + 1} shuffling preserves the correct option`, original && s.question.options[s.question.answer] === original.options[original.answer]);
    check(`q${i + 1} results include the submitted answer`, Object.values(s.results).every((r) => r.answer === null || Number.isInteger(r.answer) || typeof r.answer === "string"));
    check(`q${i + 1} killer penalties`, Object.values(s.results).every((r) => r.correct || r.gained === (r.passed || !r.answered ? 0 : -50)));
    if (i < 5) await api("/api/party/next", { code }, "alice");
  }

  s = await waitPhase(code, "ended");
  check("party ended with ranking and winners", Array.isArray(s.final?.ranking) && s.final.ranking.length === 3 && Array.isArray(s.final.winners) && s.final.winners.length >= 1);
  check("party ends with trophies and figures for everyone", s.final.stats?.length === 3 && s.players.every((p) => s.final.awards.some((a) => a.player === p.name && a.text)));
  check("party final ranking is sorted", s.final.ranking.every((player, index, ranking) => index === 0 || ranking[index - 1].score >= player.score));

  const audioParty = await api("/api/party/create", { numQuestions: 3, questionMs: 6000, level: "easy" }, "alice");
  await api("/api/party/join", { code: audioParty.code }, "bob");
  await api("/api/party/pick-theme", { code: audioParty.code, theme: "blind_test" }, "alice");
  await api("/api/party/pick-theme", { code: audioParty.code, theme: "blind_test" }, "bob");
  check("host starts a blindtest party", (await api("/api/party/start", { code: audioParty.code }, "alice")).ok);
  s = await waitPhase(audioParty.code, "question");
  const audioOriginal = catalogue.questions.find((q) => q.theme === s.question.theme && q.visual === s.question.visual);
  check("blindtest uses free text without exposing accepted answers", s.question.freeText === true && s.question.acceptedAnswers === undefined && audioOriginal?.acceptedAnswers?.length >= 2);
  const textAnswers = audioOriginal.acceptedAnswers.filter((answer) => answer.length <= 120);
  check("blindtest rejects numeric multiple-choice answers", Boolean((await api("/api/answer", { code: audioParty.code, answer: 0 }, "alice")).error));
  check("blindtest accepts a typed title", (await api("/api/answer", { code: audioParty.code, answer: textAnswers[0] }, "alice")).ok);
  check("blindtest accepts a typed artist", (await api("/api/answer", { code: audioParty.code, answer: textAnswers[1] }, "bob")).ok);
  s = await waitPhase(audioParty.code, "reveal");
  check("blindtest scores both accepted answers", s.results.alice?.correct === true && s.results.bob?.correct === true && Boolean(s.question.answerText));

  const teamParty = await api("/api/party/create", { numQuestions: 3, questionMs: 6000, teams: 2 }, "alice");
  await api("/api/party/join", { code: teamParty.code }, "bob");
  s = await state(teamParty.code);
  check("team party spreads the players", s.teams?.length === 2 && s.teams.every((t) => t.players.length === 1));
  check("players can change team", (await api("/api/party/pick-team", { code: teamParty.code, team: "blue" }, "alice")).ok);
  check("a one-team game cannot start", Boolean((await api("/api/party/start", { code: teamParty.code }, "alice")).error));
  check("only the host mixes the teams", Boolean((await api("/api/party/mix-teams", { code: teamParty.code }, "bob")).error));
  check("the host mixes the teams", (await api("/api/party/mix-teams", { code: teamParty.code }, "alice")).ok);
  check("team party starts", (await api("/api/party/start", { code: teamParty.code }, "alice")).ok);
  await api("/api/party/end", { code: teamParty.code }, "alice");
  s = await state(teamParty.code);
  check("team party ends with a team ranking", s.final?.teams?.length === 2 && s.final.draw === true);

  const chain = await api("/api/party/create", { mode: "weakest", questionMs: 3000, roundMs: 2000, rounds: 2, level: "easy" }, "alice");
  await api("/api/party/join", { code: chain.code }, "bob");
  check("maillon faible needs three players", Boolean((await api("/api/party/start", { code: chain.code }, "alice")).error));
  await api("/api/party/join", { code: chain.code }, "carol");
  check("maillon faible starts", (await api("/api/party/start", { code: chain.code }, "alice")).ok);
  const rightAnswer = (q) => {
    const original = catalogue.questions.find((o) => o.prompt === q.prompt && (o.visual ?? null) === (q.visual ?? null) && o.options.every((option) => q.options.includes(option)));
    return q.options.indexOf(original.options[original.answer]);
  };
  s = await waitPhase(chain.code, "question");
  let asked = s.weakest.question;
  const others = ["alice", "bob", "carol"].filter((name) => name !== asked.player);
  check("maillon faible hides the answer", asked.answer === undefined && asked.options.length >= 2);
  check("only the player whose turn it is answers", Boolean((await api("/api/answer", { code: chain.code, answer: 0, question: asked.id }, others[0])).error));
  check("the turn player answers", (await api("/api/answer", { code: chain.code, answer: rightAnswer(asked), question: asked.id }, asked.player)).ok);
  s = await state(chain.code);
  check("the next player banks the chain", s.weakest.chain === 1 && (await api("/api/party/bank", { code: chain.code }, s.weakest.next)).ok && (await state(chain.code)).weakest.pot === 20);
  await waitPhase(chain.code, "vote");
  for (const voter of ["alice", "bob"]) await api("/api/party/vote", { code: chain.code, target: "carol" }, voter);
  await api("/api/party/vote", { code: chain.code, target: "bob" }, "carol");
  s = await state(chain.code);
  check("the group votes somebody out", s.phase === "verdict" && s.weakest.verdict.out === "carol" && s.weakest.out.includes("carol"));
  check("an eliminated player can try to return", (await api("/api/party/comeback", { code: chain.code }, "carol")).ok);
  for (let i = 0; i < 60 && (await state(chain.code)).weakest?.out.includes("carol"); i++) {
    asked = (await state(chain.code)).weakest.comebacks.carol?.question;
    if (asked) await api("/api/answer", { code: chain.code, answer: rightAnswer(asked), question: asked.id }, "carol");
    else await api("/api/party/comeback", { code: chain.code }, "carol");
    await new Promise((r) => setTimeout(r, 50));
  }
  check("a flawless run brings the player back", (await state(chain.code)).weakest?.active.includes("carol"));
  await api("/api/party/end", { code: chain.code }, "alice");
  s = await state(chain.code);
  check("maillon faible ends with a winner and the pot", s.phase === "ended" && Boolean(s.final.winner) && s.final.pot >= 20 && s.final.awards.length >= 3);

  const island = await api("/api/party/create", { mode: "brume", questionMs: 20000 }, "alice");
  await api("/api/party/join", { code: island.code }, "bob");
  check("nuit de brume starts", (await api("/api/party/start", { code: island.code }, "alice")).ok);
  check("the rules are shown first", (await state(island.code)).phase === "intro" && (await api("/api/party/next", { code: island.code }, "alice")).ok);
  s = await state(island.code);
  const secrets = Object.fromEntries(await Promise.all(["alice", "bob"].map(async (name) => [name, (await api(`/api/party/brume?code=${island.code}`, null, name)).secret])));
  check("each phone gets its own cards", secrets.alice.hand.length + secrets.bob.hand.length === 17 && !secrets.alice.hand.some((id) => secrets.bob.hand.includes(id)));
  check("the cards are not public", !JSON.stringify(s).includes("\"hand\"") && Boolean((await api(`/api/party/brume?code=${island.code}`, null, "carol")).error));
  const waiting = s.brume.turn === "alice" ? "bob" : "alice";
  check("only the player whose turn it is rolls", Boolean((await api("/api/party/brume", { code: island.code, move: "roll" }, waiting)).error));
  check("the dice roll", (await api("/api/party/brume", { code: island.code, move: "roll" }, s.brume.turn)).ok);
  check("the pawn moves", (await api("/api/party/brume", { code: island.code, move: "move", place: "port" }, s.brume.turn)).ok);
  await api("/api/party/end", { code: island.code }, "alice");
  s = await state(island.code);
  const { suspect, tool, place } = s.final.solution;
  check("the solution was dealt to nobody", [suspect, tool, place].every((id) => ![...secrets.alice.hand, ...secrets.bob.hand].includes(id)));

  const kickParty = await api("/api/party/create", { numQuestions: 3 }, "alice");
  await api("/api/party/join", { code: kickParty.code }, "bob");
  await api("/api/party/join", { code: kickParty.code }, "erin");
  check("non-host cannot kick a player", Boolean((await api("/api/party/kick", { code: kickParty.code, username: "erin" }, "bob")).error));
  check("host can kick a player", (await api("/api/party/kick", { code: kickParty.code, username: "erin" }, "alice")).ok);
  s = await state(kickParty.code);
  check("kick removes the player and records the expulsion", !s.players.some((p) => p.name === "erin") && s.kicked.includes("erin"));
  check("kicked player cannot rejoin", Boolean((await api("/api/party/join", { code: kickParty.code }, "erin")).error));
  await api("/api/party/leave", { code: kickParty.code }, "alice");

  await api("/api/push/subscribe", { endpoint: "https://push.invalid/sub/bob", keys: { p256dh: "k", auth: "a" } }, "bob");

  const search = await api("/api/players?q=bo", null, "alice");
  check("player search suggests registered accounts", search.players?.some((p) => p.name === "bob"));
  check("player search never suggests the searcher", !(await api("/api/players?q=ali", null, "alice")).players.some((p) => p.name === "alice"));
  check("player search needs an account", (await fetch(base + "/api/players?q=bo")).status === 401);
  check("player search treats wildcards literally", (await api("/api/players?q=%25", null, "alice")).players.length === 0);

  const chal = await api("/api/duel/challenge", { to: "bob" }, "alice");
  check("challenge succeeds even with an unreachable push endpoint", chal.ok === true);
  const inbox = await api("/api/duel/challenges", null, "bob");
  check("challenge can be restored from the inbox", inbox.challenges?.some((c) => c.from === "alice" && c.config.numQuestions === 10));
  await api("/api/duel/challenge", { to: "bob", numQuestions: 4 }, "carol");
  const resp = await api("/api/duel/respond", { from: "alice", accept: true }, "bob");
  check("duel accepted with code", Boolean(resp.code));
  const dcode = resp.code;
  const active = await api("/api/duel/challenges", null, "alice");
  check("active duel can be resumed from Home", active.active?.some((d) => d.code === dcode));
  check("accepted challenge leaves the inbox", !(await api("/api/duel/challenges", null, "bob")).challenges.some((c) => c.from === "alice"));
  check("a second concurrent duel is refused", Boolean((await api("/api/duel/respond", { from: "carol", accept: true }, "bob")).error));
  check("a refused concurrent challenge returns to the inbox", (await api("/api/duel/challenges", null, "bob")).challenges.some((c) => c.from === "carol"));
  await api("/api/duel/respond", { from: "carol", accept: false }, "bob");

  s = await state(dcode);
  check("duel waits in a lobby for theme picks", s.phase === "lobby" && s.players.length === 2);
  check("duel lobby hides the answer flow", s.question === undefined);
  check("duel theme pick works", (await api("/api/party/pick-theme", { code: dcode, theme: "history" }, "alice")).ok);
  check("duel rejects a bad theme", !(await api("/api/party/pick-theme", { code: dcode, theme: "nope" }, "bob")).ok);
  check("duel cannot be started by a stranger", !(await api("/api/duel/start", { code: dcode }, "carol")).ok);
  check("either duelist can start", (await api("/api/duel/start", { code: dcode }, "bob")).ok);

  s = await waitPhase(dcode, "question");
  check("duel queue alternates owners with picked themes", s.question.owner === "alice" && s.question.theme === "history");

  for (let i = 0; i < 10; i++) {
    await waitPhase(dcode, "question");
    await api("/api/answer", { code: dcode, answer: 0 }, "alice");
    await api("/api/answer", { code: dcode, answer: 0 }, "bob");
    await waitPhase(dcode, "reveal");
  }

  s = await waitPhase(dcode, "ended");
  for (let i = 0; i < 50 && s.final?.eloPending; i++) {
    await new Promise((r) => setTimeout(r, 100));
    s = await state(dcode);
  }
  check("duel ended with named elo entries", !!s.final?.elo?.alice && !!s.final?.elo?.bob && Number.isInteger(s.final.elo.alice.elo));
  check("duel elo persistence completed", s.final?.eloPending === false && !s.final?.eloError);
  check("duel result handles wins and draws explicitly", Array.isArray(s.final?.winners) && typeof s.final?.draw === "boolean");

  check("duel to an unknown player rejected", Boolean((await api("/api/duel/challenge", { to: "ghost" }, "alice")).error));
  check("unknown names never reach the leaderboard", !(await api("/api/leaderboard")).players.some((p) => p.name === "ghost"));
  check("duel to yourself rejected", Boolean((await api("/api/duel/challenge", { to: "alice" }, "alice")).error));
  await api("/api/duel/challenge", { to: "bob", numQuestions: 4 }, "alice");
  check("duel can be declined", (await api("/api/duel/respond", { from: "alice", accept: false }, "bob")).declined === true);
  check("declined challenge leaves the inbox", !(await api("/api/duel/challenges", null, "bob")).challenges.some((c) => c.from === "alice"));
  check("accepting a missing challenge is refused", Boolean((await api("/api/duel/respond", { from: "alice", accept: true }, "bob")).error));

  const lb = await api("/api/leaderboard");
  check("elo leaderboard is sorted", lb.players.every((player, index, players) => index === 0 || players[index - 1].elo > player.elo || (players[index - 1].elo === player.elo && players[index - 1].name.localeCompare(player.name) <= 0)));
  const aliceRow = lb.players.find((p) => p.name === "alice");
  const bobRow = lb.players.find((p) => p.name === "bob");
  check("elo persisted (alice+bob != 2x1200 or draw)", aliceRow && bobRow && (aliceRow.wins + aliceRow.losses + aliceRow.draws + bobRow.wins + bobRow.losses + bobRow.draws > 0));

  await api("/api/auth/signup", { username: "dave", password: "dave-pass" }, "dave");
  check("dave is signed in", (await api("/api/me", null, "dave")).player?.name === "dave");
  await api("/api/auth/logout", {}, "dave");
  check("logout drops the session", Boolean((await api("/api/me", null, "dave")).error));

  check("store is a sqlite file", existsSync(path.join(root, DATA_DIR, "kuizz.db")));
  const before = (await api("/api/leaderboard")).players.find((p) => p.name === "alice");

  const persistParty = await api("/api/party/create", { numQuestions: 3, questionMs: 6000, level: "hard" }, "alice");
  check("party created for the restart test", Boolean(persistParty.code));
  check("bob joins the persisted party", Boolean((await api("/api/party/join", { code: persistParty.code }, "bob")).code));
  check(
    "themes picked before the restart",
    (await api("/api/party/pick-theme", { code: persistParty.code, theme: "geography" }, "alice")).ok &&
      (await api("/api/party/pick-theme", { code: persistParty.code, theme: "science" }, "bob")).ok
  );

  const leaveParty = await api("/api/party/create", { numQuestions: 3 }, "alice");
  await api("/api/party/join", { code: leaveParty.code }, "erin");
  check("a guest can leave a lobby", (await api("/api/party/leave", { code: leaveParty.code }, "erin")).ok);
  check("leaving removes the guest", (await state(leaveParty.code)).players.length === 1);
  check("the host can cancel a lobby", (await api("/api/party/leave", { code: leaveParty.code }, "alice")).ok);
  check("a cancelled lobby is gone", !(await state(leaveParty.code)));

  check("challenge created for restart recovery", (await api("/api/duel/challenge", { to: "bob", numQuestions: 6, level: "easy" }, "carol")).ok);
  await api("/api/duel/challenge", { to: "erin", numQuestions: 4 }, "alice");
  const activeRestart = await api("/api/duel/respond", { from: "alice", accept: true }, "erin");
  check("active duel created for restart recovery", Boolean(activeRestart.code));
  await new Promise((r) => setTimeout(r, 2500));

  await stopServer();
  startServer();
  await waitUp();

  check("active duel survives a restart", (await api("/api/duel/challenges", null, "erin")).active?.some((d) => d.code === activeRestart.code));
  check("restored active duel can be cancelled", (await api("/api/duel/cancel", { code: activeRestart.code }, "alice")).ok);
  const restoredInbox = await api("/api/duel/challenges", null, "bob");
  check("pending challenge survives a restart", restoredInbox.challenges?.some((c) => c.from === "carol" && c.config.numQuestions === 6 && c.config.levels?.join() === "easy"));
  const restoredDuel = await api("/api/duel/respond", { from: "carol", accept: true }, "bob");
  check("restored challenge can be accepted", Boolean(restoredDuel.code));
  check("restored duel appears in active duels", (await api("/api/duel/challenges", null, "carol")).active?.some((d) => d.code === restoredDuel.code));
  check("a duelist can cancel the lobby", (await api("/api/duel/cancel", { code: restoredDuel.code }, "carol")).ok);
  check("a cancelled duel is gone", !(await state(restoredDuel.code)));

  s = await waitPhase(persistParty.code, "lobby");
  check("room survives a restart", s.players.length === 2 && s.host === "alice" && s.levels?.join() === "hard");
  check("picked themes survive a restart", s.players.find((p) => p.name === "alice")?.theme === "geography" && s.players.find((p) => p.name === "bob")?.theme === "science");
  const goneRoom = await state(dcode);
  check("ended rooms are not resurrected", !goneRoom || !goneRoom.final);
  check("host starts the restored room", (await api("/api/party/start", { code: persistParty.code }, "alice")).ok);
  s = await waitPhase(persistParty.code, "question");
  check("restored room plays questions", Boolean(s.question?.options?.length));
  await api("/api/answer", { code: persistParty.code, answer: 0 }, "alice");
  await api("/api/answer", { code: persistParty.code, answer: 1 }, "bob");
  s = await waitPhase(persistParty.code, "reveal");
  check("revived timers reveal answers", Number.isInteger(s.question?.answer));

  const after = (await api("/api/leaderboard")).players.find((p) => p.name === "alice");
  check("accounts and elo survive a restart", before && after && after.elo === before.elo && after.wins === before.wins && after.draws === before.draws);
  check("sessions survive a restart", (await api("/api/me", null, "alice")).player?.name === "alice");
  check("logged out sessions stay gone after a restart", Boolean((await api("/api/me", null, "dave")).error));

  console.log(failures ? `\n${failures} failure(s)` : "\nall good");
} catch (e) {
  failures += 1;
  console.error("ERROR", e.message);
} finally {
  child?.kill("SIGTERM");
}

process.exit(failures ? 1 : 0);

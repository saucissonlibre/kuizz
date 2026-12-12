import { spawn } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 4123;
const base = `http://127.0.0.1:${PORT}`;
const DATA_DIR = "data/test";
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

async function api(p, data, as = null) {
  const headers = { "Content-Type": "application/json" };
  const cookie = as ? sessions.get(as) : "";
  if (cookie) headers.Cookie = cookie;
  const r = await fetch(base + p, {
    method: data ? "POST" : "GET",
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
  child = spawn(path.join(root, "node_modules/.bin/next"), ["start", "-p", String(PORT)], {
    cwd: root,
    env: { ...process.env, KUIZZ_FAST: "1", PORT: String(PORT), KUIZZ_DATA_DIR: DATA_DIR },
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
  check("login with wrong password rejected", Boolean((await api("/api/auth/login", { username: "alice", password: "nope" }, "try2")).error));
  check("login with the right password works", (await api("/api/auth/login", { username: "alice", password: "alice-pass" }, "alice2")).player?.name === "alice");
  check("me returns the signed-in player", (await api("/api/me", null, "alice")).player?.name === "alice");
  check("gameplay needs a session", Boolean((await api("/api/party/create", { numQuestions: 3 })).error));

  for (const n of ["bob", "carol"]) {
    const d = await api("/api/auth/signup", { username: n, password: `${n}-pass` }, n);
    check(`${n} creates an account`, d.player?.name === n);
  }
  check("a password only opens its own account", Boolean((await api("/api/auth/login", { username: "bob", password: "alice-pass" }, "try3")).error));

  const galleryPage = await fetch(base + "/gallery");
  check("gallery page served", galleryPage.status === 200);
  check("question catalogue needs an account", (await fetch(base + "/api/questions")).status === 401);

  const catalogue = await api("/api/questions", null, "alice");
  check("question catalogue unlocked for a player", Array.isArray(catalogue.questions));
  check("catalogue exposes every registered type", catalogue.types?.length >= 5 && catalogue.questions.every((q) => catalogue.types.some((t) => t.id === q.type)));
  check("every question type has at least one question", catalogue.types.every((t) => t.count > 0));
  check("catalogue carries answers for the gallery", catalogue.questions.every((q) => Number.isInteger(q.answer) && q.options.length >= 2));
  check("catalogue carries themes and visuals", Array.isArray(catalogue.themes) && catalogue.questions.some((q) => q.type === "map" && q.visual));
  check("catalogue carries blindtest clips", catalogue.questions.some((q) => q.type === "audio" && q.visual && q.source));
  check("unknown clip rejected", (await fetch(base + "/api/clip/999999999999")).status === 404);
  check("non-numeric clip id rejected", (await fetch(base + "/api/clip/nope")).status === 404);

  const themes = await api("/api/themes");
  check("themes endpoint", Array.isArray(themes.themes) && themes.themes.length >= 8);

  const created = await api("/api/party/create", { numQuestions: 6, questionMs: 6000 }, "alice");
  check("party created", Boolean(created.code));
  const code = created.code;

  const roomsList = await api("/api/rooms");
  check("rooms list", Array.isArray(roomsList.rooms) && roomsList.rooms.some((r) => r.code === code && r.questionMs === 6000));

  check("bob joins", Boolean((await api("/api/party/join", { code }, "bob")).code));
  check("carol joins", Boolean((await api("/api/party/join", { code }, "carol")).code));
  check("pick geography", (await api("/api/party/pick-theme", { code, theme: "geography" }, "alice")).ok);
  check("pick random", (await api("/api/party/pick-theme", { code, theme: "random" }, "bob")).ok);
  check("bad theme rejected", !(await api("/api/party/pick-theme", { code, theme: "nope" }, "carol")).ok);

  check("non-host cannot start", !(await api("/api/party/start", { code }, "bob")).ok);
  check("host starts", (await api("/api/party/start", { code }, "alice")).ok);

  let s = await waitPhase(code, "question");
  check("question phase with sanitized payload", s.question && s.question.answer === undefined && s.question.source === undefined && s.question.options.length >= 2);

  check("non-host cannot pause", !(await api("/api/party/pause", { code }, "bob")).ok);
  check("host pauses", (await api("/api/party/pause", { code }, "alice")).ok);
  s = await state(code);
  check("paused state", s.phase === "paused" && s.paused === true && s.question && s.question.answer === undefined);
  check("host resumes", (await api("/api/party/resume", { code }, "alice")).ok);
  s = await waitPhase(code, "question");
  check("resumed question", s.phase === "question");

  for (let i = 0; i < 6; i++) {
    s = await waitPhase(code, "question");
    await api("/api/answer", { code, answer: 0 }, "alice");
    await api("/api/answer", { code, answer: 1 }, "bob");
    await api("/api/answer", { code, answer: 2 }, "carol");
    s = await waitPhase(code, "reveal");
    check(`q${i + 1} reveal has answer + results`, Number.isInteger(s.question?.answer) && !!s.results);
    if (i < 5) await api("/api/party/next", { code }, "alice");
  }

  s = await waitPhase(code, "ended");
  check("party ended with ranking", Array.isArray(s.final?.ranking) && s.final.ranking.length === 3 && Boolean(s.final.winner));

  await api("/api/duel/challenge", { to: "bob" }, "alice");
  const resp = await api("/api/duel/respond", { from: "alice", accept: true }, "bob");
  check("duel accepted with code", Boolean(resp.code));
  const dcode = resp.code;

  s = await state(dcode);
  check("duel waits in a lobby for theme picks", s.phase === "lobby" && s.players.length === 2);
  check("duel lobby hides the answer flow", s.question === undefined);
  check("duel theme pick works", (await api("/api/party/pick-theme", { code: dcode, theme: "history" }, "alice")).ok);
  check("duel rejects a bad theme", !(await api("/api/party/pick-theme", { code: dcode, theme: "nope" }, "bob")).ok);
  check("duel cannot be started by a stranger", !(await api("/api/duel/start", { code: dcode }, "carol")).ok);
  check("either duelist can start", (await api("/api/duel/start", { code: dcode }, "bob")).ok);

  s = await waitPhase(dcode, "question");
  check("duel queue alternates owners with picked themes", s.question.owner === "alice" && s.question.theme === "history");
  await api("/api/answer", { code: dcode, answer: 0 }, "alice");
  s = await waitPhase(dcode, "reveal");
  check("a duelist who did not answer is marked unanswered, not wrong", s.results?.bob?.answered === false && s.results?.bob?.correct === false);

  for (let i = 1; i < 10; i++) {
    await waitPhase(dcode, "question");
    await api("/api/answer", { code: dcode, answer: 0 }, "alice");
    await api("/api/answer", { code: dcode, answer: 0 }, "bob");
    await waitPhase(dcode, "reveal");
  }

  s = await waitPhase(dcode, "ended");
  check("duel ended with elo", !!s.final?.elo?.a && !!s.final?.elo?.b && Number.isInteger(s.final.elo.a.elo));

  const lb = await api("/api/leaderboard");
  const aliceRow = lb.players.find((p) => p.name === "alice");
  const bobRow = lb.players.find((p) => p.name === "bob");
  check("elo persisted (alice+bob != 2x1200 or draw)", aliceRow && bobRow && (aliceRow.wins + aliceRow.losses + aliceRow.draws + bobRow.wins + bobRow.losses + bobRow.draws > 0));

  await api("/api/auth/signup", { username: "dave", password: "dave-pass" }, "dave");
  check("dave is signed in", (await api("/api/me", null, "dave")).player?.name === "dave");
  await api("/api/auth/logout", {}, "dave");
  check("logout drops the session", Boolean((await api("/api/me", null, "dave")).error));

  check("store is a sqlite file", existsSync(path.join(root, DATA_DIR, "kuizz.db")));
  const before = (await api("/api/leaderboard")).players.find((p) => p.name === "alice");

  const persistParty = await api("/api/party/create", { numQuestions: 3, questionMs: 6000 }, "alice");
  check("party created for the restart test", Boolean(persistParty.code));
  check("bob joins the persisted party", Boolean((await api("/api/party/join", { code: persistParty.code }, "bob")).code));
  check(
    "themes picked before the restart",
    (await api("/api/party/pick-theme", { code: persistParty.code, theme: "geography" }, "alice")).ok &&
      (await api("/api/party/pick-theme", { code: persistParty.code, theme: "science" }, "bob")).ok
  );
  await new Promise((r) => setTimeout(r, 2500));

  await stopServer();
  startServer();
  await waitUp();

  s = await waitPhase(persistParty.code, "lobby");
  check("room survives a restart", s.players.length === 2 && s.host === "alice");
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

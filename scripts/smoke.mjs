import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 4123;
const base = `http://127.0.0.1:${PORT}`;

let failures = 0;
function check(label, cond) {
  if (cond) console.log(`ok   - ${label}`);
  else {
    failures += 1;
    console.log(`FAIL - ${label}`);
  }
}

async function api(p, data) {
  const r = await fetch(base + p, {
    method: data ? "POST" : "GET",
    headers: { "Content-Type": "application/json" },
    body: data ? JSON.stringify(data) : undefined,
  });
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

const child = spawn(path.join(root, "node_modules/.bin/next"), ["start", "-p", String(PORT)], {
  cwd: root,
  env: { ...process.env, KUIZZ_FAST: "1", PORT: String(PORT) },
  stdio: ["ignore", "pipe", "pipe"],
});
child.stderr.on("data", (d) => process.stderr.write(d));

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
  await waitUp();
  console.log("server up");

  for (const n of ["alice", "bob", "carol"]) {
    const d = await api("/api/register", { username: n });
    check(`register ${n}`, d.player?.name === n && d.player.elo === 1200);
  }

  const themes = await api("/api/themes");
  check("themes endpoint", Array.isArray(themes.themes) && themes.themes.length >= 8);

  const created = await api("/api/party/create", { username: "alice", numQuestions: 6, questionMs: 6000 });
  check("party created", Boolean(created.code));
  const code = created.code;

  const roomsList = await api("/api/rooms");
  check("rooms list", Array.isArray(roomsList.rooms) && roomsList.rooms.some((r) => r.code === code && r.questionMs === 6000));

  check("bob joins", Boolean((await api("/api/party/join", { code, username: "bob" })).code));
  check("carol joins", Boolean((await api("/api/party/join", { code, username: "carol" })).code));
  check("pick geography", (await api("/api/party/pick-theme", { code, username: "alice", theme: "geography" })).ok);
  check("pick random", (await api("/api/party/pick-theme", { code, username: "bob", theme: "random" })).ok);
  check("bad theme rejected", !(await api("/api/party/pick-theme", { code, username: "carol", theme: "nope" })).ok);

  check("non-host cannot start", !(await api("/api/party/start", { code, username: "bob" })).ok);
  check("host starts", (await api("/api/party/start", { code, username: "alice" })).ok);

  let s = await waitPhase(code, "question");
  check("question phase with sanitized payload", s.question && s.question.answer === undefined && s.question.options.length >= 2);

  check("non-host cannot pause", !(await api("/api/party/pause", { code, username: "bob" })).ok);
  check("host pauses", (await api("/api/party/pause", { code, username: "alice" })).ok);
  s = await state(code);
  check("paused state", s.phase === "paused" && s.paused === true && s.question && s.question.answer === undefined);
  check("host resumes", (await api("/api/party/resume", { code, username: "alice" })).ok);
  s = await waitPhase(code, "question");
  check("resumed question", s.phase === "question");

  for (let i = 0; i < 6; i++) {
    s = await waitPhase(code, "question");
    await api("/api/answer", { code, username: "alice", answer: 0 });
    await api("/api/answer", { code, username: "bob", answer: 1 });
    await api("/api/answer", { code, username: "carol", answer: 2 });
    s = await waitPhase(code, "reveal");
    check(`q${i + 1} reveal has answer + results`, Number.isInteger(s.question?.answer) && !!s.results);
    if (i < 5) await api("/api/party/next", { code, username: "alice" });
  }

  s = await waitPhase(code, "ended");
  check("party ended with ranking", Array.isArray(s.final?.ranking) && s.final.ranking.length === 3 && Boolean(s.final.winner));

  await api("/api/duel/challenge", { from: "alice", to: "bob" });
  const resp = await api("/api/duel/respond", { from: "alice", to: "bob", accept: true });
  check("duel accepted with code", Boolean(resp.code));
  const dcode = resp.code;

  for (let i = 0; i < 10; i++) {
    await waitPhase(dcode, "question");
    await api("/api/answer", { code: dcode, username: "alice", answer: 0 });
    await api("/api/answer", { code: dcode, username: "bob", answer: 0 });
    await waitPhase(dcode, "reveal");
  }

  s = await waitPhase(dcode, "ended");
  check("duel ended with elo", !!s.final?.elo?.a && !!s.final?.elo?.b && Number.isInteger(s.final.elo.a.elo));

  const lb = await api("/api/leaderboard");
  const alice = lb.players.find((p) => p.name === "alice");
  const bob = lb.players.find((p) => p.name === "bob");
  check("elo persisted (alice+bob != 2x1200 or draw)", alice && bob && (alice.wins + alice.losses + alice.draws + bob.wins + bob.losses + bob.draws > 0));

  console.log(failures ? `\n${failures} failure(s)` : "\nall good");
} catch (e) {
  failures += 1;
  console.error("ERROR", e.message);
} finally {
  child.kill("SIGTERM");
}

process.exit(failures ? 1 : 0);

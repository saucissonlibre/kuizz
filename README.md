# Kuizz

Multiplayer trivia game to play with friends, built with Next.js (App Router, zero extra runtime deps).

- **Party mode** — a host creates a quiz (number of questions + per-question timeout), everyone joins with a room code on their phone, the big screen goes on the TV, and each player picks their own theme (or random). Questions are served turn by turn from each player's theme. The host can **pause/resume** the game at any time.
- **Live parties** — the home page lists every ongoing party (code, host, players, progress) with a one-tap join.
- **Duel mode** — challenge a specific player by username (no matchmaking). 1v1, timed questions, Elo rating updates after every duel.
- **Leaderboard** — global Elo rankings.
- **Room lifecycle** — ended rooms are cleaned up automatically, and stale lobbies/paused rooms are swept after 2h of inactivity.

## Architecture

```
questions/bank.json        # data-only question bank — easy to regenerate/extend
lib/questions/types.js     # question TYPE registry (text, truefalse, flag, emoji, map)
lib/questions/loader.js    # validates bank.json against the type registry
lib/game/engine.js         # generic quiz flow: phases, timers, scoring, public state
lib/game/modes/            # MODE plugins (party.js, duel.js) registered in modes/index.js
lib/game/bus.js            # pub/sub interface (in-memory; swap for Redis later)
lib/game/rooms.js          # in-memory room registry
lib/store/players.js       # player/Elo store (JSON file; swap for a DB later)
app/api/*/route.js         # REST + SSE endpoints, dispatching to game modes
app/components/question/   # client visual registry: one component per question type
```

Adding a question type: add an entry in `lib/questions/types.js`, a visual component in
`app/components/question/` (registered in its `index.jsx`), and questions in `questions/bank.json`.
Adding a game mode: create `lib/game/modes/<mode>.js` and register it in `lib/game/modes/index.js`.

## Run

```bash
npm install
npm run dev        # http://localhost:3000
```

Open `/` on the TV for the shared screen (`/tv?code=CODE&host=NAME`), and `/play?code=CODE` on each phone.

## Test

```bash
npm run build
npm test           # end-to-end smoke test on loopback (spawns next start)
```

## Deploy on Railway

1. Push this repo to GitHub and create a new Railway project from it — `railway.json` sets the build (`npm run build`) and start (`npm start`) commands, with `/api/leaderboard` as healthcheck.
2. Optional but recommended: add the **Postgres** plugin. Railway injects `DATABASE_URL` automatically and the app switches the Elo/leaderboard store to Postgres (see `.env.example`); without it, players are kept in `data/players.json`, so mount a **volume** on `/app/data` to keep them across restarts.
3. Open the generated `*.railway.app` URL on the TV (`/tv?code=...`) and on phones (`/play?code=...`).

Note: the game server keeps rooms in memory, so run a **single replica**.

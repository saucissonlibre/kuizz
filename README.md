# Kuizz

Multiplayer trivia game to play with friends, built with Next.js (App Router, zero extra runtime deps).

- **Party mode** — a host creates a quiz (number of questions + per-question timeout), everyone joins with a room code on their phone, the big screen goes on the TV, and each player picks their own theme (or random). Questions are served turn by turn from each player's theme. The host can **pause/resume** the game at any time.
- **Live parties** — the home page lists every ongoing party (code, host, players, progress) with a one-tap join.
- **Duel mode** — challenge a specific player by username (no matchmaking). 1v1, timed questions, Elo rating updates after every duel.
- **Leaderboard** — global Elo rankings.
- **Room lifecycle** — ended rooms are cleaned up automatically, and stale lobbies/paused rooms are swept after 2h of inactivity.
- **Question gallery** (`/gallery`) — every question in the bank, grouped by type and filtered by theme, rendered with the
  same components as the game. Click an option to test the reveal, or reveal every answer at once. It shows the answer
  key, so it requires a signed-in account.
- **Accounts** — username + password sign-up and sign-in (scrypt hashes, 30-day HttpOnly cookie sessions). Every game
  action is attributed to the signed-in account, so a username in a request body no longer grants anything.

## Architecture

```
questions/bank.json        # data-only question bank — easy to regenerate/extend
lib/auth.js                # accounts: scrypt password hashes + signed-in session helpers
lib/questions/types.js     # question TYPE registry (text, truefalse, flag, emoji, map)
lib/questions/loader.js    # validates bank.json against the type registry
lib/game/engine.js         # generic quiz flow: phases, timers, scoring, public state
lib/game/modes/            # MODE plugins (party.js, duel.js) registered in modes/index.js
lib/game/bus.js            # pub/sub interface (in-memory; swap for Redis later)
lib/game/rooms.js          # in-memory room registry
lib/store/players.js       # player/Elo store + password hashes (JSON file or Postgres)
lib/store/sessions.js      # session tokens (hashed) for the sign-in cookie
app/api/*/route.js         # REST + SSE endpoints, dispatching to game modes
app/api/questions/route.js # full answer key for /gallery — password-gated when set
app/components/question/   # client visual registry: one component per question type
app/components/Gallery.jsx # /gallery: all questions, grouped by type, click to reveal
```

Adding a question type: add an entry in `lib/questions/types.js`, a visual component in
`app/components/question/` (registered in its `index.jsx`), and questions in `questions/bank.json`.
Adding a game mode: create `lib/game/modes/<mode>.js` and register it in `lib/game/modes/index.js`.

## Run

```bash
npm install
npm run dev        # http://localhost:3000
```

Open `/` for the host screen and lobby list, `/tv?code=CODE` on the TV for the shared screen, and `/play?code=CODE` on
each phone. Open `/gallery` to review every question type at once.

## Accounts

Players create an account with a username and a password (at least 4 characters) on `/`, `/play` or `/gallery`, then
stay signed in through an HttpOnly `kuizz_session` cookie for 30 days. Passwords are stored as scrypt hashes with a
per-account salt; session tokens are stored hashed, so nothing readable is kept server-side. Log out from the home page.

Host controls (start, pause, next) live on the TV screen and work when that browser is signed in as the host — the usual
"create a party, open the TV link" flow shares the same browser session.

Names that exist in `players.json` / Postgres from before accounts existed have no password yet: the first sign-up for
such a name claims it and sets the password.

## Test

```bash
npm run build
npm test           # end-to-end smoke test on loopback (spawns next start)
```

The smoke test covers the account flow (sign-up, wrong password, duplicate username, sign-out), the gallery catalogue
being closed to anonymous requests, and the full party + duel flows using per-player session cookies.

## Deploy on Railway

1. Push this repo to GitHub and create a new Railway project from it — `railway.json` sets the build (`npm run build`) and start (`npm start`) commands, with `/api/leaderboard` as healthcheck.
2. Optional but recommended: add the **Postgres** plugin. Railway injects `DATABASE_URL` automatically and the app switches the Elo/leaderboard store to Postgres (see `.env.example`); without it, players are kept in `data/players.json`, so mount a **volume** on `/app/data` to keep them across restarts.
3. Open the generated `*.railway.app` URL on the TV (`/tv?code=...`) and on phones (`/play?code=...`).

Note: the game server keeps rooms in memory, so run a **single replica**.

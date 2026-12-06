# Kuizz

Multiplayer trivia game to play with friends, built with Next.js (App Router, zero extra runtime deps).

- **Party mode** — a host creates a quiz (number of questions), everyone joins with a room code on their phone, the big screen goes on the TV, and each player picks their own theme (or random). Questions are served turn by turn from each player's theme.
- **Duel mode** — challenge a specific player by username (no matchmaking). 1v1, timed questions, Elo rating updates after every duel.
- **Leaderboard** — global Elo rankings.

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

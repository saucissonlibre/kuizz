# Kuizz

Multiplayer trivia game to play with friends, built with Next.js (App Router), React, SQLite/Postgres and Web Push.

- **Party mode** — a host creates a quiz (number of questions + per-question timeout + difficulty), everyone joins with a room code on their phone, and the big screen goes on the TV. Each player picks a theme or random; questions alternate between players. The host can pause/resume, skip the reveal, or cancel a lobby. Guests can leave a lobby, and latecomers can follow as spectators.
- **Live parties** — signed-in players see ongoing parties (code, host, players, progress) on the home page. The room-list API also requires an account.
- **Duel mode** — challenge a registered player from live autocomplete. Challenges have configurable question count/difficulty, expire after one hour by default, and persist across restarts. The home page restores incoming challenges and offers a Reprendre link for active duels, including after a push notification opened a closed app.
- **Fair results** — options are shuffled server-side at draw time with the answer index remapped. Ties produce shared ranks and an explicit draw; Elo updates are zero-sum and transactional.
- **Blindtest** — audio questions use 30-second Deezer previews. Party phones direct players to the TV; duel phones can play the clip themselves. Pause/resume preserves the clip position. The TV host's Start action unlocks a persistent audio element, and blocked autoplay still offers a manual retry button.
- **Image questions** — local photos appear on TVs and phones with the usual shuffled answer choices; image credits are revealed with the answer.
- **Leaderboard** — global Elo rankings.
- **Public gallery** (`/gallery`) — a showcase of question types with one example per type, filtered by theme/level. Anyone can open it without an account and reveal answers.
- **Accounts** — username + password sign-up/sign-in (scrypt hashes, 30-day HttpOnly cookie sessions). New passwords require at least 8 characters; login and signup resolve case-variant usernames to the existing account.
- **PWA + notifications** — installable app, static-shell caching, and Web Push duel challenges. Notification opt-out survives reloads. Offline caching does not make live gameplay available without a server connection.

## Architecture

```
questions/bank.json        # data-only question bank
lib/auth.js                # accounts, admin checks, scrypt hashes + session helpers
lib/rate-limit.js          # fixed-window in-memory rate limits
lib/questions/types.js     # question TYPE registry (text, truefalse, flag, emoji, map, image, audio)
lib/questions/loader.js    # validates bank.json, including local image files, against the type registry
lib/game/questions.js      # server-side option shuffling with answer remapping
lib/game/engine.js         # generic quiz flow, timers, scoring, ties, public state
lib/game/modes/            # MODE plugins (party.js, duel.js)
lib/game/persist.js        # room serialization, restore-before-traffic and reliable flushing
lib/store/challenges.js    # persistent, expiring duel challenges (SQLite or Postgres)
lib/store/players.js       # player/Elo store + transactional result writes
lib/store/rooms.js         # persisted room state
app/api/*/route.js         # REST + SSE endpoints dispatching to game modes
app/components/question/   # client visual registry, one component per question type
instrumentation.js         # waits for room restoration before accepting traffic
scripts/lint-questions.mjs # content coverage, balance and integrity checks
scripts/*.test.mjs         # focused unit/integration-store tests
scripts/smoke.mjs          # production-server end-to-end smoke test
```

Adding a question type: add an entry in `lib/questions/types.js`, a visual component in `app/components/question/` (registered in `index.jsx`), and questions in `questions/bank.json`. Image questions also need a local file in `public/images/questions/`.
Adding a game mode: create `lib/game/modes/<mode>.js` and register it in `lib/game/modes/index.js`.

Map silhouettes are generated with `npm run countries`; audio catalogue metadata is regenerated with `npm run clips`. The loader fails at startup for unknown maps, tracks, image paths, types, levels, or invalid answers.

## Question integrity

`npm run lint:questions` checks:

- valid answers, 2/4 options, no duplicate options or duplicate questions;
- at least 60 questions per theme and 20 per theme/difficulty, covering the maximum party/duel draw without repetition;
- true/false balance globally and within each theme.

The raw bank does not need balanced answer positions because every served question is shuffled server-side. The unit and smoke tests verify that shuffling always preserves the correct option.

## Blindtest clips

`audio` questions store a Deezer track id in `visual` and a human-readable credit in `source`. `/api/clip/<id>` resolves a fresh preview and caches it until shortly before the signed URL expires. Only track ids listed in `lib/questions/clips.js` are served.

Playback needs outbound HTTPS to `api.deezer.com` and the Deezer CDN at runtime. `npm run clips` validates ids, preview availability, and answer/credit consistency. Test every clip on the actual event device and network before a live party.

## Image questions

`image` questions store a local path such as `/images/questions/eiffel-tower.jpg` in `visual` and a credit in `source`. Put the file in `public/images/questions/` with a lowercase hyphenated filename and a `.jpg`, `.jpeg`, `.png`, `.webp`, or `.svg` extension, then add the question to `questions/bank.json` with two or four options. The loader rejects remote paths, traversal, missing files, and missing credits at startup. Images are displayed on both TVs and phones, while the credit appears only at reveal. The bundled photo provenance is listed in `questions/IMAGE_SOURCES.md`.

## Run

```bash
mise install       # or: proto install — Node 26 is pinned
npm ci
npm run dev        # http://localhost:3000
```

Open `/` to create/join a party or manage duels, `/tv?code=CODE` on the TV, and `/play?code=CODE` on each phone. `/gallery` is publicly accessible without an account. After creating a party, the host should open both the TV link and the phone join link; the host is also a player.

## Accounts and admins

Players create an account on `/` or `/play`. Passwords are stored as scrypt hashes with per-account salts; session tokens are stored hashed. Game actions always use the signed-in account, never a username supplied in the request body.

Set `KUIZZ_ADMIN_USERNAMES` to a comma-separated list of usernames allowed to read/clear frontend logs:

```bash
KUIZZ_ADMIN_USERNAMES=alice,bob
```

Without this variable, the game and public gallery work but logs are inaccessible. Log ingestion requires a signed-in account, is size/rate limited, and strips URL query strings before storage. Log reading and deletion require an admin.

Legacy names without a password can be claimed at first signup for backwards compatibility. Set `KUIZZ_ALLOW_LEGACY_CLAIMS=0` to disable this during a public event; an administrator must then recover those accounts directly in the store.

Host controls (start, pause, next, cancel) live on the TV screen and work when that browser is signed in as the host. Either duelist can start or cancel a duel lobby. A rematch can be proposed from the duel result screen.

## Challenges and push notifications

Pending challenges are stored in SQLite/Postgres, not only in memory. `KUIZZ_CHALLENGE_TTL_MS` controls their lifetime (minimum 60 seconds, default one hour). `GET /api/duel/challenges` returns the signed-in player's incoming challenges and active duels.

Web Push requires a secure context and a supported browser; some mobile browsers require installing the PWA first. Set stable `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` values and optionally `VAPID_SUBJECT` (a contact `mailto:` or URL). Without environment keys, a pair is generated in the data directory and must survive deploys on a mounted volume.

## Storage and persistence

SQLite lives at `data/kuizz.db` by default (WAL mode); `KUIZZ_DATA_DIR` moves it. Tables cover players, sessions, rooms, push subscriptions, and duel challenges. Set `DATABASE_URL` to use Postgres instead; tables are created on boot.

Room restoration finishes before the Node server accepts traffic. Flushes are serialized, failed writes remain dirty for retry, and Elo result writes are transactional. Rematches wait for earlier Elo writes involving the same players, and a player cannot enter two active duels simultaneously.

**Run a single replica.** Rooms, SSE subscriptions, rate limits, and challenge notifications still have in-memory coordination; Postgres alone does not make multiple replicas safe.

## Test

```bash
npm run build
npm test
```

`npm test` runs:

1. focused unit/store tests (`npm run test:unit`);
2. question-bank integrity checks (`npm run lint:questions`);
3. the production-server smoke test (`npm run test:smoke`).

The smoke test uses an isolated SQLite directory, binds to loopback, and covers public gallery access, admin log authorization, log redaction, account flows, case-variant names, PWA/push endpoints, complete party/duel flows, option shuffling, invalid answers, pause state, late joins, lobby leave/cancel, challenge inbox recovery, active-duel recovery, restart persistence, and Elo persistence. CI runs the same build and test commands on the pinned Node version.

## Deploy on Railway

1. Deploy from GitHub with the checked-in `railway.json`; its healthcheck is `/api/leaderboard`.
2. Mount a volume at `/app/data` for SQLite and generated VAPID keys, or configure Postgres with `DATABASE_URL`.
3. Set `KUIZZ_ADMIN_USERNAMES`, stable VAPID keys, and optionally `KUIZZ_ALLOW_LEGACY_CLAIMS=0` for a public event.
4. Keep **one replica**, use the HTTPS `*.railway.app` URL, and rehearse TV + phones on the venue network before doors open.

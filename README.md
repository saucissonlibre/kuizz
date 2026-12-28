# Kuizz

Multiplayer trivia game to play with friends, built with Next.js (App Router), React, SQLite/Postgres and Web Push.

- **Party mode** — a host creates a quiz (number of questions + per-question timeout + one or several difficulty levels among easy, medium and hard, which then take turns), everyone joins with the TV lobby's QR code or from the live-party list on their phone, and the big screen goes on the TV. Each player picks a theme or random; questions alternate between players, and random draws each question from all themes. An optional Killer mode subtracts 50 points for a wrong answer; no answer, or « Je ne sais pas », costs nothing. From the TV or from the phone's « Mode animateur », the host can pause/resume, skip ahead, end the game early (final ranking), kick a player from the lobby or an active game, or cancel a lobby. Guests can leave at any time (the host leaving closes the party), and latecomers can follow as spectators.
- **Live parties** — signed-in players see ongoing parties (code, host, players, progress) on the home page. The room-list API also requires an account.
- **Teams** — a party can be played by 2 to 4 teams. Newcomers join the smallest one, can change in the lobby, and the host can shuffle everybody. Each player answers alone; the team scores the average of its players, so sizes do not matter. A wrong answer costs 25 points (50 in Killer mode); no answer costs nothing.

- **Maillon faible** — from 3 players, after the television show. Players answer in turn to climb a chain from 20 to 1000 €; a mistake loses it. Nobody is ever asked about the theme they picked: it goes to the others. The TV lists the players in playing order. Between two questions, the next player can bank the chain on their phone. When the round is over (3 minutes by default), everybody votes in secret to send somebody away, or nobody: sparing everyone wins ties, and the strongest link settles the others. Eliminated players can try to return at any time before the final: one minute of questions on their own phone without a single mistake (15 seconds more after each return). The last two, or the two best once the maximum number of rounds is reached, play a final of 5 questions each, then sudden death, for the whole pot. The host can pause, skip a question without breaking the chain, and end the game.

- **Nuit de Brume** — an original deduction board game for 2 to 6 players. The lens of the lighthouse has been stolen: find the thief, the tool and the hiding place. The TV shows the island, the pawns, the dice and the log. Players are animal detectives, distinct from the six suspects, and only their own moves move their pawn. A one-minute animated film explains the rules before each game (the host can skip it, anybody can replay it), read aloud where the browser has a French voice. Sound effects are synthesised in `app/components/brume/sounds.js`. Phones hold everything secret: the player's cards, a notebook that crosses out known cards, and the card another player shows them. On their turn, players roll the dice to reach a place (or take the ferry between the docks), then put a theory to the others; the first who can contradict it shows one card, seen by the asker only. A double also reveals a random unseen card. Each player may accuse once: right wins, wrong ends their investigation, and the last one standing wins. Each step has a time limit, and a game left alone pauses itself.

- **Duel mode** — challenge a registered player from live autocomplete. Leaving a started duel counts as a defeat. Challenges have configurable question count/difficulty, expire after one hour by default, and persist across restarts. The home page restores incoming and sent challenges (a sent one can be cancelled) and offers a Reprendre link for active duels, including after a push notification opened a closed app.
- **Fair results** — options are shuffled server-side at draw time with the answer index remapped. Ties produce shared ranks and an explicit draw; Elo updates are zero-sum and transactional.
- **Blindtest** — audio questions use 30-second Deezer previews. Players type the artist, the track title, or both for a 50-point bonus; matching ignores case, accents and punctuation and accepts small typos using Levenshtein distance. Party phones direct players to the TV; duel phones can play the clip themselves. Pause/resume preserves the clip position. The TV host's Start action unlocks a persistent audio element, and blocked autoplay still offers a manual retry button.
- **No repeats** — draws serve never-played questions first, then the ones played longest ago. The history is stored with the rooms (`question_history` table), so it survives restarts and is shared by all parties and duels on the server.
- **No scrolling, no missed turn** — questions always fit the screen, on the TV and on phones: the picture takes the room that is left. Phones vibrate when a question starts, when a turn comes in the Maillon faible, and when 5 seconds are left without an answer. iPhones cannot vibrate from a web page, so the screen flashes as well.
- **Image questions** — paintings, monuments, animals and portraits appear on TVs and phones with the usual shuffled answer choices; image credits are revealed with the answer.
- **Leaderboard** (`/classement`) — global Elo rankings with a top-3 podium, sorted by Elo and then player name. Live and final party scoreboards are sorted by score, with shared ranks for ties.
- **Sound and video questions** — spoken languages, instruments, famous tunes, spinning globes, plane trips, flags and borders drawing themselves, constellations, emoji riddles, mental arithmetic, memory games, picture reveals and « follow the ball » games, stored in `public/media/` and looped on the TV (on the phones in a duel). About 70% of the draws favour questions with a picture, a sound or a video.
- **Fast eyes** — pictures that appear little by little (hidden photos, borders, flags, constellations, emoji riddles) pay up to 200 points instead of 100, depending on speed.
- **Waiting jingles** — the TV improvises a different tune for each question (`app/components/jingle.js`), except when the question itself plays a sound or a video. A button on the TV mutes it, and browsers need one tap or click on the TV page before they allow any sound.
- **End-of-game trophies** — tongue-in-cheek awards (perfect category, last-sprint collapse, comeback, fastest finger…) and a table of figures, computed in `lib/game/highlights.js`.
- **Spelling** — an Orthographe theme and question type ask players to choose the correct written form, with four-choice questions at each difficulty.
- **Public gallery** (`/gallery`) — the complete answer key, grouped by type and filtered by theme/level. Anyone can open it without an account and reveal answers.
- **Accounts** — username + password sign-up/sign-in (scrypt hashes, 30-day HttpOnly cookie sessions). New passwords require at least 8 characters; login and signup resolve case-variant usernames to the existing account.
- **PWA + notifications** — installable app, static-shell caching, and a Web Push server API for duel challenges (the app has no button to subscribe). Offline caching does not make live gameplay available without a server connection.

## Architecture

```
questions/bank.json        # data-only question bank
lib/auth.js                # accounts, admin checks, scrypt hashes + session helpers
lib/rate-limit.js          # fixed-window in-memory rate limits
lib/questions/types.js     # question TYPE registry (text, truefalse, flag, map, image, sound, video, audio, spelling)
lib/questions/loader.js    # validates bank.json, including local image files, against the type registry
lib/game/answer-matching.js # normalized Levenshtein matching for free-text audio answers
lib/qr.js                  # local QR generation for TV party join links
lib/game/teams.js          # teams of a party and their ranking
lib/game/draw.js           # draw queue: theme first, then least recently played question
lib/game/history.js        # which questions were played, and when
lib/game/questions.js      # server-side option shuffling with answer remapping
lib/game/engine.js         # generic quiz flow, timers, scoring, ties, public state
lib/game/modes/            # MODE plugins (party.js, duel.js, weakest.js, brume.js)
lib/game/brume/board.js    # island, cards and paths of « Nuit de Brume », shared with the screens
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

Adding a question type: add an entry in `lib/questions/types.js`, a visual component in `app/components/question/` (registered in `index.jsx`), and questions in `questions/bank.json`. Image questions also need a local file in `public/images/questions/`; `sound` questions an `.mp3` in `public/media/sounds/` and `video` questions an `.mp4` (H.264) in `public/media/videos/`, with a file name that does not give the answer away.
Adding a game mode: create `lib/game/modes/<mode>.js` and register it in `lib/game/modes/index.js`. A mode with its own screens adds its public state through `VIEWS` in `lib/game/engine.js`, as `weakest.js` does. That state goes to every screen: anything secret needs its own endpoint, like `GET /api/party/brume`.

Map silhouettes are generated with `npm run countries`; audio catalogue metadata is regenerated with `npm run clips`. The loader fails at startup for unknown maps, tracks, image paths, types, levels, or invalid answers.

## Question integrity

`npm run lint:questions` checks:

- valid answers, 2/4 options, no duplicate options or duplicate questions;
- at least 60 questions per theme and 20 per theme/difficulty, covering the maximum party/duel draw without repetition;
- true/false balance globally and within each theme.

The raw bank does not need balanced answer positions because every served question is shuffled server-side. The unit and smoke tests verify that shuffling always preserves the correct option.

## Question sources and licences

Part of `questions/bank.json` comes from [OpenQuizzDB](https://www.openquizzdb.org) (Philippe Bresoux) under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). See `questions/SOURCES.md` before redistributing the bank. Image credits are in `questions/IMAGE_SOURCES.md`, those of sounds, videos, maps and logos in `questions/MEDIA_SOURCES.md`.

## Blindtest clips

`audio` questions store a Deezer track id in `visual` and a human-readable credit in `source`. `/api/clip/<id>` resolves a fresh preview and caches it until shortly before the signed URL expires. Only track ids listed in `lib/questions/clips.js` are served.

Playback needs outbound HTTPS to `api.deezer.com` and the Deezer CDN at runtime. `npm run clips` validates ids, preview availability, and answer/credit consistency. Preview availability depends on the server's country, so run it from the region where the game is hosted. Test every clip on the actual event device and network before a live party.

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

Host controls (start, pause, next, kick, cancel) live on the TV screen and work when that browser is signed in as the host. The host can also manage players from their phone. Either duelist can start or cancel a duel lobby. A rematch can be proposed from the duel result screen.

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

The smoke test uses an isolated SQLite directory, binds to loopback, and covers public gallery access, admin log authorization, log redaction, account flows, case-variant names, PWA/push endpoints, complete party/duel flows, free-text blindtests, host kicks, option shuffling, invalid answers, pause state, late joins, lobby leave/cancel, challenge inbox recovery, active-duel recovery, restart persistence, sorted rankings, and Elo persistence. CI runs the same build and test commands on the pinned Node version.

## Deploy on Railway

1. Deploy from GitHub with the checked-in `railway.json`; its healthcheck is `/api/leaderboard`.
2. Mount a volume at `/app/data` for SQLite and generated VAPID keys, or configure Postgres with `DATABASE_URL`.
3. Set `KUIZZ_ADMIN_USERNAMES`, stable VAPID keys, and optionally `KUIZZ_ALLOW_LEGACY_CLAIMS=0` for a public event.
4. Keep **one replica**, use the HTTPS `*.railway.app` URL, and rehearse TV + phones on the venue network before doors open.

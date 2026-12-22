# Zombie Defense

**BUILD. SURVIVE. DEFEND. CONQUER.**

A browser-based, top-down, cartoon 2D multiplayer zombie-survival / base-building game
(Vite + Canvas 2D on the client, Node + Express + Socket.IO on a server-authoritative backend).

> **Status: all 8 phases are implemented and tested** (see "What is verified" below for exactly
> what that means — a few things could not be verified in this environment and are called out).

## Quick start

```bash
npm install
npm run dev:backend      # game server on :3001
npm run dev:frontend     # Vite on :5173  (open it in two tabs to see multiplayer)
```
Open <http://localhost:5173>, type a name, pick **Co-op** or **Versus** and press **PLAY** (quick match), or create a
private room and share the code / invite link (the client talks to `<current host>:3001`
unless `VITE_BACKEND_URL` is set, so LAN / phone testing works with `--host`).

## How to play

* **Co-op (1–6):** one shared base (the **Core**, in the map centre), shared resources and waves.
  Zombies come in endless waves; if the Core is destroyed the match is lost. Downed players can be
  revived by a teammate (hold **Use**); a player who bleeds out respawns after 8 s with a small gold penalty.
* **Competitive (2–6):** every player has their own base, resources and wave stream. Zombies *and*
  players can attack bases (PvP / raiding). Nobody may build inside another player's spawn zone.
  You are eliminated when your Core falls or you die; the last survivor wins.
* **Farming tools:** everyone starts with an **axe** (fast wood from trees) and a **pickaxe** (stone and iron
  from rocks/ore). Any melee weapon still gathers, just much more slowly. Both can also hit zombies in a pinch.
* **Wave countdown:** the HUD always shows the time to the next wave; the last 10 seconds become a big
  on-screen countdown with ticks ("BOSS WAVE" before boss waves).
* **Loop:** gather wood/stone/iron with melee (trees, rocks, iron ore) → open loot chests → build walls,
  gates, traps, turrets, generators (gold), storage (cap), crafting station (buy weapons/ammo), repair station →
  survive. Waves: crawlers from wave 3, runners 6, shielders 8, brutes 11, splitters 13, exploders 16, a boss at 20 and
  every 10th wave (three boss variants). **Shielders** block most damage from the front (flank them or use grenades);
  **splitters** burst into crawlers when killed.
* **Weapons:** pistol, shotgun, assault rifle, sniper, **crossbow** (bolts pierce 3 zombies) and **grenades** (thrown,
  explode on contact), plus melee weapons and tools. Buy them and their ammo at a Crafting Station.
* **Combat feel:** hits knock zombies back (big hits stagger them; brutes and bosses barely move), each weapon has a
  crit chance (×2 damage, gold numbers), and quick kills build a **kill combo** that pays bonus XP. **Dash**
  (Shift / the blue phone button) is a short burst with a moment of invulnerability. Your own shots, swings and
  tracers show instantly (predicted), and the server still decides every hit.
* **Next-wave intel:** during the build phase the HUD, minimap and edge arrows show where the next horde and raid
  will come from, so you can wall up the right side.
* **Perks:** after every cleared wave each survivor picks one of three perks (more health, damage, fire rate, reload
  speed, harvesting, ammo drops, regeneration). Each stacks a few times; the server applies them.
* **Quick chat:** the chat button (or **T**) sends one of 8 phrases or 8 emojis as a bubble over your head. No typing.
* **Players are solid:** you can't walk through each other (you push each other aside instead).
* **Unlockable looks:** hats, character colours and weapon skins unlock as your level rises (menu → **Customize**).
  Guests keep their level on the device as a server-signed token, so it can't be edited; the server re-checks every look.
* **Names** are checked against a small bad-word filter (on the server too).
* **Buildings:** 14 types, free grid placement with a green/red preview, 3 levels, upgrade / repair / demolish (50 % refund) / gate open-close / inspect.

| | PC | Mobile |
|---|---|---|
| Move / aim | WASD / mouse | joystick bottom-left (fixed or floating, Settings → Controls) / right-half drag |
| Attack | hold left mouse or Space | **Attack** button: hold to fire with aim assist, or drag it to aim like a second stick |
| Weapons / tools | 1–9 and 0, bag (I / Tab) | hotbar, **Bag** button |
| Quick chat | T | chat button (top right) |
| Reload / Use | R / E | **Reload** / **Use** (hold to revive) |
| Dash | Shift | **Dash** button (blue, next to Attack) |
| Build | B, click to place (drag for walls), R rotate, right-click cancel | **Build** → pick → tap map → **Place** / Cancel |
| Inspect building | right-click | tap it |
| Menu | Esc | Menu button (top right) |

## Tests

```bash
npm test            # unit + Socket.IO integration + SQL tests   (260+ tests)
npm run test:e2e    # real Chromium (Playwright) against the real server (35 tests)
npm run build       # production frontend build
```
* `shared` (10): deterministic map/seed, collisions, movement.
* `backend` (≈110): lobbies/matchmaking/reconnect, authoritative simulation (gathering, building rules, upgrades,
  weapons, turrets, traps, zombies + flow-field navigation, exploders, bosses, waves, downed/revive/respawn,
  competitive PvP/raids/elimination), over-the-wire gameplay with 2+ clients, hostile-input rejection, rate limits,
  snapshot interest management, a 6-player socket load test (tick rate ≥ 17 Hz, snapshots ≥ 15/s per client,
  junk spam survived) and a CPU-time test (~0.5 ms avg tick with ~140 zombies + 8 turrets).
* SQL (10): the real migration is executed in an in-process Postgres (**PGlite**): triggers, constraints, RLS
  (users can't write rewards/stats/inventory, can't read others' data, friend-request rules), the reward RPC
  (idempotent, capped, service-role only) and parity of the Node reward rules with the SQL.
* `frontend` (≈20): prediction/interpolation, client world mirror + placement preview parity.
* e2e: menu (no console errors/broken assets/overflow), two browsers lobby→match→movement sync→refresh-resume,
  public matchmaking, **desktop gameplay** (HUD from server state, build via UI, inspect+upgrade, zombies, shooting
  and kills, weapon switch, inventory), **mobile** (iPhone viewport: buttons on screen, HUD fits, tap-to-place),
  **competitive** with two browsers (separate bases, core falls → results on both → back to lobby), and
  honest "accounts not configured" behaviour. No console errors / failed requests across all runs.
* e2e (PWA + mobile, on a real production build): manifest fields and every icon's real pixel size, service
  worker registration, the cache holds only same-origin app files (never Socket.IO/auth), the menu still loads
  offline, Settings → Application on desktop Chromium / iPhone Safari UA / a simulated `beforeinstallprompt`;
  menu → lobby → match at 320×568, 360×640, 375×667, 390×844, 414×896, 430×932, 844×390 and 667×375 with no
  horizontal scroll and every HUD button on screen and ≥ 40 px; the pre-wave countdown ticks down and hides.
* e2e (phone): rotating mid-match (portrait → landscape → portrait) re-lays out the HUD and canvas; the Effects,
  Shadows and joystick-sensitivity settings change the running game; an invite link opened in the home-screen app
  joins the right room; losing the connection mid-match shows "reconnecting" and resumes the same match; results,
  account, friends and leaderboard fit a 360×640 screen.

## Architecture

```
shared/     code that MUST be identical on both sides
  constants/    tile size, tick rate, player stats, mode rules
  gameConfig/   seeded RNG, deterministic map generator, collision world, stepPlayer()
  schemas/      zod schemas for every client->server payload
backend/src/
  server.js           Express (+/health) and Socket.IO, graceful shutdown
  auth/               guest sessions + private reconnect tokens (Supabase verifier plugs in in phase 7)
  networking/         RoomManager (lobbies/matchmaking/reconnect), socket handlers, rate limiter
  game/               GameRoom (authoritative simulation), GameLoop (fixed 20 Hz), Player
frontend/src/
  core/               Game (loop), Renderer, Camera, InputManager, AssetManager (spritesheets, recolouring), Effects
  core/art/           drawing with the sheets: atlas loader, people and vehicles, recolouring, ground
  core/MatchFx.js     what every moment of a match looks, sounds and feels like; core/fx/ has bosses, weather, particles
  core/audio/         the sound engine: mixer, files, the sound of a match, clicks of the interface
  assets/art/         the baked spritesheets (h = 2 px per world unit, l = 1.25 for phones) and their manifests
  assets/snd/         the baked sounds and music (MP3) and their list, snd.json
  multiplayer/        SocketClient, Interpolation, Prediction
  ui/                 MainMenu, Lobby, HUD, Settings, dom helpers
  entities/           client view-models
```

Phase 3–8 additions: `shared/gameConfig/{rules,buildings,weapons,zombies,waves,placement}.js` (all tunables, used
by both sides), `backend/src/game/{BuildingSystem,Combat,ZombieSystem,WaveManager,FlowField,ResourceManager}.js`
and `rules/{CoopRules,CompetitiveRules}.js` (mode logic is a strategy, not `if (mode)` in the room),
`backend/src/services/` (AccountService, MemoryRepo, SupabaseRepo, rewards), `supabase/migrations/`,
`frontend/src/{systems/ClientWorld,core/Effects,core/MatchFx,core/audio,auth,ui/*}`.
Zombies navigate with shared **flow fields** (one Dijkstra per goal, not per-zombie A*), snapshots are
interest-managed per player, and one-shot state (buildings, nodes, waves, effects) is sent as batched reliable events.

### Networking model
* Server ticks at **20 Hz**; the client renders at display rate (rAF).
* Clients send **intent only**: `{seq, mx, my, aim}` once per tick. The server validates it
  with zod, queues it, and simulates with the same `stepPlayer()` the client uses.
* The client **predicts** its own movement and **reconciles** against the `ack`ed sequence
  number in each snapshot; remote players are **interpolated** ~100 ms in the past.
* Dashes are part of the shared `stepPlayer()`, so they are predicted and replayed like walking.
  Your own shots and swings are also drawn at once on the client (same fire timing as the server); damage,
  crits, knockback and kills always come from the server.
* Snapshots are compact arrays, broadcast only to the room's Socket.IO channel.
* The world is never sent: both sides regenerate it from the match **seed**; a checksum in
  `match:init` lets the client detect any mismatch.

### Security measures in place
* Server-authoritative position; clients can't send positions, health, resources, etc.
  (unknown fields are rejected by strict schemas — covered by tests).
* **Anti speed-hack:** a per-player movement *budget* refills 1 command/tick (small burst cap),
  so flooding inputs cannot exceed the tick rate; excess is dropped. Duplicate / out-of-order
  sequence numbers are ignored. Per-socket token-bucket rate limits on every event.
* Room isolation (per-room channels), one room per player, only the leader can start/change mode.
* Room codes: 6 chars from a 32-symbol alphabet via `crypto.randomInt` (~10⁹ space);
  public listings expose only `{code, mode, players, capacity, leader}` — no ids/tokens.
* Reconnect tokens are 192-bit random, sent only to their owner. 16 KB socket payload cap.

## Roadmap / status

| Phase | Scope | Status |
|---|---|---|
| 1 | Architecture, Vite, Express+Socket.IO, 80×80 deterministic map, movement, camera, collisions | ✅ |
| 2 | Rooms, private codes, public matchmaking, ready/start, multi-client sync, reconnect | ✅ |
| 3 | Resources, building system, upgrades, shared pool | ✅ |
| 4 | Zombies + AI, weapons, combat, waves, bosses | ✅ |
| 5 | Co-op completion: downed/revive/respawn, results | ✅ |
| 6 | Competitive: separate bases, raiding, elimination | ✅ |
| 7 | Supabase auth, progression, friends, leaderboard, cosmetics | ✅ code + SQL tested · ⚠ not run against a hosted Supabase project |
| 8 | Audio, mobile controls, performance/load tests, deployment config | ✅ · ⚠ Docker image not built here (no daemon) |

## What is verified — and what is NOT

Verified by automated tests in this repo: everything listed under **Tests**.

**Not verified (be aware before relying on it):**
* **Supabase in production.** The SQL, RLS and reward rules are tested on PGlite (real Postgres semantics, stubbed
  `auth` schema/roles). `SupabaseRepo` is only tested against a fake client, and the browser sign-up/sign-in flow
  (`frontend/src/auth/AccountClient.js`) was never run against a real project. Expect to debug config
  (email confirmation, redirect URLs) when you connect one.
* **Docker image / Vercel deploy** were not executed here; the backend was smoke-tested with `node backend/src/server.js` (/health OK).
* Only **Chromium** (desktop + phone emulation) was tested — not real Safari/iOS or Android devices, and
  not real mobile networks. Touch controls are verified with emulated touch events. **Installing the app on a
  real Android phone or iPhone has not been tried**; the install button and iOS steps are tested with simulated
  browser events and user agents only.
* **Game balance** (wave difficulty, costs, competitive fairness) is reasonable but un-playtested by humans.
* Load was tested with 6 scripted clients in one room, not hundreds of rooms.

## Install as an app (PWA)

The game is an installable Progressive Web App (`frontend/public/manifest.webmanifest`, icons in
`frontend/public/icons/`, service worker generated at build time from `frontend/src/pwa/sw-template.js`).

* **Android (Chrome, Edge, Samsung Internet):** Settings → Application shows an **Install** button when the
  browser offers installation (`beforeinstallprompt`); otherwise it explains the browser-menu route.
* **iPhone / iPad (Safari):** there is no install API on iOS, so no button is faked. Settings → Application shows
  the steps: Share → **Add to Home Screen** → Add.
* **Already installed:** it says so ("You're playing the installed version").
* **Service worker:** caches the app shell (HTML, JS, CSS, fonts, icons) from the same origin; spritesheets, sounds and
  music are kept once they have been used.
  Pages are network-first (so deploys show up), hashed assets cache-first. The game server, Socket.IO and
  Supabase are never cached. Without a connection the menu still opens and says that multiplayer needs internet.
  A new version shows a "Reload" toast instead of swapping code during a match. It only registers on HTTPS
  production builds, never in `npm run dev`.

## Accounts, progression and cosmetics (phase 7)

* Guests can always play every mode. Signed-in players (Supabase Auth) additionally get: level/XP/coins, lifetime
  stats, match history, friends (request/accept/online presence), a leaderboard and **cosmetics unlocked by level**
  (purely visual; the equipped colour is used for your character). Nothing is pay-to-win.
* **Rewards are server-trusted:** the game server computes results from its own simulation and calls the
  `apply_match_result` SQL function with the **service-role key**; that function is not executable by browsers,
  is idempotent per (match, player) and caps XP per match. Clients have no event that can submit stats.
* Setup: create a Supabase project, run `supabase/migrations/0001_init.sql`, set `SUPABASE_URL` +
  `SUPABASE_SERVICE_ROLE_KEY` on the **backend** and `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` on the **frontend**.
  Without them the Account/Friends/Leaderboard/Stats buttons explain that accounts are not enabled.
* **Guest levels:** without an account, XP is kept on the device in a token signed by the game server
  (HMAC with `PROGRESS_SECRET`). Set `PROGRESS_SECRET` to a long random value on the backend so guest levels survive
  server restarts; if it is missing the server makes a random one at boot (and warns).

## Art
Everything on the map is a small 3D model written in Python (`art/`), rendered with ink outlines and packed into WebP
spritesheets in two resolutions. The game loads a sheet the first time it needs it; survivors are baked in neutral grey and
coloured in the browser (`core/art/dye.js`), so outfits, skins and team colours cost no extra files.

To change something: edit the model (`people.py`, `zombies.py`, `bosses.py`, `buildings.py`, `world.py`, `fx.py`, …), then
```
pip install "bpy==4.5.*" numpy scipy pillow fonttools openexr   # Python 3.11
cd art
ART_OUT=/tmp/art python bake.py z_walker_0 b_struct        # render the sheets that changed
python pack.py /tmp/art ../frontend/src/assets/art z_walker_0 b_struct
```
The names of the sheets are the file names in `frontend/src/assets/art/h`. Explosions, smoke, fire, ice and the other
effects are painted without Blender: `python fx.py /tmp/art fx_boom fx_smoke`, then pack them the same way.

## Sound and music
All 170 sounds and the six music tracks are original and written in Python (`sound/`): the sounds are synthesised, the
music is a score played by recorded instruments. They are baked into MP3 packs with a list (`snd.json`) that says where each
sound is and how loud it plays. In the browser (`core/audio/`):

* sounds have a place in the world: quieter, duller and further to one side the further away they are;
* every group (guns, zombies, footsteps …) has a limited number of voices, so a big fight stays clear and cheap;
* the music follows the match: calm while you build, a battle track whose second layer fades in with the danger, tracks for
  bosses and for player-against-player, and jingles that hand over to the next track exactly on their last beat.

The instruments are two public-domain (CC0 1.0) libraries by Versilian Studios, [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE)
and [VCSL](https://github.com/sgossner/VCSL). To change something, edit `sfx_*.py` or `music.py`, then
```
pip install numpy scipy numba soundfile   # and ffmpeg
git clone https://github.com/sgossner/VSCO-2-CE ~/snd-lib/vsco-2-ce && git clone https://github.com/sgossner/VCSL ~/snd-lib/vcsl
cd sound
SND_LIB=~/snd-lib python bake.py ../frontend/src/assets/snd sfx     # seconds; `music` instead of `sfx` takes a few minutes
```

## Known limitations
* The art is modelled in Blender's Python module and baked into spritesheets, and the sound is written in Python and baked into MP3s (see *Art* and *Sound and music* above); there are no hand-painted or hand-recorded sources.
* The free Render server sleeps when idle; the menu wakes it on page load and waits for it.
* Rooms and sessions live in server memory (single instance); a restart drops all matches.
* Players don't collide with each other; no profanity filter; no chat; no in-game shop for real money (by design).
* Anti-cheat is the server-authoritative model plus rate limiting/validation; there is no client integrity check.
* Hosted reconnection resumes an active match, but account sign-in tokens are not refreshed mid-session.

## Deployment

**Frontend (Vercel):** import the repo, root directory = repo root (see `vercel.json`),
set `VITE_BACKEND_URL=https://<your-backend>`.

**Backend (any host with a persistent Node process and WebSocket support — Fly.io, Render, Railway (see `railway.json`),
Railway, a VPS):** run `node backend/src/server.js` or use `backend/Dockerfile`
(build context = repo root). Set `CORS_ORIGINS` to your frontend origin(s). Health check:
`GET /health`. It shuts down gracefully on SIGTERM/SIGINT. Because room state is in memory,
run a **single instance** (or sticky routing per room code) until a shared store is added.

Never put `SUPABASE_SERVICE_ROLE_KEY` in the frontend or in a `VITE_*` variable.

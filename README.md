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
Open <http://localhost:5173>, log in (or play as a guest with just a name), pick a mode and press **PLAY** (quick match), or
create a private room and share the code / invite link (the client talks to `<current host>:3001`
unless `VITE_BACKEND_URL` is set, so LAN / phone testing works with `--host`).

## How to play

Gather, build, survive: chop trees, mine rocks and ore, search houses, crates and car wrecks, wall up your base before the
next wave and shoot whatever gets through. After five waves a **helicopter** comes: get in and you have won. New players are
offered a **training match** of about two minutes (walk, chop, mine, build a turret, survive a small wave); it can be skipped,
and the button next to PLAY starts it again.

* **Modes:** **Co-op** (1–6, one shared base; downed friends can be revived), **Homes** (1–6, everyone guards their own house
  and crystal), **Versus** (2–6, last base standing), **Brawl** (2–8, fight everyone and the zombies, most points wins) and
  **Bomb** (2–10, no zombies, attackers against defenders).
* **Bots** are optional: *With bots* in the menu, or the bots row in the lobby, fills empty places in every mode. The leader picks
  how many and how good they are. They play by the players' rules, give less XP and never join **Ranked**.
* **Six maps, from easy to nightmare.** Your level opens them, and every one is harder than the one before (more and tougher
  zombies) and gives more XP. Each has its own layout, art, weather, music and special zombie. The room's leader chooses, or it is a
  surprise; friends of the leader may come along whatever their level is.

  | Map | Opens at | How hard | XP | What waits there |
  |---|---|---|---|---|
  | *Green Forest* | level 1 | Easy | | woods and small towns |
  | *Frozen North* | level 3 | Normal | +10% | Frostbiters chill you |
  | *Dead Desert* | level 6 | Hard | +20% | Burrowers dig under your walls |
  | *Ruined City* | level 10 | Very hard | +35% | Hazmats leave poison gas |
  | *Rotten Swamp* | level 15 | Extreme | +50% | black water slows you down, and the Drowned get up again |
  | *Burning Lands* | level 20 | Nightmare | double, and double coins | lakes of lava, and Cinders that set you on fire (dash to put it out) |
* **Waves** are endless and grow: new kinds of zombies join until wave 15, hordes come from one side from wave 7, a boss
  every 5th wave and a big one with its own attack every 10th. Before every wave there is a free minute to loot, farm and
  build (it is over as soon as everybody has tapped **Start now**); the HUD, the minimap and arrows show where the next wave
  comes from.
  In Co-op and Homes the waves are a little easier than in Versus (`ease` in `shared/gameConfig/rules.js`), and during the
  break everybody's health and the crystal slowly recover.
  Waves you have cleared can be the start of the next match: with three minutes to build, and materials.
* **The helicopter** (Co-op and Homes): once five waves have been cleared in a match it flies in, lands in a far corner of the
  map and waits there until the end. Whoever gets in (hold **Use** beside it) is rescued and has won: a quarter more XP, 20
  extra rank points in Ranked, more coins and a win on the profile. The others play on, or go too; it waits for them, and whoever is
  out can watch. A wide belt of poison gas lies around the landing place, so nobody gets there on foot: it takes a motorcycle or a
  car from the Crafting Station. The small map shows where it stands, and on a ride an arrow leads the way
  (`shared/gameConfig/helicopter.js`, `backend/src/game/Helicopter.js`).
* **Big maps:** Co-op, Homes and Versus are played on 480×480 tiles, ten times the land of Brawl, Bomb and the training match
  (150×150). The middle is the same as on the small map, so the waves play the same; around it lie towns, mines, farms and
  scrapyards (`shared/gameConfig/bigMap.js`). Making such a map is a lot of work for a small server, so while others are playing it
  is done in small pieces between the ticks of their matches, and the lobby says *STARTING…* meanwhile
  (`shared/gameConfig/steps.js`, `backend/src/game/Pieces.js`).
* **Infection:** a bite can turn you into a zombie; an antidote heals it in time.
* **18 buildings:** walls, gates, traps, landmines, turrets, frost tower, generator, storage, crafting and repair stations.
  The **build assist** knows a good base (`shared/gameConfig/basePlan.js`, the computer players build the same one): it shows where
  walls, gates, traps and guns belong, the build button puts one after the other there, and a tap near a good tile hits it. What
  you have just built can be taken back for all it has cost. It can be switched off, like the two aim assists (Attack button,
  skill bomb): *Settings → Controls*, or in the pause menu.
  Free placement on a grid with a green/red preview, three levels, repair, demolish (half the cost back).
* **15 weapons and tools**, bought at a crafting station or found in houses and car wrecks (of 100 guns there, 50 are SMGs, 30 shotguns,
  15 assault rifles, 3 rocket launchers and 2 flamethrowers); knockback, critical hits, kill combos and a **dash** with a moment of
  invulnerability. Your own shots and swings show at once; the server decides every hit.
  Next to a crafting station every gun can get up to three **stars** for the rest of the match: more damage, then a bigger magazine
  and faster reloading, then a trick of its own (`shared/gameConfig/gunStars.js`). The level of the station says how many it can
  give. Players take no extra damage, a gun keeps its stars in a trade, and Bomb Defusal has none.
* **Levels:** zombies, cleared waves, building, gathering and helping friends give XP, and a part of every zombie goes to the
  whole team, so all ways to play are worth about the same (`shared/gameConfig/xp.js`). A boss pays the whole team in full;
  whoever brings it down gets the boss kill and a quarter more, the others a boss assist. Every level up to 30 adds a little
  health and damage from the first second of a match (for your turrets and traps, too). Every level up to 100 gives coins and
  something to collect (a look, an emote, a pet you can buy) or the classes; the level button in the menu shows all of them
  (`shared/gameConfig/levels.js`). Where players fight each other, and in Ranked, the level alone adds no health or damage.
* **Skill tree:** every level from 2 to 30 gives a point for it, to spend in the menu or in the middle of a match. The first part
  is the same for everybody (fight, survive, loot). From level 5 every class has two paths, each with one big skill at its end,
  and the first point in one closes the other. One pool of points for all classes; a reset costs 100 coins. Skills count in every
  mode but Bomb Defusal, Ranked too (`shared/gameConfig/skills.js`).
* **Classes** (from level 5): Medic, Engineer, Tank, Soldier or Demolisher. Each has something that is always on and a special move
  with its own button. Pick one in the menu or the lobby before a match. They count in every mode but Bomb Defusal, Ranked too
  (`shared/gameConfig/classes.js`).
* **Ranked** (with an account, always public): no bots, your level adds no health or damage, and pets only keep you company. In Co-op
  and Homes the wave you reach gives or takes points (the higher your rank, the further you have to get), elsewhere your place does.
  Leaving early costs 30 points, but waves you have cleared count, and so does your place once you are knocked out in Versus
  (`shared/gameConfig/ranks.js`).
* **Pets:** a dog or a drone follows you, fetches the loot zombies leave behind and bites (or zaps) one of them now and then. All pets
  are equally strong and leave players alone. None is free: the first ones can be bought with coins from level 3, others need a higher
  level (or are a reward). Whoever had pets before they were sold keeps them.
* **Vehicles:** cars (a driver and three shooters) and motorcycles (two).
* **Trading** (Co-op and Homes): stand next to a teammate, ask, and swap materials, ammo, antidotes and weapons. Both see both halves
  of the deal and may change either; it happens when both have said yes to exactly the same one, and the server moves the things
  (`shared/gameConfig/trade.js`, `backend/src/game/Trades.js`). Bots make fair deals.
* **Emotes and dances:** 39 of them, with a small button (or C) in every match. Whoever dances the same one moves in step, to music of its
  own that everybody nearby hears. A gesture ends by itself, a dance when you do something else (`shared/gameConfig/emotes.js`).
* **Your character:** gender, one of nine skin tones, twelve hairdos and twelve hair colours, all free. Everybody starts with one made
  up by chance; change it under *Customize → You*.
* **Looks** (hats, shirts, weapon skins, trails, coloured names), pets and emotes are earned: by level, by the best wave cleared, with
  coins, and on the monthly **season** track of 50 steps, which every match and challenge moves along. The rank in Ranked starts over each
  month, with coins for the rank reached. Looks never change how you play, and nothing costs real money.
* **Together:** friends you can see online and invite into your lobby (or send anybody a link), clans with their own chat and leaderboard, quick phrases, emojis and typed chat in a match
  (with a word filter, also for names), daily and weekly challenges, and events on the weekend and on some weekdays.
* **Fair play:** everybody says yes to the rules once (`frontend/public/rules.html`). A tap on somebody's name reports or blocks them
  (in a match: *Menu → Players*). See *Reports and blocking* below.
* **The match screen** is small and see-through. *Settings → Graphics → HUD transparency* goes from solid plates to only icons and
  texts; in a match the windows step aside while the slider moves, so you see what it does.
* **Versions log:** what every version of the game brought. The megaphone in the menu leads to it and says NEW after an update, until
  you have looked; it is also in *Settings → App* and behind the version number on the login screen. The list is
  `frontend/src/versions.js`. Every update gets a new number in both `package.json` and `frontend/package.json`, and an entry
  there (a test makes sure that the number has one); a small correction right after an update stays under its number.

| | PC | Mobile |
|---|---|---|
| Move / aim | WASD / mouse | joystick bottom-left (fixed or floating, Settings → Controls) / right-half drag |
| Attack | hold left mouse or Space | **Attack** button: hold to fire with aim assist (it can be switched off), or drag it to aim like a second stick |
| Weapons / tools | 1–9 and 0, bag (I / Tab) | hotbar, **Bag** button |
| Quick chat | T | chat button (top right) |
| Reload / Use | R / E | **Reload** / **Use** (hold to revive) |
| Dash | Shift | **Dash** button (blue, next to Attack) |
| Special move of your class | F | gold button next to Attack |
| Throw the skill bomb | hold F: you see where it lands; let go to throw; right-click cancels | tap: the aim assist finds the best spot; pull the button: you aim; back to its middle: nothing is thrown |
| Build | B, then click or draw a row; Space builds where it glows (hold it for more); 1–9 and 0 pick, R turns a gate, Z undo, H repairs all around you; B, Esc or right-click when done | **Build**, then hold the big green button, or tap the map, or draw a row on it; **Undo**, **Turn**, **Repair**; **Done** |
| Inspect building | right-click | tap it |
| Start the wave now | G | **Start now** in the wave panel |
| Menu | Esc | Menu button (top right) |

## Tests

```bash
npm test            # unit + Socket.IO integration + SQL tests   (400+ tests)
npm run test:e2e    # real Chromium (Playwright) against the real server
npm run build       # production frontend build
```
* `shared`: deterministic maps and seeds for every world, small and big (with a way to every corner), collisions, movement.
* `backend`: lobbies/matchmaking/reconnect, authoritative simulation (gathering, building rules, upgrades,
  weapons, turrets, traps, zombies + flow-field navigation, exploders, bosses, waves, downed/revive/respawn,
  competitive PvP/raids/elimination), over-the-wire gameplay with 2+ clients, hostile-input rejection, rate limits,
  snapshot interest management, matches in every mode packed and written out side by side (every update has to be the same), a 6-player socket load test (tick rate ≥ 17 Hz, snapshots ≥ 15/s per client,
  junk spam survived), a CPU-time test, a match that starts while others are being played, bots in every mode, the training match, seasons (guests and accounts), what every level gives and pays, how strong it
  makes you and where it does not, XP for every way to play, pets and what they cost, classes, characters, emotes, trading (nothing
  is ever lost or doubled), invitations between friends, and that every wave comes to an end.
* SQL: the real migrations are executed in an in-process Postgres (**PGlite**): triggers, constraints, RLS
  (users can't write rewards/stats/inventory, can't read others' data, friend-request rules), the reward RPC
  (idempotent, capped, service-role only) and parity of the Node reward rules with the SQL.
* `frontend`: prediction/interpolation, client world mirror + placement preview parity, a sound and an effect for every
  message the server sends, what pets do on the screen, dances in step with their music, the player's side of a trade, pictures
  and sounds that come in over a line that breaks off, and the line to the server: one that dies without a word, the other way
  in, a server or an account service that does not answer.
* e2e: menu (no console errors/broken assets/overflow), START while somebody else plays, two browsers lobby→match→movement sync→refresh-resume,
  public matchmaking, **desktop gameplay** (HUD from server state, build via UI, inspect+upgrade, zombies, shooting
  and kills, weapon switch, inventory), **mobile** (iPhone viewport: buttons on screen, HUD fits, tap-to-place),
  **competitive** with two browsers (separate bases, core falls → results on both → back to lobby), and
  honest "accounts not configured" behaviour. No console errors / failed requests across all runs.
* e2e (PWA + mobile, on a real production build): manifest fields and every icon's real pixel size, service
  worker registration, the cache holds only same-origin app files (never Socket.IO/auth), the game still opens
  offline and says so, Settings → Application on desktop Chromium / iPhone Safari UA / a simulated `beforeinstallprompt`;
  menu → lobby → match at 320×568, 360×640, 375×667, 390×844, 414×896, 430×932, 844×390 and 667×375 with no
  horizontal scroll and every HUD button on screen and ≥ 40 px; the pre-wave countdown ticks down in the wave panel.
* e2e (phone): rotating mid-match (portrait → landscape → portrait) re-lays out the HUD and canvas; the Effects,
  Shadows and joystick-sensitivity settings change the running game; an invite link opened in the home-screen app
  joins the right room; losing the connection mid-match shows "reconnecting" and resumes the same match; results,
  account, friends and leaderboard fit a 360×640 screen.
* e2e (match screen): with everything on it at once nothing lies over anything else, on phones both ways, a tablet and a PC; the
  transparency slider works in a match and is remembered; the chat closes again on a phone; in Ranked the menu says what leaving costs.
* e2e (the way in): a new player logs in before anything else, "Connecting to server…" and only then the menu; a server that sleeps,
  no internet, a wrong password, Google/Apple/Facebook there and back (with a stand-in for Supabase Auth, `tests/e2e/auth.helpers.js`),
  choosing a name, a guest whose level and coins move to the new account, signing out, deleting the account. Account binding: Google
  and the others added to an account and taken off again, a password for one that came from Google, and everything that can go wrong.
* e2e (opening, on a real production build): files that are missing for a moment or for good, as while an update goes live, a file or
  a style that never arrives, no internet, the installed app while the website says nothing, a line to the server that dies, a network
  without WebSockets, a line that breaks in a match, a server that lets nobody in, and an account service that was away.
* e2e (helicopter): alone and with a friend, over the gas on a motorcycle, getting in, flying off, the scoreboard, watching the one
  who stayed, and the match that ends when everybody is out.
* e2e (friends): asking and accepting, an invitation that reaches a friend in the menu, one that waits until they open the game,
  the link without an account, and a leader who leaves the app for a while to send it.

## Architecture

```
shared/     code that MUST be identical on both sides
  constants/    tile size, tick rate, player stats, mode rules
  gameConfig/   all rules and numbers (buildings, weapons, zombies, waves, maps, bots, XP, levels, classes, pets, seasons, looks, emotes, trading …), seeded RNG,
                deterministic map generator, collision world, stepPlayer()
  schemas/      zod schemas for every client->server payload
  net/          a match on the wire: only what has changed (packing.js)
backend/src/
  server.js           Express (+/health) and Socket.IO, graceful shutdown
  auth/               guest sessions + private reconnect tokens, Supabase sign-in
  networking/         RoomManager (lobbies/matchmaking/reconnect), socket handlers, rate limiter
  game/               GameRoom (authoritative simulation), GameLoop (fixed 20 Hz), Player, zombies, buildings, special moves, the helicopter, pets, emotes, trades …
  game/bots/          computer players; game/rules/ what is different in each mode
  services/           accounts, seasons, rewards, database access
frontend/src/
  core/               Game (loop), Renderer, Camera, InputManager, AssetManager (spritesheets, recolouring), Effects
  core/art/           drawing with the sheets: atlas loader, people and vehicles, recolouring, ground
  core/Heli.js        the helicopter: how it flies in, waits and takes you away, and the gas around it
  core/Companions.js  pets and the loot they fetch; core/Stays.js: healing circles and mini turrets; core/Emotes.js, core/Trading.js
  core/MatchFx.js     what every moment of a match looks, sounds and feels like; core/fx/ has bosses, weather, particles
  core/audio/         the sound engine: mixer, files, the sound of a match, clicks of the interface
  assets/art/         the baked spritesheets (h = 2 px per world unit, people 2.5; l = 1.25 for phones) and their manifests
  assets/snd/         the baked sounds and music (MP3) and their list, snd.json
  multiplayer/        SocketClient, Interpolation, Prediction
  ui/                 MainMenu, Lobby, HUD, Settings, dom helpers
  entities/           client view-models
```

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
* An update is a few compact arrays, and it is sent **packed** (`shared/net/packing.js`): the server remembers what it told
  a player last and only writes down what is different, one letter for everybody who just goes on the way they were going.
  What is told about a zombie, and what happened, is worked out once per step for the whole match.
  The page puts the whole update together again, number for number. If it ever loses the thread, it asks for a new start
  (`match:again`). A page from before that doesn't say `pack` when it connects gets everything written out.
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
| 1 | Architecture, Vite, Express+Socket.IO, deterministic map, movement, camera, collisions | ✅ |
| 2 | Rooms, private codes, public matchmaking, ready/start, multi-client sync, reconnect | ✅ |
| 3 | Resources, building system, upgrades, shared pool | ✅ |
| 4 | Zombies + AI, weapons, combat, waves, bosses | ✅ |
| 5 | Co-op completion: downed/revive/respawn, results | ✅ |
| 6 | Competitive: separate bases, raiding, elimination | ✅ |
| 7 | Supabase auth, progression, friends, leaderboard, cosmetics | ✅ |
| 8 | Audio, mobile controls, performance/load tests, deployment config | ✅ · ⚠ Docker image not built here (no daemon) |
| later | Homes, Brawl and Bomb, vehicles, infection, ranked, clans, challenges, events, coin shop, new art, effects, sound and music, bots, training, six maps that open level by level, much bigger maps with a helicopter to get away in, a login screen, seasons, pets, classes, levels that give something | ✅ |

## What is verified — and what is NOT

Verified by automated tests in this repo: everything listed under **Tests**.

**Not verified (be aware before relying on it):**
* **Docker image** was not built here; the live server runs `node backend/src/server.js`.
* **Signing in with Google, Apple and Facebook, and binding them to an account** was tested with a stand-in for their pages, not
  with the real ones. (Binding was also tried once against the real Supabase Auth, v2.200.0, with a stand-in for Facebook behind it.)
* Only **Chromium** (desktop + phone emulation) was tested — not real Safari/iOS or Android devices, and
  not real mobile networks. Touch controls are verified with emulated touch events. **Installing the app on a
  real Android phone or iPhone has not been tried**; the install button and iOS steps are tested with simulated
  browser events and user agents only.
* **Game balance** (wave difficulty, costs, competitive fairness) was tuned with bots, not with many human players.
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
  Pages are network-first (so deploys show up), hashed assets cache-first. If the website says nothing for five seconds or
  has only an error page, the game opens from the device. The game server, Socket.IO and
  Supabase are never cached. Without a connection the game still opens, says that it needs the internet, and goes on by itself
  as soon as it is back.
  A new version shows a "Reload" toast instead of swapping code during a match. It only registers on HTTPS
  production builds, never in `npm run dev`.

## Accounts, progression and cosmetics (phase 7)

* **The way in:** login screen → "Connecting to server…" → menu. Whoever was here before goes straight to the second step
  (`_arrive` and `enter` in `frontend/src/main.js`). A sleeping server, no internet or a server that doesn't answer are said there,
  with a button to try again. An invite link leads through the same steps into the friend's lobby.
* **Ways to log in:** Google, Apple, Facebook, e-mail and password, or as a guest with just a name. The game asks Supabase which
  ways are switched on and shows only those buttons, so switching one on needs no new version of the game: create the keys at the
  provider, enter them in the Supabase dashboard (Authentication → Sign In / Providers), with
  `https://<project>.supabase.co/auth/v1/callback` as the address to come back to, and put the address of the website into
  Authentication → URL Configuration.
* **From guest to account:** what a guest has earned (level, coins, looks, skills, season) moves to a new account once, on the
  server, from the signed progress token. An account that already has progress keeps its own.
* An account that comes from Google, Apple or Facebook chooses its player name on the first visit; the real name is never shown.
* **Account binding** (a button in the account window, `frontend/src/ui/Binding.js`) shows what the account is bound with and adds
  more: Google, Apple and Facebook (those that are switched on), and a password for an account that came from one of them. All of
  them lead to the same account. One of them can be taken off again as long as another one is left. For this **Allow manual
  linking** has to be on in Supabase (Authentication → Sign In / Providers); while it is off, the window says that it does not
  work right now. If the e-mail address is the same, Supabase joins the two by itself.
* **Delete my account** (in the account window) removes the account and everything that belongs to it. `frontend/public/privacy.html`
  says in plain words what is stored where.
* **Reports and blocking** (`backend/src/services/FairPlay.js`, `shared/gameConfig/fairPlay.js`, `frontend/src/ui/People.js`): whoever has not
  said yes to the rules cannot type. A report goes along with what the player typed in the last hour, straight from the server's memory, so
  nobody can make it up. Three players reporting somebody's chat within a day switch it off for a day. Reports are JSON files in a private
  storage bucket of the Supabase project (`reports`, made by the server itself) and are gone after 90 days; without Supabase they live in memory.
  Whom an account has blocked is in its inventory rows; a guest's list stays on the device and is sent along when they connect.
* **The owner of the game** gets a window with the reports (`frontend/src/ui/Owner.js`): set `OWNER_CODE` on the backend, sign in, tap the
  version in *Settings → App* five times and type the code. It works once and makes that account the owner. From then on: *Settings →
  Account → Reports*, with chat off for a week or for good, a new name, no more playing, and a way to take it back.
* Guests can always play every mode but Ranked. Signed-in players (Supabase Auth) additionally get: level/XP/coins, lifetime
  stats, match history, friends (request/accept/online presence), a leaderboard and **cosmetics unlocked by level**
  (purely visual; the equipped colour is used for your character). Nothing is pay-to-win.
* **Rewards are server-trusted:** the game server computes results from its own simulation and calls the
  `apply_match_result` SQL function with the **service-role key**; that function is not executable by browsers,
  is idempotent per (match, player) and caps XP per match (events, clan bonuses and challenges come on top of what you can earn
  by playing). Clients have no event that can submit stats.
* **Seasons** need no table of their own: the state travels in the signed progress token (guests) or in the account's inventory rows. The
  same goes for boss assists and for the level up to which somebody got the coins for their levels, so every level is paid once.
* Setup: create a Supabase project, run the files in `supabase/migrations/` in order, set `SUPABASE_URL` +
  `SUPABASE_SERVICE_ROLE_KEY` on the **backend** and `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` on the **frontend**.
  Without them the Account/Friends/Leaderboard/Stats buttons explain that accounts are not enabled.
* **Guest levels:** without an account, XP is kept on the device in a token signed by the game server
  (HMAC with `PROGRESS_SECRET`). Set `PROGRESS_SECRET` to a long random value on the backend so guest levels survive
  server restarts; if it is missing the server makes a random one at boot (and warns).

## Art
Everything on the map is a small 3D model written in Python (`art/`), rendered with ink outlines and packed into WebP
spritesheets in two resolutions. The game loads a sheet the first time it needs it; survivors are baked in neutral grey and
coloured in the browser (`core/art/dye.js`), so outfits, skins and team colours cost no extra files. On a phone people are small and what
you look at: they come from the big sheets while the world around them comes from the small ones, and are drawn 1.2 times as big as they are
(`BIG` in `core/art/looks.js`; what hits them is not).

To change something: edit the model (`people.py`, `emotes.py` (gestures and dances), `hats.py`, `pets.py`, `zombies.py`, `natives.py` (the special zombies of the maps), `bosses.py`,
`buildings.py`, `world.py`, `objects.py` (icons), …), then
```
pip install "bpy==4.5.*" numpy scipy pillow fonttools openexr   # Python 3.11
cd art
ART_OUT=/tmp/art python bake.py z_walker_0 b_struct        # render the sheets that changed
python pack.py /tmp/art ../frontend/src/assets/art z_walker_0 b_struct
```
The names of the sheets are the file names in `frontend/src/assets/art/h`. Explosions, smoke, fire, ice and the other
effects are painted without Blender: `python fx.py /tmp/art fx_boom fx_smoke`, then pack them the same way.

The other maps reuse the forest's recipes in other colours and add their own models: `themes.py` and `wilds.py` (how a map is dressed and what is
new in it) and `sheets_themes.py` (its sheets: `w_nature_snow`, `w_house0_city`, …). Ground textures are painted by `terrain_art.py`, small marks on the
ground by `paint.py`. A new map needs an entry in `shared/gameConfig/themes.js`, a layout in `mapGenerator.js` and a style in
`frontend/src/core/art/worlds.js`.

## Sound and music
All 202 sounds, the nine music tracks and the 14 tunes to dance to are original and written in Python (`sound/`): the sounds are
synthesised, the music is a score played by recorded instruments (and a few synthesisers in `dances.py`). They are baked into MP3 packs with a list (`snd.json`) that says where each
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
`sfx:pets`, `music:snow` or `dance:disco` bakes only that pack, track or tune. Every map has a small pack, a track and an ambience of its own, loaded when it is played.

## Known limitations
* The art is modelled in Blender's Python module and baked into spritesheets, and the sound is written in Python and baked into MP3s (see *Art* and *Sound and music* above); there are no hand-painted or hand-recorded sources.
* The free Render server sleeps when idle; the connect screen wakes it and waits for it. If nobody gets in, the page tries again by itself four times and then waits for a tap, so a page somebody forgot does not keep the server awake.
* Rooms and sessions live in server memory (single instance); a restart drops all matches.
* The word filter for names and chat is a simple list; the rest is up to reports, blocking and the owner of the game. A guest who may not play any more can start over with an empty device. No shop for real money (by design).
* Anti-cheat is the server-authoritative model plus rate limiting/validation; there is no client integrity check.

## Deployment

**Frontend (Vercel):** import the repo, root directory = repo root (see `vercel.json`),
set `VITE_BACKEND_URL=https://<your-backend>`.

**Backend (any host with a persistent Node process and WebSocket support — Fly.io, Render, Railway (see `railway.json`),
a VPS):** run `node backend/src/server.js` or use `backend/Dockerfile`
(build context = repo root). Set `CORS_ORIGINS` to your frontend origin(s). Health check:
`GET /health`. It shuts down gracefully on SIGTERM/SIGINT. Because room state is in memory,
run a **single instance** (or sticky routing per room code) until a shared store is added.

Never put `SUPABASE_SERVICE_ROLE_KEY` in the frontend or in a `VITE_*` variable.

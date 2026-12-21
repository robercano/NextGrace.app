# Architecture

How Next Grace (nextgrace.app, formerly Tarnished Ledger) is put together and how to extend it. Read this before touching the code; `ROADMAP.md` has the history and the open items, `README.md` the setup.

## In one paragraph

A static web app (no build step, plain scripts) reads an Elden Ring PC save (`ER0000.sl2`) **entirely in the browser** and renders a character sheet, inventory, smithing planner, progress tracker and an interactive map. An optional account (Steam OpenID) stores a per-character *summary* (never the save) in Cloudflare D1 so marks sync between devices, the community can propose map markers, and an "advisor" report is generated server-side with Claude. The backend is one Cloudflare Worker that serves the static files and routes `/api/*` to small handlers.

```
browser                                  Cloudflare Worker (worker/index.js)
┌──────────────────────────────┐         ┌──────────────────────────────────────┐
│ index.html  src/app.js       │  /api   │ functions/api/**  (Pages-Functions    │
│   ersave.js → parse .sl2     │ ──────▶ │   style handlers, D1 binding "DB")    │
│   rules.js  → game rules     │         │   auth (Steam OpenID) · characters    │
│   icons.js  → item pictures  │         │   marks · markers · advice · history  │
│   cloud.js  → account API    │         │   route · connections · advisor      │
│   drive.js  → save from Drive│         ├──────────────────────────────────────┤
│ map.html   (Leaflet, routes) │  /mcp   │ functions/mcp.js (MCP tools) behind   │
│ about.html  privacy.html     │ ◀────── │ functions/_oauth.js (OAuth 2.1 server)│
│ sw.js (offline shell)        │         └───────────────┬──────────────────────┘
└──────────────────────────────┘           ANTHROPIC_API_KEY │        R2 "ICONS": icons/*, gamedata/*
          ▲ data/*.json (items, flags, reqs, locations, map, places, progression, unobtainable)
          │ produced offline by tools/*.py, some via GitHub Actions workflows
   claude.ai (connector) ──▶ /mcp with a bearer token: reads characters, writes routes
```

## Front end

| File | Role |
|---|---|
| `index.html` | The sheet: onboarding, character picker, tabs (Status, Equipment, Build, Inventory, Smithing, Progress, Advisor), account sheet. All CSS is inline (game-menu look). Static strings carry `data-i18n`. |
| `src/ersave.js` | Save parser (`ERSave.parse(ArrayBuffer)` → `{steamId, chars[]}`) and `ERSave.enrich(char, DB)` which resolves item ids to names/categories and builds `equipped`, `inventory`, `storage`, `spells`, `quick`, `pouch`. Also `makeFlagReader` for event flags. Read-only; works in Node too (used by tools). The save layout is documented in `ROADMAP.md`. |
| `src/pipeline.js` | `Pipeline.create({DB, FLAGS, REQS, UNOBT, PICKUPS, QUESTS, lang})` → `prep(save)` (enrich, event flags → `c.progress`, `c.gone`, `c.quests`, then drops the flags) and `publish(root)` (the `TL_*` helpers `Cloud.summarize` reads). No DOM: the desktop companion runs it in Node. |
| `src/rules.js` | Game knowledge as pure functions: level cost, soft caps, equipment stat bonuses, "can I use this" (`canUse`), equip load, smithing-stone costs, spirit-ash levels, rune values. Each block says where its numbers come from. **If a number on screen looks wrong, start here.** |
| `src/icons.js` | Item pictures: site icons (`icons/index.json`) plus a user-imported pack (IndexedDB). `Icons.find(item)` tries several keys (id, name slug, without affinity/level…); add a candidate there if a new naming scheme appears. |
| `src/app.js` | All UI of the sheet. `main(DB, FLAGS, REQS)` is called once the data files are loaded. Organised by tab (see the index comment at the top). State: `SAVE` (parsed file), `CUR` (character on screen), `TAB`. |
| `src/shell.js`, `src/shell.css` | The header both pages share, as one component: `Shell.mount({current, openFile, onPick, onAccount})` renders title + Steam account + menu button + the Sheet/Map row into `<div id="shell">` and appends the drawer (characters, save, language, legal) to the body; `Shell.setChars`, `Shell.setUser`, `Shell.showSaveItems`. Tokens come from each page's `:root`. |
| `src/i18n.js` | `T("Spanish text", …args)` returns the English translation when the language is `en`; the Spanish string is the key. `I18N.apply()` translates static markup. See *Adding a string*. Also the shared search: `I18N.matcher(q)(...texts)` is true when every typed word appears in the texts, any order, case and accents ignored (every search box uses it). |
| `src/glossary.js` | The "i" tips: `{ w: wiki page, es, en }` per key, used by `kvr(label, value, sub, key)` in `app.js`. |
| `src/drive.js` (Google Drive: picker + token in the browser, `check`/`download` of the picked file; `app.js` keeps the sync loop and the sheet, gated by `DRIVE_BETA`), `src/marks.js` | Manual progress marks per character in `localStorage` (`Marks.toggle/has/all/export/import`). Synced by `cloud.js` when logged in. |
| `src/cloud.js` | Thin client for `/api/*`: `Cloud.init/user/login/logout`, `pushCharacters` (builds the **summary** with `Cloud.summarize`), `syncMarks`, `markers/proposeMarker`, `advice/adviceRefresh` (streams), `history`, `deleteAccount`. Everything works without a session; this only adds sync. |
| `map.html` | Interactive map (Leaflet over the map backgrounds: a tile pyramid rebuilt from the game, `icons/map/tiles/<rev>/<layer>/<z>/<x>/<y>.webp` listed by `icons/map/tiles/manifest.json` (`tools/game/stitch_maptiles.py` + `tile_map.py`; tiles follow Leaflet's CRS.Simple pixel grid, so rows are negative), or the single low-resolution image per layer in `icons/map/` when there is no manifest). Reads the last parsed save from `localStorage` (`tl.last`, `tl.cur`); signed in, it first downloads the account's newer sheet (`Cloud.freshSheets`) into `tl.last`, so it works on a device that never opened the sheet page. Shows graces/bosses/places/missing items, community markers and the user's own. Filters live in the URL hash (`#l=boss&t=main&s=todo`, `#focus=<name>` (a boss wins over a place/grace of the same name; graces and bosses from the progress list open with region and state; the popup title links to the wiki), `#item=<id>` (a unique item at its pickups_pos.json spot), `#pin=x,y,Layer_X&name=…&npc=<slug>` for an exact spot from the guide's NPC pages). Mobile (≤700 px, `body.mob`, `applyLayout`): the top bar keeps search, "Filtros (n)" and 📍; the controls are moved (not copied) into the bottom sheet `#filtSheet` and back on resize (`moves`): each layer chip becomes a switch row in `#layerList` followed by its own options (`#bossSel`, `#placeTypes`, `#missTypes`, `#questBar`), region and state are segmented buttons that drive the hidden `#layerSel`/`#stateSel` (`syncSheet`, called from `render`), the legend goes into a `<details>`; "+ Añadir" is the floating `#addFab`; a user drag or pinch hides header and controls (`body.imm`, `setImm` pans by the header's height so the map stays still) until `#ctlBtn`. |
| `about.html`, `privacy.html` | Credits/licences/legal and the privacy policy. Contact address in `src/site.js`. |
| `guide.html` | Own guide: search over every item and a page per item (`#id=`: official text from `gamedata/itemtext_<lang>.json`, facts from `gamedata/itemguide.json`, where-to-get-it text: our own from `data/obtain.json` (CC BY-SA 4.0, es/en, `status: ok` public, drafts only in draft mode: admins only, header button "✎ Borradores"; the wiki's text then folds underneath) or else the wiki's, have/missing from `tl.last`), shop and NPC pages (`#npc=<slug>`, from `gamedata/npcguide.json`: map spots, stock with price/currency/condition, the Twin Maiden Husks' Bell Bearing stock and what unlocks each of their rows, gifts, quest link, a short own note for pages with no placed NPC such as Melina or the Wandering Mausoleum; item pages list who sells or gives the item), own pages from `data/pages.json` (own text, CC BY-SA 4.0, es/en, drafts only in draft mode: who/steps/tips/warn on NPC pages, boss pages `#boss=<flags.json id>` and place pages `#place=<places.json name>` built from `data/flags.json`, `data/places.json`, `gamedata/graces_pos.json` and `bosses_pos.json`: map pin with `map.html#pin=…&boss=|place=`, nearest graces, a place's graces/bosses/NPCs, items tied to a boss or a place) and lore summaries (`#lore=<slug>`) from `data/lore.json` (own text, CC BY-SA 4.0; `status: ok` public, drafts only in draft mode: admins only, header button "✎ Borradores"). |
| `src/build.js` | Build planner logic (pure): `Build.affinities` (the affinities a weapon has a param row for), `Build.optimize` (spends N levels: minimum Vigor, then the weapon's requirements, then greedy on AR per point with a look-ahead of up to 10 points), `Build.compareAffinities`, `Build.WHETBLADE`, `Build.loadArmor`/`Build.armorStats` (gamedata/armor.json: weight, poise, negation multiplied like the game, resistances). The "Build" tab (`renderBuild` in `app.js`) draws it: weapon (owned or any), affinity, upgrade level, one/two hands, +/− per attribute, AR now vs planned, the AR of every affinity, armor and talismans (planned gear goes through `statBonuses`/`equipLoad` on a stand-in character, `bldChar`), and what is missing (weapon, whetblade, stones, runes, armor, talismans, pouches) with its location text and a map link (`data/places.json` item → place). State per character in `localStorage` `tl.build.<charKey>`. |
| `src/quests.js` | NPC quest tracker: `Quests.evaluate(quests.json, {flag, boss, item})` → steps done / next per NPC (called in `prep` while the flags are in memory, stored in `c.quests`), `Quests.summarize` → the `quests` field of the summary. The steps (milestones, es/en texts, conditions) live in `nextgrace-assets/gamedata/quests.json`, served as `/gamedata/quests.json`; the Progress tab shows them in the "Misiones de NPC" pane ("Ahora mismo" ordered by `Quests.urgency`, compact rows, filters by `Quests.status`) and `map.html` pins every step with an `at` (resolved like a route stop) in the "Misiones" layer, coloured by state (next / pending / done / failed or missed) and filtered by the state selector; a quest selector (`#questSel`, hash `m=<id>`, linked from each quest on the sheet) shows one quest with numbered steps, a dotted line in order and the steps without a place on that layer. Step fields: `when`, `miss` (optional condition: the step can no longer be done), `t`/`h` (es/en), `opt`, `choice`, `at`. A required step is implied done ("✓*") when a later required step is done, and "missed" (`missed` in the results, ✕ "ya no se puede", counts towards completion) when a later optional step is done or its `miss` holds; quest fields: `npc`, `dlc`, `guide`, `warn`, `fail`, `rewards` (`[{item, flag, step, lost, nofail, why}]`: the items the quest gives; a reward not owned and whose lot `flag` is unset is `lost` when the quest failed (unless `nofail`: a death drop the NPC still carries), its `step` was missed or its own `lost` condition holds → results `got`/`lost`, "Recompensas:" on the quest row, and `pipeline.js` adds the lost ones to `c.gone` with `Quests.lostWhy`). Locks and dependencies come from their own source of truth, `gamedata/quest_locks.json` (nextgrace-assets: one entry per fact with `kind` lock/dep/none, `status` game/community/rejected, `when` condition and `evidence`); `Quests.withLocks(quests, locks)` merges it (every lock's `when` joins the quest's `fail`, texts in `q.locks`; a failed result names the locks that hold in `why`, shown in red as "Motivo del fallo") where quests.json is loaded: `app.js`, `map.html`, `companion/nextgrace-sync.mjs`. `Quests.reconcile` re-derives results kept in `tl.last` against the current file. |
| `src/spoilers.js` | Spoiler-free mode: `Spoilers.on/set/onChange` (`localStorage` `tl.nospoil`; the switch is in the drawer, `src/shell.js`) and `Spoilers.fog(c, {graces, bosses})` → `seen(x, y, layer)`, true within `RADIUS` (600 map px) of a grace touched or a boss beaten on the same layer. `app.js` (`spoilFog`: Progress lists, with a region fallback for entries without a position; quest steps), `map.html` (pending pins, `#spoilBar`) and `guide.html` (lore and untouched boss/place pages behind "Mostrar", boss/place lists keep only what was touched) read it. Done things and counters are never hidden. With a session the switch also lives in the account (`users.nospoil`, `PATCH /api/me` through `Cloud.setPrefs`; `Cloud.init` → `Spoilers.adopt(user)`: the account wins, an account that never chose takes the browser's choice). |
| `functions/_spoilers.js` | The same fog on the Worker (`makeFog`/`loadFog`, positions from the bucket; keep `RADIUS` in step with `src/spoilers.js`) and `noSpoil(env, steamid)`. With the switch on, `buildContext` leaves out pending bosses/graces outside the fog, regions never visited, quests not started and progression zones not reached (counted), and starts with "# Modo sin spoilers ACTIVADO" (rule in `SYSTEM`; part of the report hash). The MCP filters `get_character`, `pending_bosses`, `pending_graces`, `missing_items` and `find_places`, says so in `initialize` and ends each answer with `MCP_NOTE`. |
| `sw.js` | Service worker: caches the app shell (network-first). **Bump `VERSION` on every change to a served file**, and add new files to `SHELL`. |

The sheet and the map share state only through `localStorage`: `tl.last` (slimmed parsed save, `Pipeline.slim`/`restore`; replaced by the account's newer sheet when there is one), `tl.cur` (selected slot), `tl.tab`, `tl.lang`, `tl.marks.*` (`tl.build.*` is the sheet's own build planner state).

### Data flow when a save is opened

`loadFile` → `ERSave.parse` → `prep` (`Pipeline.prep`: enrich, resolve event flags into `c.progress`) → `showSave`/`pick` → `renderChar` (which renders every tab) → `Cloud.pushCharacters` (summary to the account) → `autoAdvice` (starts a report if the stored one is stale).

## Back end (Cloudflare Worker)

`wrangler.toml` declares the Worker (`main = worker/index.js`), the static assets (`[assets]`, with `.assetsignore` excluding code and docs), the D1 binding `DB`, the R2 binding `ICONS` and the vars (`ADVISOR_MODE`). Secrets (`ANTHROPIC_API_KEY`, `STEAM_API_KEY`, `ADMIN_EMAIL`, `ADMIN_STEAMIDS` — the moderators' SteamID64s) are set in the dashboard. Pushes to `main` deploy automatically (Workers Builds).

`worker/index.js` maps routes to modules written in the Pages Functions style (`onRequestGet/Post/Put/Delete(context)` with `context.env`, `context.params`), so they could move back to Pages unchanged:

| Route | Module | What |
|---|---|---|
| `GET /api/health` | `health.js` | bindings check |
| `GET/DELETE /api/me` | `me.js` | current user + characters / delete account |
| `GET /api/auth/steam`, `/callback`, `POST /logout` | `auth/*` | Steam OpenID; session cookie `tl_session` (token hashed in `sessions`) |
| `PUT /api/characters` | `characters.js` | upsert summaries (+ a `history` snapshot per play session: an upload within 3 h of the last snapshot updates it). Session cookie, or a Bearer token with the `sync` scope (desktop companion) |
| `GET/PUT /api/marks/:char_key` | `marks/[char_key].js` | manual marks sync |
| `GET/POST /api/markers`, `DELETE /api/markers/:id`, `GET/POST /api/admin/markers` | `markers/*`, `admin/markers.js` | community markers with moderation (`pending/approved/rejected`); the author can delete their own in any status, `mine` flags them in the GET |
| `GET/POST /api/advice/:char_key` | `advice/[char_key].js` | advisor report: cached by hash(summary + lang + PROMPT_VERSION); POST streams ndjson (`{beat}`, `{progress}`, then `{advice}` or `{error}`); one job per character (`advice_jobs`, the queue: heartbeat `beat_at` every 10 s; an attempt silent for 40 s is dead — the Worker died with the browser that started it — and the cron `processQueue`, every minute via `scheduled()` in `worker/index.js`, resumes it with a new `run_id`, up to 3 attempts; only the owning attempt stores the report) |
| `GET /api/history/:char_key` | `history/[char_key].js` | snapshots for the session diary |
| `GET /api/sheets`, `GET/PUT /api/sheet/:char_key` | `sheets.js`, `sheet/[char_key].js` | the account's copy of each character sheet (`Pipeline.slim`, gzip JSON, D1 `sheets`, created lazily): uploaded by the sheet when a save is opened and by the desktop companion (sync token); other devices download it when its playtime is ahead of their `tl.last` (`Cloud.freshSheets`; `map.html` on load, then both pages through `Cloud.watchSheets`: on returning to the tab and while visible after 1 min, backing off to 5 min while nothing changes, one check shared by every tab via localStorage `tl.sheetsPoll` and the `storage` event on `tl.last`; an open sheet is re-painted in place by `refreshInPlace`, keeping tab, filters, open sections and scroll; the map swaps the character and re-renders without moving the view). An older playtime never replaces a newer row |

`GET/POST /api/advisor` and `GET/POST /api/admin/advisor` (`advisor.js`, `admin/advisor.js`) manage **advisor access** (below).

| `GET/PUT/PATCH/DELETE /api/route/:char_key` | `route/[char_key].js` + `_routes.js` | the character's route on the map: ordered stops matched by name against graces, bosses and places (`stopIndex`, `cleanStops`); written by the advisor (its report ends with a ```` ```route ```` block, split off by `splitRouteBlock`), by the user (map panel) or by an MCP client |
| `GET/PUT /api/profile/:char_key` | `profile/[char_key].js` + `_profile.js` | the character's player profile (`{tags, note}`: speedrun, completionist, no-hit, permadeath…; catalogue and the guidance per tag in `PROFILES`); read by `buildContext` (first section of the context) and part of the advice cache hash, so a change makes the report stale |
| `GET /api/advice/:char_key?ctx=1` | `advice/[char_key].js` | the advisor's context as text, no model call (the "ask an AI yourself" pane) |
| `GET /api/achievements?lang=` | `achievements.js` | the account's Elden Ring achievements from the Steam Web API (`GetPlayerAchievements` on every call, never stored; schema in the page language and in English + global unlock rates cached a day in the Cache API); `state` `private` when the profile's game details are hidden. `STEAM_MOCK` (tests) answers made-up data. The progress tab links pending ones to bosses through `data/achievements.json` (keyed by the English name) |
| `GET/POST /api/connections` | `connections.js` | OAuth grants of the account (list / revoke) |
| `GET /.well-known/oauth-*`, `POST /oauth/register`, `GET/POST /oauth/authorize`, `POST /oauth/token` | `_oauth.js` (routed in `worker/index.js`) | OAuth 2.1 server for MCP clients: PKCE S256 required, dynamic registration, consent page behind the Steam login (`/api/auth/steam?next=`), hashed access (1 day) + refresh (90 days, rotated) tokens, `MCP_BETA` gate |
| `PATCH /api/me` | `me.js` | account preferences: `{ nospoil }` (spoiler-free mode, read by the advisor and the MCP) |
| `POST /mcp` | `mcp.js` | MCP server (Streamable HTTP, JSON-RPC over POST, JSON responses): `list_characters`, `get_character` (= `buildContext`), `get_report`, `pending_bosses`, `pending_graces`, `owned_items` (what the character has, armor with weights), `missing_items`, `find_places` (names with/without a pin), `get_route`, `set_route`, `add_stop`, `mark_stop`, `clear_route` |
| `GET /icons/*`, `GET /gamedata/*.json` | `_icons.js` | R2 objects behind the edge cache (`x-source: edge|r2|assets`); `/gamedata/` skips the edge cache and is sent `cache-control: no-cache` (revalidated by etag every time: these files are replaced in place, and `sw.js` also fetches `/gamedata/` and `/data/` with `cache: "no-cache"`); under `/gamedata/` only `*_pos.json`, `ar.json`, `armor.json` (build planner), `equip.json`, `quests.json`, `quest_locks.json`, `itemtext_en|es.json` (official item name + description, loaded by the item detail in `app.js` and by `guide.html`) `itemguide.json` (shop prices, exact spots, NPC/event per item, for `guide.html`) and `npcguide.json` (shop and NPC pages of `guide.html`; `GAMEDATA_PUBLIC` in `worker/index.js`), anything else is a 404 even if it is in the bucket; `run_worker_first` in `wrangler.toml` must list both prefixes or the assets layer answers 404 first |

**Desktop companion** (`companion/nextgrace-sync.mjs`, Node 20+, no dependencies; served as a static file for download, instructions in `companion/README.md`): watches `%APPDATA%\EldenRing\<steamid>\ER0000.sl2`, and on each game save downloads the site's own scripts (`ersave`, `rules`, `ar`, `quests`, `marks`, `cloud`, `pipeline`) and data files, runs them in a `vm` context and `PUT`s the summaries with an OAuth token of scope `sync` (PKCE, loopback redirect `http://127.0.0.1:<port>/cb`; tokens in `%APPDATA%\NextGrace\companion.json`). `sync` is open to every account (not gated by `MCP_BETA`), can only upload characters, and `/mcp` refuses it. A browser-only watcher is not possible: Chrome's File System Access blocklist covers `%APPDATA%`. If a module or data file the companion loads is renamed, update `SCRIPTS` / `loadEngine` there and the `companion:` API test.

**Google Drive** (`src/drive.js`, gated by `DRIVE_BETA` in `app.js`): the browser itself downloads the save from the user's Drive (scope `drive.file` + Picker; public ids in `src/site.js`), polls `modifiedTime` every minute while open; the Worker is not involved.

`functions/_lib.js` has `handler` (error wrapper), `json/bad`, `getUser/requireUser`, cookies and hashing. The schema is in `db/schema.sql` (+ `db/migrations/`); `history` and `advice_jobs` are created lazily by the Worker. Cron: `[triggers]` in `wrangler.toml` (every minute) → `scheduled()` → advisor queue. A character belongs to the Steam account whose id is in the save (`char_key = <steamid>:<slot>`), so only that account can upload or read it.

### Advisor access (who may spend the Claude key)

Signing in with Steam is free, so a session alone must not be enough to spend the site's Anthropic key. `users.advisor` holds the state:

| state | meaning |
|---|---|
| `owner` | the Steam Web API (`IPlayerService/GetOwnedGames`, secret `STEAM_API_KEY`) says the account owns Elden Ring → enabled |
| `private` | the account's "game details" are not public, so Steam answers nothing → the tab explains how to make them public, with a re-check button and a manual request |
| `none` | public list without the game → same screen, different wording |
| `requested` / `manual` / `denied` | manual activation flow: the user leaves an e-mail (`users.contact`) and a note, a mail goes to `ADMIN_EMAIL` (binding `EMAIL`, Email Routing), moderators approve or deny from the account sheet |
| `unknown` / `unavailable` / `error` | not checked yet / no API key / Steam down → re-checked on the next `GET /api/advisor` |

`ADVISOR_MODE` (`wrangler.toml`): `closed` = only `manual` (and admins), the Steam result (`users.owns`) is just a hint for the moderator; `owners` = `owner` is enabled too. `advisorEnabled(user, env)` (`_lib.js`) is the single gate used by `/api/advice`; admins always pass. The check runs at login (`auth/callback.js`) and on demand (`functions/_steam.js`). On top of that, `advice/[char_key].js` bounds the cost: 1 h between reports per character, `DAILY_CAP` per user, `GLOBAL_DAILY_CAP` for everybody, `MAX_TOKENS`, and `characters.js` sanitizes the uploaded summary (array and string caps, 64 KB) so a fabricated character cannot inflate the prompt. Outside the code: a monthly spend limit in the Anthropic console and a Cloudflare rate-limiting rule on `/api/advice*` are the backstops.

## Data files (`data/`)

| File | Source | Regenerated by |
|---|---|---|
| `items.json` | item ids, names, categories, weights (from SaveForge's tables) + `loc` (where to find, from the wiki) | `tools/extract_db.py` (one-off), `tools/apply_locations.py` |
| `locations_es.json` | Spanish translation of every `loc` text, keyed by FNV-1a 32 of the English text; read through `I18N.loadLoc()` / `I18N.loc()` only when the site is in Spanish (map popups, sheet item detail and inventory, guide). A changed English text falls back to English | `tools/locations_es.py` (`--import es.tsv en.json`; no args = list untranslated) |
| `flags.json` | event-flag table (BST), graces (`ent`: BonfireWarpParam bonfireEntityId; the save's `lastGrace` is ent + 1000 → sheet row "Última gracia", map "¿Dónde estoy?" / `#here=1`, advisor), bosses, unique pickups, map regions, DLC blessings (`blessings`: per Scadutree Fragment / Revered Spirit Ash id, `[flag, count, nearest grace, how]`; picked ones → `progress.bless`, Progress tiles, map layer "Bendiciones" from `gamedata/blessings_pos.json`, MCP `missing_items`) | `tools/extract_flags.py` (one-off; graces' `ent` from `tools/game/graces_from_param.py --flags`, kept on rerun; a boss may carry `alt` flags, any one set = defeated; keeps the keys other scripts add); `blessings` from `tools/game/blessings_from_lots.py` |
| `reqs.json` | weapon/spell requirements, scaling, weight, type, skill, FP; since 2 Dec 2026 requirements and scaling come from the game (`gamedata/ar.json`, `Rules.reqOf`) when it loads, so this is the fallback and the source of weight/type/skill/FP | workflow `reqs` (`tools/fetch_reqs.py`) |
| `locations.json` | where-to-find texts per item name (persistent store; fills gaps, never deletes) | workflow `locations` (`tools/fetch_locations.py`), monthly + manual |
| `overrides/*.json` | manual corrections that always win over the wiki (`locations.json`, `reqs.json`); `map_anchors.json` (hand anchors for frames the wiki does not pin, e.g. the DLC, read by `tools/game/calibrate_map.py`), `map_frames.json` (frame overrides), `boss_places.json` (bosses without a wiki pin → place or grace to pin them at, `_regions` for region names that differ; read by `map.html` and `functions/_routes.js`) | by hand; applied by the same tools |
| `map.json`, `places.json` | wiki map markers; item → place links derived from the location texts | workflow `map` (`tools/fetch_map.py`), `tools/build_places.py` |
| `progression.json` | curated progression table for the advisor (zones, levels, stones, bell bearings) | by hand |
| (D1 `oauth_*`) | OAuth 2.1 server + MCP endpoint: `functions/_oauth.js` (register, authorize with Steam, token, bearer lookup, grants), `functions/mcp.js` (JSON-RPC, tools), routed in `worker/index.js` outside `/api` | — |
| (D1 `routes`) | per-character route: `functions/_routes.js` (name resolution, `splitRouteBlock` for the advisor), `api/route/[char_key].js`, drawn by `map.html` (`drawRoute`) | advisor / user / MCP |
| `unobtainable.json` | rules for items a playthrough can no longer obtain (`{boss}` closed after that boss, `{owns}` exclusive reward); the inventory's "No tengo" marks them (`computeGone` in `pipeline.js`; quest rewards lost by a failed quest come from `quests.json` `rewards` instead). `spent`: key items used up or handed to an NPC (quest hand-over flag, `{boss}`, `{item}`), counted as obtained (`computeSpent` → `c.spent`, summary `spentItems`) | by hand, only documented cases |
| `user_markers.json` | legacy static community markers | by hand (superseded by D1 `markers`) |

Everything taken from eldenring.wiki.gg is CC BY-SA 4.0 (see `about.html`). `tools/wikilib.py` is the shared MediaWiki client (rate-limited, batched, with title variants and wikitext helpers). Workflow logs are committed (`tools/*_log.txt`) because Actions logs are not readable from every environment.

## Recipes

**Add a user-visible string.** Write it in Spanish inside `T("…")` (or with `data-i18n="…"` on static markup, where the key is the Spanish text) and add the English to the `EN` table in `src/i18n.js`. Placeholders are `{0}`, `{1}`. Nothing else is needed; untranslated keys fall back to Spanish.

**Add a value to the Status tab.** In `renderChar` (`src/app.js`) add a `kvr(T("Label"), value, sub, "glossaryKey")`; add `glossaryKey` to `src/glossary.js` with `w` (wiki page), `es` and `en`.

**Add a game rule or fix a number.** `src/rules.js`. Keep functions pure (character/item in, numbers out) and note the source of the value in the comment above it.

**Add a tab.** A `<button class="tab" data-t="x">` in `#tabs` and a `<section class="screen" id="s-x">` in `index.html`; a `renderX(c)` in `app.js` called from `renderChar`; `showTab` already handles the switching and the URL hash.

**Add an API route.** A module in `functions/api/…` exporting `onRequestGet`/`onRequestPost`…, registered in `ROUTES` in `worker/index.js`; a method in `src/cloud.js`. Use `requireUser` and check ownership (`char_key` prefix = steamid) for anything per character. If it needs a table, add it to `db/schema.sql` and a migration under `db/migrations/`.

**Add a player-profile option.** An entry in `PROFILES` (`functions/_profile.js`: id, `es`/`en` labels, `g` = what it tells the model, in Spanish like the rest of the context) and bump `PROMPT_VERSION`. The UI lists whatever the API returns.

**Add something to the advisor's context.** `Cloud.summarize` (what the browser uploads) → `buildContext` in `functions/api/advice/[char_key].js` (what the model sees) → bump `PROMPT_VERSION` so cached reports are regenerated. Keys that stay in the inventory after use go in `KEY_USES` (same file: what they open and what it gives); the context then says whether that reward is already obtained, so the model doesn't read "still has the key" as "chest not opened".

**Refresh data from the wiki.** Actions → `reqs` / `locations` / `map` → *Run workflow* (with the repo private while it writes game art). To correct a single item, edit `data/overrides/*.json` and run `python tools/apply_locations.py` or `python tools/fetch_reqs.py --apply-only`.

**Add an MCP tool.** An entry in `TOOLS` (name, description for the model, `inputSchema`) and a function in `tools` in `functions/mcp.js`; throw `ToolError` for a message the model should read, call `needWrite(u)` for anything that changes data; add it to the `oauth + mcp` test.

**Place a route stop.** Names resolve through `stopIndex` (server) and `findPlace` (map): a place with its own coordinates, a game-placed grace (`gamedata/graces_pos.json`) or, unpinned, any grace/boss name. Region names never pin (the label would sit in a lake).

**Ship a change.** Bump `VERSION` in `sw.js` if a served file changed, run `tests/run.sh` (or let the `tests` workflow do it), commit (Spanish commit messages are the convention so far), push to `main`; Workers Builds deploys — check the deployment, a build error leaves the previous version live (the `check` workflow imports every module to catch syntax errors first).

## Local development

```
npx wrangler d1 execute DB --local --file db/schema.sql
npx wrangler dev --port 8791 --var ADVICE_MOCK:1      # ADVICE_MOCK returns the prompt context instead of calling Claude
```
`tests/run.sh` does all of this (local D1 + R2, seeded accounts, mock advisor) and runs the suite; `tests/README.md` explains the accounts and the browser tests. By hand: insert a row in the local `users` table and one in `sessions` with `id = sha256(<cookie value>)`, then send `tl_session=<cookie value>`. Test saves live outside the repo (`*.sl2` is git-ignored). A quick smoke test is to open the sheet with Playwright, load a save, click through every tab in `?lang=es` and `?lang=en` and check for page errors.

## Things to know before going public

- `icons/` and `icons/map/` are FromSoftware art: never in the repo (purged from its history on 2026-11-03; `.gitignore` and the `guard` workflow keep it out). The pack lives in the private repo `nextgrace-assets`, which syncs to R2. With the `ICONS` R2 binding (`wrangler.toml`, `run_worker_first = ["/icons/*"]`) the Worker serves `/icons/*` from the bucket (`functions/_icons.js`: edge cache first, then the bucket, then the static files — `x-source: edge|r2|assets`; index built from the listing); moderators upload the pack extracted from the game from the account sheet (`PUT /api/admin/icons/<name>`), see `tools/EXTRACT.md`.
- Nothing in the save is uploaded; `Cloud.summarize` is the complete list of what leaves the browser.
- Licences and attributions are in `about.html` and `README.md`; the privacy policy in `privacy.html`; the contact address in `src/site.js`.

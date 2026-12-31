# Game data extraction (graces, items, equipment numbers)

**Shortcut (no Smithbox):** `tools/game/params_from_regulation.py` reads `regulation.bin` straight from the game folder and
writes the same CSVs Smithbox would export (`pip install soulstruct cryptography`, plus `pip install pyooz` outside Windows).
**Python 3.13** is the version to use: soulstruct ≥ 2.4 needs ≥ 3.13 (on 3.11/3.12 pip silently falls back to 2.3.2, whose wheel lacks
`ds1-common.emedf.json` and fails on import), and on 3.14+ `zstandard` may have no prebuilt wheel yet (pip then asks for MSVC).
A virtual environment in the repo works well: `py -3.13 -m venv .venv`, `.venv\Scripts\Activate.ps1` (`.venv/` is git-ignored).
Check with `python -m pip show soulstruct` (2.4 or later):

    python tools/game/params_from_regulation.py "…/ELDEN RING/Game/regulation.bin" /some/work/dir
    python tools/game/graces_from_param.py /some/work/dir/BonfireWarpParam.csv /some/work/dir/WorldMapLegacyConvParam.csv
    python tools/game/calibrate_map.py
    python tools/game/equip_from_params.py /some/work/dir

Only the world objects (section 2) still need the unpacked game (the MSB files live inside Data1.bdt).
Frames the wiki map does not anchor (the DLC inset, for now) can carry a hand-made transform in `data/overrides/map_frames.json`;
graces in an uncalibrated frame whose name the wiki map pins (caves, catacombs, towers) take that pin as their entrance.


The game's own files give what the wiki map lacks: the position of every site of grace and of every item lying in the world.
Everything runs on the PC that has the game unpacked with UXM (see `tools/EXTRACT.md`). Like the icons, what comes out of the
game stays out of the public repo: the scripts write to the private assets repo (`../nextgrace-assets/gamedata/`, or the folder
in `NEXTGRACE_ASSETS`), its `sync-r2` workflow uploads `gamedata/` to the bucket, and the Worker serves the calibrated `/gamedata/*_pos.json` (plus `ar.json`, `equip.json`; nothing else, see `GAMEDATA_PUBLIC`) from
there (`functions/_icons.js`). Only `data/overrides/map_anchors.json` (hand-made anchors) lives here.

## 1. Graces (10 minutes)

1. Smithbox → *Param Editor* → `BonfireWarpParam` → *Export* → *CSV* → *All rows* → save as `BonfireWarpParam.csv`.
2. `py tools\game\graces_from_param.py BonfireWarpParam.csv` → `gamedata/graces_world.json` (positions in game coordinates,
   and each grace's `entity`, its bonfireEntityId). Add `--flags` to copy that entity into `data/flags.json` (`graces[].ent`):
   the save stores the last grace rested at as entity + 1000, which the "¿Dónde estoy?" button and the advisor resolve.
3. `py tools\game\calibrate_map.py` → fits each map frame against the graces the wiki map already places and writes
   `gamedata/graces_pos.json` (pixels + layer). Read the report: a frame with fewer than 3 anchors is skipped; add anchors by
   hand in `data/overrides/map_anchors.json` (`{"Grace name": {"x": 1234, "y": 5678, "layer": "Layer_GUGR"}}`, pixels read
   off the map) and run it again. A mean error above ~60 px means a wrong anchor: check the worst one it prints.
4. In `nextgrace-assets`, commit and push `gamedata/` (the `sync-r2` workflow copies it to the bucket). The map uses
   `/gamedata/graces_pos.json` as soon as it is in the bucket (every grace gets a pin; routes can stop at any grace).

## 2. Items in the world (30 minutes, mostly the script running)

1. `py -m pip install soulstruct` (once, Python 3.13; only its `.dcx` decompression is used: the `.msb` is read by our own minimal
   reader in the script, because soulstruct 2.6 rejects the current game's MSB list version 74).
2. Smithbox → *Param Editor* → `ItemLotParam_map` → *Export* → *CSV* → *All rows* → `ItemLotParam_map.csv`.
3. `py tools\game\pickups_from_msb.py "C:\...\ELDEN RING\Game\map\mapstudio" ItemLotParam_map.csv` → `gamedata/pickups_world.json`
   (every treasure: map, position, lot, flag, items).
4. `py tools\game\calibrate_map.py` again → `gamedata/pickups_pos.json`. It checks the item ids against `data/items.json` and
   rewrites them if `pickups_world.json` comes from the pre-12-Dec-2026 script (wrong `lotItemCategory` table). Only the ids of an
   already published `pickups_pos.json`: `python tools/game/calibrate_map.py --fix-ids` (runs in the cloud).
   It also drops treasures repeated by map variants and those at (0, 0, 0), and adds the chained `ItemLotParam_map` rows
   (lot+1, lot+2…: the rest of an armour set) from `gamesrc/itemlots.json`. Same fixes on the published file:
   `python tools/game/calibrate_map.py --patch [path/to/pickups_world.json]`.
5. Commit and push `gamedata/` in `nextgrace-assets`. The site then pins missing items at their exact spot and tells picked-up ones apart by their flag.

Shop purchases: `python tools/game/shopflags_from_gamesrc.py` (runs in the cloud, after `itemlots_from_params.py`) adds a `shops` key to
the same file, item id → stock flags, so a one-off item bought from a merchant or the Twin Maiden Husks counts as obtained. It
also adds `merchants` (Bell Bearing → flags "picked up" and "merchant dead"); rerun it after `npcguide_from_gamesrc.py`.

Bosses: `py tools\game\bosses_from_msb.py "C:\...\ELDEN RING\Game\map\mapstudio"` (after `events_from_emevd.py`, whose
index ties the 9xxx boss flags to the enemy of their map) → `gamedata/bosses_world.json`; `calibrate_map.py` then writes
`gamedata/bosses_pos.json`, which the map pins before any wiki pin or `data/overrides/boss_places.json` alias. Overworld
enemies can sit in medium/large tiles (`m60_13_09_02`: Radahn, Borealis): `calibrate_map.py` scales those by the tile size.

Boss weaknesses: `params_from_regulation.py regulation.bin WORK NpcParam SpEffectParam`, then (after `bosses_from_msb.py`, which
records each boss's NpcParam row) `py tools\game\bossstats_from_params.py WORK` → `gamedata/bossstats.json` (damage negation per
type and base status resistance, both from that row, 999 = immune; `human`: NPC boss, armour not
included; `crystal`: Crystalian, values without the shell). Commit only that file; the guide's boss pages read it.

Legacy dungeons (Leyndell, Farum Azula, Haligtree, Volcano Manor…) are placed the way the game draws them on its own map: pass
`WorldMapLegacyConvParam.csv` as the second argument of `graces_from_param.py` (it writes `gamedata/legacy_conv_world.json`,
never committed) and `calibrate_map.py` moves them into the overworld frame. The underground (m12: Ainsel, Siofra, Deeproot,
Nokron, Mohgwyn, Astel's arena) goes the same way: the param has rows for it too (Deeproot only as the destination of other
rows, so rows are also followed backwards), and the overworld fit places it on the underground layer, which the game draws on the
same grid. Arenas that are a world of their own (Fractured Marika, the Elden Beast) go to the grace you enter them from
(`SAME_AS` in the script).

## 3. Equipment numbers → attack-rating calculator (10 minutes)

1. Smithbox → *Param Editor* → export each of these with *Export → CSV → All rows*, into one folder, with the param's name as
   the file name: `EquipParamWeapon`, `ReinforceParamWeapon`, `CalcCorrectGraph`, `AttackElementCorrectParam` (these four make
   the calculator), and optionally `EquipParamProtector`, `EquipParamAccessory`, `Magic`, `EquipMtrlSetParam` (for the next steps).
2. `py tools\game\equip_from_params.py C:\ruta\a\la\carpeta` → `gamedata/ar.json` (what the browser downloads: ~1 MB before
   gzip) and `gamedata/equip.json` (everything else, for later). The script prints the fields it kept per param; if one of the
   four is missing it says so and writes no `ar.json`.
3. Commit and push `gamedata/` in `nextgrace-assets`. The smithing planner then shows "Poder de ataque" (now and at the target
   level, one- and two-handed, scaling letters) under the stones it needs; without `ar.json` the block simply does not appear.
   `tests/fixtures/params/` holds a four-weapon sample of the same CSV shape, for the tests.

## 4. Map backgrounds at full resolution (20 minutes)

The site's map backgrounds are rebuilt from the game's own map tiles (`Game\menu\71_maptile.tpfbhd` + `.tpfbdt`), so nothing
is copied from the wiki. Needs the game unpacked with UXM (the `menu` folder is enough) and the same Python with soulstruct
(for the DCX decompression with the game's oo2core DLL). No WitchyBND: the script reads the split binder itself.

1. UXM → *Unpack* (or *Selective unpack* with `menu` ticked) so that `Game\menu\71_maptile.tpfbhd` and `.tpfbdt` exist.
2. `py tools\game\stitch_maptiles.py "C:\...\ELDEN RING\Game\menu"` → `nextgrace-assets\mapsrc\M00.webp` (Lands
   Between), `M01.webp` (underground), `M10.webp` (Realm of Shadow) and `mapsrc\report.json` (grid, tile variants, errors).
   Every `*maptile*.tpfbhd` under the folder is read (DLC included). If Pillow cannot decode a texture format the script
   falls back to `texconv` when it is on PATH. A folder already unpacked with WitchyBND works too.
3. Commit and push `mapsrc/` in `nextgrace-assets` (it is not synced to the bucket). `tools/game/tile_map.py` then aligns each
   image with the site's map coordinates and writes the tile pyramid to `icons/map/tiles/` (synced to R2).
4. Tiling (runs anywhere with `pip install opencv-python-headless numpy pillow`; the cloud does it once `mapsrc/` is pushed):
   `python tools/game/tile_map.py --check` writes `mapsrc/check_<layer>.jpg` (game image blended 50/50 with the old
   background: they must coincide) and prints the fit per image (inliers, mean error in map units, scale, flip). Then
   `python tools/game/tile_map.py` writes `icons/map/tiles/<rev>/<layer>/<z>/<x>/<y>.webp` and `icons/map/tiles/manifest.json`
   in the assets repo; commit and push there and `sync-r2` uploads them. The map uses the tiles as soon as the manifest is in
   the bucket (the manifest has a ten-minute cache; tiles are immutable, a new run gets a new `<rev>` folder).

## 5. Lore, dialogue and NPC quest scripts (15 minutes)

The game's own text (item descriptions = the lore, every NPC line) and the scripts behind NPC quests (event scripts and
talk scripts: which flag each step sets and checks, what the NPC gives), so quests and lore no longer depend on wikis or
guides. Needs the game unpacked with UXM (`msg`, `event` and `script\talk` folders) and the same Python 3.13 with
soulstruct; **no WitchyBND needed**: the scripts open the `.msgbnd.dcx`, `.emevd.dcx` and `.talkesdbnd.dcx` files directly
(a folder WitchyBND already unpacked also works). Everything goes to `nextgrace-assets/gamesrc/`, which is **not** synced
to the bucket and not served; what the site uses from it (lore texts, quest steps) is decided later and copied to
`gamedata/` by a separate step.

0. If `Game` has no `msg`, `event` or `script` folders (only `Data0–3.bdt` and `DLC.bdt`), unpack them first with
   UXM Selective Unpacker: point it at `eldenring.exe`, open the file selection, tick only `msg`, `event`, `script`
   (at least `script/talk`) and `regulation.bin`, and press *Unpack* (not *Patch*: the game keeps reading the BDTs). A few
   minutes and a few hundred MB.
1. Text, English and Spanish, base game + DLC:
   `py tools\game\text_from_msg.py "C:\...\ELDEN RING\Game\msg"` → `gamesrc/text/en/*.json`, `gamesrc/text/es/*.json`
   (one file per table: `GoodsCaption`, `WeaponCaption`, `TalkMsg`, `NpcName`, `PlaceName`…; `--langs engus spaes spaar`
   adds Latin-American Spanish).
2. Event scripts: `py tools\game\events_from_emevd.py "C:\...\ELDEN RING\Game\event"` → `gamesrc/events/<map>.json` (every
   event, instructions decoded with soulstruct's `er-common.emedf.json`), `names.json` (instruction names) and `index.json`
   (event flag → events that set / check it, item lot → events that award it, calls with their arguments resolved).
3. TalkParam (talk id → TalkMsg line), into a work folder outside the repos:
   `py tools\game\params_from_regulation.py "C:\...\ELDEN RING\Game\regulation.bin" C:\ng-work TalkParam NpcParam ShopLineupParam`
4. Talk scripts: `py tools\game\talk_from_esd.py "C:\...\ELDEN RING\Game\script\talk" --talkparam C:\ng-work\TalkParam.csv`
   → `gamesrc/talk/<map>.json` (every NPC script as readable state machines), `index.json` (per script: talk ids, flags set
   and checked, item lots, items given, shops, menu options; flag → scripts) and `dialogue_en.json` / `dialogue_es.json`
   (each script's lines in order). Command names come from ESDLang's documentation, downloaded once to
   `%USERPROFILE%\.nextgrace-cache` (without internet they show as ids and the index still works).
4b. Item lots and shops (turns `AwardItemLot(103200)` into "gives item X, sets flag 400xxx"):
   `py tools\game\params_from_regulation.py "…\Game\regulation.bin" C:\ng-work ItemLotParam_map ItemLotParam_enemy ShopLineupParam`
   then `py tools\game\itemlots_from_params.py C:\ng-work` → `gamesrc/itemlots.json` (lot → items and pickup flags,
   shop rows, flag → lots/rows).
5. Each script prints a summary and writes `report.json` next to its output (errors included). Commit and push `gamesrc/`
   in `nextgrace-assets` (the CSVs stay in the work folder: never in a repo).

`python tools/game/itemtext_from_gamesrc.py` (anywhere) writes `gamedata/itemtext_en.json` / `itemtext_es.json`: official
name and description of every item in `data/items.json`, shown in the item detail (guide, option B: short quotes only).

`python tools/game/itemguide_from_gamesrc.py` (anywhere, after `itemlots_from_params.py`, `pickups_from_msb.py` and the talk/event
indexes) writes `gamedata/itemguide.json`: per item, shop prices, number of exact map spots and whether an NPC or a map event
hands it out (facts only, no text); read by the guide page `guide.html`.

`python tools/game/lore_sources.py [subject ...]` (anywhere) writes `gamesrc/lore/<subject>.json`: every item caption and
TalkMsg line that names a subject of `tools/game/lore_subjects.json` (aliases; `speaker` = regexes over TalkMsg ids for the
subject's own lines), en + es, with ids. These packs are the source for the summaries in `data/lore.json` (own text, CC BY-SA).

`python tools/game/quest_check.py [--npc Name] [--missing]` (runs anywhere, cloud included) checks every flag in
`gamedata/quests.json` against `gamesrc/`: which talk script, event, item lot or shop row sets it and how many check it.

`python tools/game/selftest_text_scripts.py` checks the three readers against synthetic files that soulstruct writes (no
game data involved).

## 6. Shops and NPCs → the guide's NPC pages (5 minutes)

Who stands where, which talk script they run (the link the talk scripts of §5 lack) and what they sell. Needs §5 done
(`gamesrc/talk/index.json`, `NpcName` text), the unpacked `map\mapstudio` folder (§2) and the map calibration (§1).

1. `py tools\game\params_from_regulation.py "…\Game\regulation.bin" C:\ng-work NpcParam ShopLineupParam`, then
   `py tools\game\itemlots_from_params.py C:\ng-work` again (shop rows now carry the currency and the exchange material).
2. `py tools\game\npcs_from_msb.py "C:\...\ELDEN RING\Game\map\mapstudio" C:\ng-work` → `gamedata/npcs_world.json`
   (every enemy part of the map files whose talk id is a talk script and whose NpcParam row has a name: map, position,
   entity id, NpcParam row, name id, talk script; git-ignored like every `*_world.json`).
3. `python tools/game/npcguide_from_gamesrc.py` (anywhere) → `gamedata/npcguide.json`: one entry per NPC (placements that
   share a name id, a talk script or a character code `t<NNN>…` are merged; generic merchants get one page per talk script,
   named by the nearest grace), with map spots (same projection as `calibrate_map.py`), shop rows (price, currency, stock,
   "after beating X" from the release flag), the Twin Maiden Husks' stock per Bell Bearing (a shop range opened by several
   talk scripts belongs to the NPC with the fewest ranges), the items their talk scripts hand out and the quest id from
   `gamedata/quests.json`. Served as `/gamedata/npcguide.json`; `guide.html#npc=<slug>` shows it.
   Without `npcs_world.json` (the cloud), `--patch` keeps the names, talk ids and spots of the current `npcguide.json` and
   redoes the rest (shops, gifts, quest links, the Husks' unlock conditions, the `EXTRA` pages with no placed NPC: Melina,
   Florissax, Wandering Mausoleum).
4. Commit and push `gamedata/npcguide.json` (and `gamesrc/itemlots.json`) in `nextgrace-assets`.

## 7. DLC blessings: Scadutree Fragments and Revered Spirit Ashes (1 minute, cloud OK)

No game files needed: `python tools/game/blessings_from_lots.py` reads what sections 2 and 5 left in the assets repo
(`gamesrc/itemlots.json`, `gamesrc/events/common.json`, `gamedata/pickups_pos.json`, `bosses_pos.json`, `graces_pos.json`) and
writes `gamedata/blessings_pos.json` (every source with its spot, nearest grace and how you get it) plus the `blessings` key of
`data/flags.json`. It prints the totals (must be 50 and 25) and the spots it had to approximate (enemy drops and treasures the
MSB reader did not place: m61 tile fit or the legacy dungeon's centroid). Rerun it after `pickups_from_msb.py` or
`bosses_from_msb.py`; enemy positions from the MSB would turn the approximate spots into exact ones.

## 8. Items handed out by enemies and events (PC 5 minutes, then cloud)

Treasures cover what lies in the world. The rest comes from a boss, a scarab, an invader, an enemy's own lot or an NPC, and
its wiki text is not a safe guide (it names Gaius for a greave an archer drops). On the PC, after sections 1, 2 and 5:

    python tools/game/params_from_regulation.py "…/Game/regulation.bin" C:\ng-work NpcParam ItemLotParam_map ItemLotParam_enemy EquipParamCustomWeapon
    python tools/game/drops_from_msb.py "…/Game/map/mapstudio" C:\ng-work

It writes `gamedata/entities_world.json` (stays on the PC) and `gamedata/drops_pos.json`: move the latter to
`gamesrc/drops_pos.json` in the assets repo (2 MB; `gamesrc/` is not synced to the bucket). Then, anywhere:

    python tools/game/item_spots.py           # → gamedata/item_spots.json (what the map uses)
                                              #   and gamedata/enemy_drops_pos.json (random drops: enemies, chance, positions; Beta list)
    python tools/game/item_spots.py --check   # the published file still matches the game data

Only what is certain goes in (see the script's header for the rules). Not covered yet: NPC gifts, sellers that move,
random drops of common enemies, and lots of category 6 (a weapon with its Ash of War mounted) that are treasures:
`pickups_from_msb.py` still skips them.

## 9. Heights, items lost with Leyndell, wiki numbers (cloud, with the PC's world files)

- `python tools/game/grace_near.py [--world DIR]` → `gamedata/grace_near_pos.json`: nearest grace to each item spot and boss, height
  included. DIR = a folder with the `*_world.json` staged from the PC. Rerun it after sections 1, 2 or 8.
- `python tools/game/gone_from_gamesrc.py [--world DIR] [--check]` → the `auto: "leyndell"` rule of `data/unobtainable.json`: items whose
  every source is in the Royal copy of the capital (`m11_00`) and none in the Ashen one (`m11_05`).
- `python tools/game/reqs_from_equip.py [--check]` (anywhere, after section 3), then `python tools/fetch_reqs.py --apply-only`: FP, memory
  slots, requirements and weights where the wiki and the game differ → `data/overrides/reqs.json`. Rerun it after a game patch.

#!/usr/bin/env python3
"""
npcguide_from_gamesrc.py — the guide's shop and NPC pages (guide.html #npc=<slug>, phase 2 of the own guide): who each NPC is,
where they stand on the map, what they sell (and for how much, in what currency, from when), what they hand out, and the
link to their quest. Facts only, no game text but the official NPC names. Runs anywhere after npcs_from_msb.py,
itemlots_from_params.py (with costType/mtrlId) and calibrate_map.py (map_calibration.json); reads and writes the private
assets repo.

  python tools/game/npcguide_from_gamesrc.py           # full run (needs gamedata/npcs_world.json, on the game PC)
  python tools/game/npcguide_from_gamesrc.py --patch   # anywhere: keep the names, talk ids and map spots of the current
                                                       # npcguide.json and redo everything else (shops, gifts, quests, extras)

Inputs: <assets>/gamedata/npcs_world.json (MSB placements: map, position, NpcParam row, name id, talk script),
gamesrc/talk/index.json (shop ranges, item lots per talk script), gamesrc/itemlots.json (shop rows, lots),
gamesrc/text/<en|es>/NpcName.json, gamedata/equip.json (EquipMtrlSetParam: what an exchange asks for), gamedata/quests.json,
data/items.json and data/flags.json (boss flags: "after beating X").
Output: <assets>/gamedata/npcguide.json (served as /gamedata/npcguide.json, see GAMEDATA_PUBLIC in worker/index.js):
  {"npcs": {"<slug>": {"n": {"en", "es"}, "aka": [names…], "spots": [[x, y, layer]…], "quest": "<quests.json id>",
     "shop": [[item, price, currency, quantity, after]…], "bell": [["<slug of the owner>", [rows…], <Bell Bearing item>]…] (Twin Maiden Husks),
     "gives": [item…]}},
   "sold": {"<item>": ["<slug>"…]}}
item = data/items.json id; currency: "r" runes, "dh" dragon hearts, "ss" starlight shards, "la" lost ashes of war,
"bh" Heart of Bayle, or an exchange "x:<item id>[*n]"; quantity -1 = unlimited; after = boss name, or 1 (another
condition), or 0; the Twin Maiden Husks' own rows say what unlocks them: "bb:<item>" (that Bell Bearing given to them), "got"
(sold again once you got the original) or "miss" (sold if you skipped it where it is found); "bb:<a>|<b>" = either Bell Bearing; "upd" = content added with the
Tarnished Edition update (any merchant); "give:<item>[|…]" = after giving that item (a scroll, a prayerbook, the Gold
Sewing Needle…), "have:<item>" = while you hold it, "quest" = as the NPC's story moves on (a flag their talk or events set).
EXTRA: pages with no placed NPC in the map files (Melina, Florissax, the Wandering Mausoleums' remembrance duplication), with
a short note of our own ("note": {"es", "en"}) and the spots we can take from other game data.
NPC ↔ shop: a shop range belongs to the NPC whose talk scripts open it; a range opened by several NPCs (template code in a
talk script, or the Twin Maiden Husks selling a dead NPC's stock once given their Bell Bearing) goes to the NPC with the
fewest ranges, and the Husks list it under "bell".
"""
import collections, glob, json, os, re, sys, unicodedata

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gamefiles import ASSETS, GAMESRC, write_json  # noqa: E402
import calibrate_map as cm  # noqa: E402  (frame_of: the same projection the graces and treasures use)

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SHOP_TYPE = {0: 0, 1: 0x10000000, 2: 0x20000000, 3: 0x40000000, 4: 0x80000000}  # ShopLineupParam equipType
LOT_CAT = {1: 0x40000000, 2: 0, 3: 0x10000000, 4: 0x20000000, 5: 0x80000000}   # ItemLotParam lotItemCategory
MTRL_CAT = {0: 0, 1: 0x10000000, 2: 0x20000000, 4: 0x40000000}                 # EquipMtrlSetParam materialCate
COST = {0: "r", 1: "dh", 2: "ss", 4: "la", 5: "bh"}                              # ShopLineupParam costType
HUSKS = "Twin Maiden Husks"
MERCHANT = re.compile(r"\bMerchant$")  # generic merchants: one page per talk script (each sells its own stock)
NPC_CODE_FREE = range(600, 900)        # talk ids t6xx…–t8xx…: merchants, husks, altars; elsewhere t<NNN>… is one character
SOLO = {131000}  # name ids never merged through a shared talk script (Irina of Morne shares t310006000 with Hyetta)
# talk scripts whose character is not the one their code names: Pidia shares Seluvis's t307… but is another NPC, with his own stock,
# in tile m60_35_50 (the flags his script sets, 10355092xx), while Seluvis stands in m60_34_50. {talk id: (name id, map tile)}
SPLIT = {307106000: (121700, (35, 50))}
TITLES = {"the", "sir", "knight", "sorceress", "sorcerer", "fire", "needle", "redmane", "white", "mask", "bloody", "finger", "hunter",
          "count", "castellan", "iron", "fist", "brother", "ancient", "dragon", "preceptor", "gatekeeper", "blackguard", "big", "noble"}


def norm(s):
    return unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()


def slugify(s):
    return re.sub(r"[^a-z0-9]+", "-", norm(s)).strip("-")


def lot_items(lots, lot_ids, key):
    """data/items.json ids of everything the given item lots (map or enemy) hold."""
    out = set()
    for lid in lot_ids:
        for c, i, *_ in (lots.get("map", {}).get(str(lid)) or lots.get("enemy", {}).get(str(lid)) or {}).get("items", []):
            k = key(LOT_CAT[c] + i) if c in LOT_CAT else None
            if k: out.add(k)
    return out


# Pages with no placed NPC (no talk part in the map files): name ids from NpcName, or our own name; talk scripts, item lots
# and spots from other data. Notes are our own words (CC BY-SA, like the rest of the guide's text).
EXTRA = {
    "melina": {"name_id": 110000, "lots": [100000],  # Spectral Steed Whistle (lot 100000, flag 60100)
               "note": {"es": "No tiene un sitio fijo: aparece al descansar en ciertos sitios de gracia, la primera vez en "
                              "Limgrave. Desde ese momento subes de nivel en las gracias y puedes llamar a Torrent.",
                        "en": "She has no fixed spot: she shows up when you rest at certain sites of grace, first in Limgrave. "
                              "From then on you level up at sites of grace and can summon Torrent."}},
    "ancient-dragon-florissax": {"name_id": 140601, "talk": [406006100], "spots_of": "grand-altar-of-dragon-communion",
                                 "lots": [106300],  # Priestess Heart: what she leaves if she is gone after Bayle
                                 "note": {"es": "Está junto al Grand Altar of Dragon Communion, al lado de Charo's Hidden Grave.",
                                          "en": "She is by the Grand Altar of Dragon Communion, next to Charo's Hidden Grave."}},
    "wandering-mausoleum": {"n": {"en": "Wandering Mausoleum", "es": "Mausoleo errante"},
                            "talk": [603006000, 603016000, 603026000, 603036000, 603206000, 603216000, 603001203],
                            "note": {"es": "Los mausoleos errantes (los que caminan por el mapa y alguno quieto) duplican un "
                                           "recuerdo de jefe que tengas: eliges uno y te dan una copia, una vez por mausoleo. "
                                           "Dos de ellos no duplican los de los semidioses. Sin coste: el precio es 0. Los que "
                                           "caminan se mueven: el pin marca dónde los pone el juego al cargar la zona.",
                                     "en": "Wandering Mausoleums (the ones that walk around the map, and a still one) duplicate a "
                                           "boss remembrance you own: pick one and get a copy, once per mausoleum. Two of them "
                                           "do not duplicate demigod remembrances. Free: the price is 0. The walking ones move: "
                                           "the pin is where the game places them when the area loads."}},
}


def extras(J, names, npcs, unnamed):
    """EXTRA pages; spots: another page's ("spots_of") or those of unnamed talking parts with one of their talk scripts."""
    out = {}
    for slug, x in EXTRA.items():
        spots = list((npcs.get(x.get("spots_of")) or {}).get("spots", []))
        seen = {(p[0] // 40, p[1] // 40, p[2]) for p in spots}
        for t in x.get("talk", []):
            for p in unnamed.get(t, []):
                if (p[0] // 40, p[1] // 40, p[2]) not in seen: seen.add((p[0] // 40, p[1] // 40, p[2])); spots.append(p)
        n = {"n": x.get("n") or {l: names[l].get(str(x["name_id"])) or names["en"][str(x["name_id"])] for l in ("en", "es")},
             "talk": x.get("talk", []), "spots": spots,
             "note": x["note"], "extra": 1, "_lots": x.get("lots", [])}
        out[slug] = n
    return out


def husk_conditions():
    """Release flags of the Twin Maiden Husks' own stock → what unlocks each row: "bb:<goods id>" (that Bell Bearing),
    "got" (sold again once you have the original) or "miss" (sold if you skipped it where it is found); "bb:<a>|<b>" = either Bell Bearing; "upd" = content added with the
Tarnished Edition update (any merchant); "give:<item>[|…]" = after giving that item (a scroll, a prayerbook, the Gold
Sewing Needle…), "have:<item>" = while you hold it, "quest" = as the NPC's story moves on (a flag their talk or events set). From the
    Roundtable Hold events (m11_10_00_00) and common event 60701, which turns on 111097NN per Bell Bearing; the Bell
    Bearing of each flag follows the goods ids (111097NN ↔ 89NN, 1110979N ↔ 200890N in the DLC), checked by hand against
    what each row sells (smithing stones ↔ Smithing-Stone Miner's, Rada Fruit ↔ Herbalist's, String ↔ String-Seller's…)."""
    J = lambda *p: json.load(open(os.path.join(*p), encoding="utf-8"))
    ev = J(GAMESRC, "events", "common.json")["events"]
    rt = J(GAMESRC, "events", "m11_10_00_00.json")["events"]
    cond = {f: 0x40000000 + (2008810 + f - 11109700 if f >= 11109790 else 8900 + f - 11109700)
            for f in list(range(11109745, 11109766)) + list(range(11109790, 11109800))}
    seen = {ins[2][2][0] for ins in ev.get("50", {}).get("instrs", [])  # InitializeEvent(slot, 60701, [shop flag, …])
            if ins[0] == 2000 and len(ins[2]) > 2 and ins[2][1] == 60701}
    assert seen <= set(cond), sorted(seen - set(cond))  # every flag the event turns on follows the rule
    for ins in rt.get("0", {}).get("instrs", []):   # InitializeEvent(slot, 11100791, [original's pickup flag, shop flag])
        if ins[0] == 2000 and len(ins[2]) > 2 and ins[2][1] == 11100791: cond[ins[2][2][1]] = "got"
    for eid in ("11100796", "11100797"):            # "if the original's flag is off, sell it" (physick, kit, whetstone, pouch)
        for ins in rt.get(eid, {}).get("instrs", []):
            if ins[0] == 2003 and ins[1] == 66 and 11109770 <= ins[2][1] < 11109785 and ins[2][2] == 1: cond[ins[2][1]] = "miss"
    cond[1042369416] = "miss"  # Spirit Calling Bell + Lone Wolf Ashes: set by common event 3759 (Renna's) if you skipped her
    # the Husks' own talk script also turns rows on when the shop opens: c5_11(<any of these Bell Bearing flags>, <row flag>, 1)
    # (Glintstone Scrap: Smithing-Stone Miner's [1] or Somberstone Miner's [1])
    talk = open(os.path.join(GAMESRC, "talk", "m11_10_00_00.json"), encoding="utf-8").read()
    for test, f in re.findall(r"c5_11\((\(+GetEventFlag.*?), (\d+), 1\)", talk):
        bells = [cond[int(x)] for x in re.findall(r"GetEventFlag\((\d+)\) == 1", test) if isinstance(cond.get(int(x)), int)]
        if bells and int(f) not in cond: cond[int(f)] = bells
    cond[6953] = "upd"  # never set by events or talk: the game turns it on for the content added with the Tarnished Edition
    return cond                # update (common event 6911 takes those items away when it is off)


def bell_ranges():
    """{first row of a shop range: item id of the Bell Bearing that makes the Twin Maiden Husks sell it}, from their talk menus:
    c5_149/c5_19((GetEventFlag(<bearing given>) == 1), N, …, GetEquipmentSortID(3, <bearing goods id>), 0) offers choice N, and
    the state the choice N leads to (through empty states) runs OpenRegularShop(first, last)."""
    out = {}
    for states in json.load(open(os.path.join(GAMESRC, "talk", "m11_10_00_00.json"), encoding="utf-8"))["t600001110"].values():
        offer = {}
        for st in states.values():
            for c in st.get("enter", []):
                m = re.match(r"c5_149\(\(GetEventFlag\(\d+\) == 1\), (\d+), .*GetEquipmentSortID\(3, (\d+)\)", c)
                if m: offer[int(m.group(1))] = 0x40000000 + int(m.group(2))
        if not offer: continue
        for st in states.values():
            for cond, to, *_ in st.get("if", []):
                m = re.fullmatch(r"\((?:GetTalkListEntryResult\(\)|None) == (\d+)\)", cond)
                if not m or int(m.group(1)) not in offer: continue
                for _step in range(6):
                    s = states.get(str(to), {})
                    shop = [re.match(r"OpenRegularShop\((\d+), (\d+)\)", c) for c in s.get("enter", [])]
                    shop = [x for x in shop if x]
                    if shop:
                        for x in shop: out[int(x.group(1))] = offer[int(m.group(1))]
                        break
                    if len(s.get("if", [])) != 1: break
                    to = s["if"][0][1]
    return out


def talk_conditions():
    """Shop release flags that NPC talk scripts or events turn on, by kind: {flag: "give:<goods>[|<goods>…]"} when the flag is
    set next to a state that takes a goods item from the player (PlayerEquipmentQuantityChange(3, g, -1): a scroll or
    prayerbook for the sorcery/incantation teachers, the Gold Sewing Needle for Boc, Seluvis's Potion…) or by a call that
    pairs a goods range with a base flag (CALL_x50(0, 8850, 8854, 8855, 8865, F1, F2): goods g → F + g - first);
    {flag: "got"} for Smithing Master Hewg's duplicates (common event 65810/65910: on once you have that ash of war);
    set(): the other flags some talk script or event sets (the NPC's story moving on)."""
    J = lambda *p: json.load(open(os.path.join(*p), encoding="utf-8"))
    give, setters = collections.defaultdict(set), set()
    def calls(st): return st.get("enter", []) + [c for i in st.get("if", []) for c in i[2]] + st.get("while", [])
    for f in sorted(glob.glob(os.path.join(GAMESRC, "talk", "m*.json"))):
        for mach in J(f).values():
            for states in mach.values():
                take, sets = {}, collections.defaultdict(set)
                for sn, st in states.items():
                    for c in calls(st):
                        m = re.match(r"PlayerEquipmentQuantityChange\(3, (\d+), -1\)", c)
                        if m: take[sn] = int(m.group(1))
                        for m in re.finditer(r"SetEventFlag\((\d+), (?:1|-1)\)", c): sets[sn].add(int(m.group(1)))  # -1: as decompiled
                        if c.startswith("CALL_"):
                            args = [int(x) for x in re.findall(r"(?<![\w\[])(\d+)(?=[,)])", c)]
                            sets[sn].update(x for x in args if x >= 1000000)
                            goods = [x for x in args if 8000 <= x < 10000 or 2000000 <= x < 2100000]
                            flags = [x for x in args if x >= 1000000 and not 2000000 <= x < 2100000]
                            pairs = list(zip(goods[0::2], goods[1::2]))
                            if pairs and len(pairs) == len(flags):
                                for (a, b), fl in zip(pairs, flags):
                                    for g in range(a, b + 1): give[fl + g - a].add(g)
                nxt = {sn: {str(i[1]) for i in st.get("if", [])} for sn, st in states.items()}
                for sn, fl in sets.items():
                    setters |= fl
                    for o, g in take.items():
                        if o in nxt.get(sn, ()) or sn in nxt.get(o, ()):
                            for x in fl: give[x].add(g)
    out = {f: "give:" + "|".join(str(0x40000000 + g) for g in sorted(v)) for f, v in give.items()}
    ev = J(GAMESRC, "events", "common.json")["events"]
    for ins in ev.get("0", {}).get("instrs", []):  # InitializeEvent(slot, 65810|65910, [shop flag, the ash's pickup flags…])
        if ins[0] == 2000 and len(ins[2]) > 2 and ins[2][1] in (65810, 65910): out[ins[2][2][0]] = "got"
    for f in J(GAMESRC, "events", "index.json")["flags"].items():
        if f[1].get("set"): setters.add(int(f[0]))
    return out, setters


# Release flags worked out by hand (checked against the wiki): a field boss missing from data/flags.json, an item you must hold
MANUAL_AFTER = {1035530800: "Magma Wyrm (Mt. Gelmir)",            # common_func 90005861 on m60_35_53: Cathedral's Magma Breath
                1038519257: "have:" + str(0x40000000 + 8977)}   # Gowry's Pest Threads: his talk checks Valkyrie's Prosthesis


def placed_npcs(J, names, graces):
    """Stage 1 (game PC only): one skeleton per NPC from the MSB placements: names, talk scripts, map spots."""
    world = J(ASSETS, "gamedata", "npcs_world.json")
    gworld = J(ASSETS, "gamedata", "graces_world.json")
    # --- positions: the same projection as calibrate_map.py; an uncalibrated frame (a cave) takes a grace of the same map
    cm.CONV.update(cm.load_conv(cm.load("gamedata/legacy_conv_world.json", [])))
    fits = cm.load("gamedata/map_calibration.json", {})
    gpos = {g["name"]: (g["x"], g["y"], g["layer"]) for g in graces}
    grace_of_map = {}
    for g in gworld:
        if g.get("name") in gpos: grace_of_map.setdefault(g["map"], gpos[g["name"]])

    def to_px(e):
        fr, X, Z = cm.frame_of(e["map"], e["x"], e["z"])
        f = fits.get(fr) or (fits.get(fr[:-3]) if fr.endswith("/ug") else None)
        if f: return [round(f["ax"][0] * X + f["ax"][1] * Z + f["ax"][2]), round(f["ay"][0] * X + f["ay"][1] * Z + f["ay"][2]), cm.layer_of_frame(fr)]
        g = grace_of_map.get(e["map"])
        return [round(g[0]), round(g[1]), g[2]] if g else None

    def nearest_grace(p):
        best = min((g for g in graces if g["layer"] == p[2]), key=lambda g: (g["x"] - p[0]) ** 2 + (g["y"] - p[1]) ** 2, default=None)
        return best["name"] if best else ""

    # --- groups: placements that share a name id, a talk script, or a character code (t<NNN>…) are one NPC
    parent = {}
    def find(a):
        while parent.setdefault(a, a) != a: parent[a] = parent[parent[a]]; a = parent[a]
        return a
    def union(a, b): parent[find(a)] = find(b)
    unnamed = collections.defaultdict(list)  # talk id → spots of talking parts with no name (Wandering Mausoleums)
    for e in world:
        if not e["name_id"]:
            p = to_px(e)
            if p: unnamed[e["talk"]].append(p)
    world = [e for e in world if e["name_id"]]
    for e in world:
        nid, t = ("n", e["name_id"]), ("t", e["talk"])
        if MERCHANT.search(e["name"]): union(t, t); continue  # generic merchants: keyed by their talk script only
        if e["name_id"] in SOLO: union(nid, nid); continue
        union(nid, t)
        if e["talk"] not in SPLIT and e["talk"] // 1000000 not in NPC_CODE_FREE: union(nid, ("c", e["talk"] // 1000000))
    groups = collections.defaultdict(list)
    for e in world: groups[find(("t", e["talk"]) if MERCHANT.search(e["name"]) else ("n", e["name_id"]))].append(e)

    npcs = {}
    for g in groups.values():
        cnt = collections.Counter(e["name_id"] for e in g)
        main_id = min(cnt, key=lambda i: (-cnt[i], i))  # most placements, then the lowest name id (Miriel before her basin)
        en = names["en"].get(str(main_id)); es = names["es"].get(str(main_id)) or en
        spots, seen = [], set()
        for e in g:
            p = to_px(e)
            if p and (p[0] // 40, p[1] // 40, p[2]) not in seen: seen.add((p[0] // 40, p[1] // 40, p[2])); spots.append(p)
        slug = slugify(en)
        if MERCHANT.search(en) and spots: slug += "-" + slugify(nearest_grace(spots[0]) or str(g[0]["talk"]))
        while slug in npcs: slug += "-2"
        talks = sorted({e["talk"] for e in g})
        aka = sorted({names["en"].get(str(i)) for i in cnt} - {en, None})
        n = {"n": {"en": en, "es": es}, "talk": talks, "spots": spots}
        if aka: n["aka"] = aka
        if MERCHANT.search(en) and spots: n["near"] = nearest_grace(spots[0])
        npcs[slug] = n
    return npcs, unnamed



def split_npcs(npcs, names):
    """--patch: give the SPLIT talk scripts of an npcguide.json made before the split their own page, with the spots in their tile."""
    f = cm.load("gamedata/map_calibration.json", {})["m60"]
    def tile(p):  # inverse of the m60 projection; a tile is centred on its index * 256
        (a, b, c), (d, e, g) = f["ax"], f["ay"]
        det = a * e - b * d; u, v = p[0] - c, p[1] - g
        return round((u * e - b * v) / det / 256), round((a * v - d * u) / det / 256)
    for t, (nid, where) in SPLIT.items():
        for n in list(npcs.values()):
            if t not in n["talk"] or len(n["talk"]) == 1: continue
            own = {l: names[l].get(str(nid)) or names["en"][str(nid)] for l in ("en", "es")}
            spots = [p for p in n["spots"] if tile(p) == where]
            assert spots, f"no spot of {own['en']} in {where}"
            n["talk"] = [x for x in n["talk"] if x != t]; n["spots"] = [p for p in n["spots"] if p not in spots]
            n["aka"] = [x for x in n.get("aka", []) if x != own["en"]]
            if not n["aka"]: del n["aka"]
            npcs[slugify(own["en"])] = {"n": own, "talk": [t], "spots": spots}


def main():
    J = lambda *p: json.load(open(os.path.join(*p), encoding="utf-8"))
    patch = "--patch" in sys.argv[1:]
    scripts = J(GAMESRC, "talk", "index.json")["scripts"]
    lots = J(GAMESRC, "itemlots.json")
    names = {l: J(GAMESRC, "text", l, "NpcName.json") for l in ("en", "es")}
    mtrl = J(ASSETS, "gamedata", "equip.json").get("EquipMtrlSetParam", {})
    quests = J(ASSETS, "gamedata", "quests.json")["quests"]
    items = J(ROOT, "data", "items.json")["items"]
    boss_flag = {b["id"]: b["name"] for b in J(ROOT, "data", "flags.json")["bosses"]}
    graces = (J(ASSETS, "gamedata", "graces_pos.json") or {}).get("graces", [])

    def key(gid):
        for k in (gid, gid - gid % 100, gid - gid % 10000) if gid < 0x10000000 else (gid,):
            if str(k) in items: return int(k)
        return None

    if patch:  # stage 1 from the current file: only what came from the map files
        old = J(ASSETS, "gamedata", "npcguide.json")["npcs"]
        npcs = {k: {f: v[f] for f in ("n", "talk", "spots", "aka", "near") if f in v} for k, v in old.items() if not v.get("extra")}
        unnamed = collections.defaultdict(list)  # keep the spots the last full run gave the extra pages
        for v in old.values():
            if v.get("extra") and v["talk"]: unnamed[v["talk"][0]] += v["spots"]
        split_npcs(npcs, names)
    else:
        npcs, unnamed = placed_npcs(J, names, graces)
    npcs.update(extras(J, names, npcs, unnamed))

    # --- what each talk script opens and hands out
    range_users = collections.defaultdict(set)
    for slug, n in npcs.items():
        ranges = {tuple(r) for r in n.pop("_ranges", [])}
        for t in n["talk"]:
            sc = scripts.get(f"t{t:09d}", {})
            ranges |= {tuple(r) for r in sc.get("shops", [])}
            n.setdefault("gives", set()).update(lot_items(lots, sc.get("lots", []), key))
        n.setdefault("gives", set()).update(lot_items(lots, n.pop("_lots", []), key))
        n["_ranges"] = ranges
        for r in ranges: range_users[r].add(slug)

    # --- quest link: the quest whose NPC name (each part of "A & B") shares its first non-title word with one of the names
    def link(q, word):
        hit = False
        for n in npcs.values():
            if "quest" in n or MERCHANT.search(n["n"]["en"]): continue
            if any(re.search(r"(^|[^a-z])" + re.escape(word) + r"($|[^a-z])", norm(x)) for x in [n["n"]["en"]] + n.get("aka", [])):
                n["quest"] = q["id"]; hit = True
        return hit
    for q in quests:
        for part in q["npc"].split(" & "):
            words = re.findall(r"[a-z0-9'-]+", norm(part))
            key_words = [w for w in words if w not in TITLES]
            if not (key_words and link(q, key_words[0])) and words and words[0] in TITLES:
                link(q, words[0])  # "Blackguard Big Boggart": the NPC is called by the title alone

    # --- shops
    shop = lots.get("shop", {})
    hc = husk_conditions()
    tc, setters = talk_conditions()
    def after(release):
        if not release: return 0
        if release in MANUAL_AFTER: return MANUAL_AFTER[release]  # first: it tells apart bosses that share a name (Magma Wyrm)
        if release in boss_flag: return boss_flag[release]
        if release in tc and release not in hc: return tc[release]
        if release not in hc and release in setters: return "quest"
        c = hc.get(release)
        if isinstance(c, int): c = [c]
        if isinstance(c, list):  # Bell Bearings (any of them): only if each id is one and its name says so
            ks = [key(x) for x in c]
            return "bb:" + "|".join(map(str, ks)) if all(k and "Bell Bearing" in items[str(k)]["n"] for k in ks) else 1
        return c or 1
    def row(rid):
        r = shop.get(str(rid))
        if not r: return None
        typ, gid, price, _stock, release, qty = r[:6]
        cost, mid = (r[6] if len(r) > 6 else 0), (r[7] if len(r) > 7 else -1)
        it = key(SHOP_TYPE.get(typ, -1) + gid) if typ in SHOP_TYPE and gid > 0 else None
        if not it: return None
        cur = COST.get(cost, "r")
        m = mtrl.get(str(mid)) if mid and mid > 0 else None
        if m and m.get("materialId01", -1) > 0 and m.get("materialCate01") in MTRL_CAT:
            x = key(MTRL_CAT[m["materialCate01"]] + m["materialId01"])
            if x: cur = f"x:{x}" + (f"*{m['itemNum01']}" if m.get("itemNum01", 1) > 1 else "")
        return [it, max(price, 0), cur, qty, after(release)]
    nranges = {s: len(n["_ranges"]) for s, n in npcs.items()}
    def owner(r):
        users = [s for s in range_users[r] if npcs[s]["n"]["en"] != HUSKS]
        return min(users, key=lambda s: (nranges[s], s)) if users else None
    sold, bearing = collections.defaultdict(set), bell_ranges()
    for slug, n in npcs.items():
        husks = n["n"]["en"] == HUSKS
        out, bell, done = [], [], set()
        for r in sorted(n.pop("_ranges")):
            o = owner(r)
            rows = [x for x in (row(i) for i in range(r[0], r[1] + 1) if i not in done) if x]
            done.update(range(r[0], r[1] + 1))  # overlapping ranges (Seluvis, the mausoleums) list a row once
            if husks and o: bell.append([o, rows] + ([bearing[r[0]]] if r[0] in bearing else [])); continue
            if o and o != slug: continue  # someone else's stock (template code in this talk script)
            out += rows
        for x in out: sold[x[0]].add(slug)
        if out: n["shop"] = out
        if bell: n["bell"] = bell
        n["gives"] = sorted(n.get("gives", ()))
        if not n["gives"]: del n["gives"]
    res = {"npcs": dict(sorted(npcs.items())), "sold": {str(k): sorted(v) for k, v in sorted(sold.items())}}
    size = write_json(os.path.join(ASSETS, "gamedata", "npcguide.json"), res)
    print(f"npcguide.json: {len(npcs)} NPCs ({sum(1 for n in npcs.values() if n.get('shop'))} with a shop, "
          f"{sum(1 for n in npcs.values() if n.get('quest'))} with a quest, {sum(1 for n in npcs.values() if not n['spots'])} "
          f"without a map spot), {len(sold)} items sold, {size // 1024} KB")


if __name__ == "__main__":
    main()

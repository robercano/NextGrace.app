#!/usr/bin/env python3
"""
npcguide_from_gamesrc.py — the guide's shop and NPC pages (guide.html #npc=<slug>, phase 2 of the own guide): who each NPC is,
where they stand on the map, what they sell (and for how much, in what currency, from when), what they hand out, and the
link to their quest. Facts only, no game text but the official NPC names. Runs anywhere after npcs_from_msb.py,
itemlots_from_params.py (with costType/mtrlId) and calibrate_map.py (map_calibration.json); reads and writes the private
assets repo.

  python tools/game/npcguide_from_gamesrc.py

Inputs: <assets>/gamedata/npcs_world.json (MSB placements: map, position, NpcParam row, name id, talk script),
gamesrc/talk/index.json (shop ranges, item lots per talk script), gamesrc/itemlots.json (shop rows, lots),
gamesrc/text/<en|es>/NpcName.json, gamedata/equip.json (EquipMtrlSetParam: what an exchange asks for), gamedata/quests.json,
data/items.json and data/flags.json (boss flags: "after beating X").
Output: <assets>/gamedata/npcguide.json (served as /gamedata/npcguide.json, see GAMEDATA_PUBLIC in worker/index.js):
  {"npcs": {"<slug>": {"n": {"en", "es"}, "aka": [names…], "spots": [[x, y, layer]…], "quest": "<quests.json id>",
     "shop": [[item, price, currency, quantity, after]…], "bell": [["<slug of the owner>", [rows…]]…] (Twin Maiden Husks),
     "gives": [item…]}},
   "sold": {"<item>": ["<slug>"…]}}
item = data/items.json id; currency: "r" runes, "dh" dragon hearts, "ss" starlight shards, "la" lost ashes of war,
"bh" Heart of Bayle, or an exchange "x:<item id>[*n]"; quantity -1 = unlimited; after = boss name, or 1 (another
condition), or 0.
NPC ↔ shop: a shop range belongs to the NPC whose talk scripts open it; a range opened by several NPCs (template code in a
talk script, or the Twin Maiden Husks selling a dead NPC's stock once given their Bell Bearing) goes to the NPC with the
fewest ranges, and the Husks list it under "bell".
"""
import collections, json, os, re, sys, unicodedata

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
TITLES = {"the", "sir", "knight", "sorceress", "sorcerer", "fire", "needle", "redmane", "white", "mask", "bloody", "finger", "hunter",
          "count", "castellan", "iron", "fist", "brother", "ancient", "dragon", "preceptor", "gatekeeper", "blackguard", "big", "noble"}


def norm(s):
    return unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()


def slugify(s):
    return re.sub(r"[^a-z0-9]+", "-", norm(s)).strip("-")


def main():
    J = lambda *p: json.load(open(os.path.join(*p), encoding="utf-8"))
    world = J(ASSETS, "gamedata", "npcs_world.json")
    scripts = J(GAMESRC, "talk", "index.json")["scripts"]
    lots = J(GAMESRC, "itemlots.json")
    names = {l: J(GAMESRC, "text", l, "NpcName.json") for l in ("en", "es")}
    mtrl = J(ASSETS, "gamedata", "equip.json").get("EquipMtrlSetParam", {})
    quests = J(ASSETS, "gamedata", "quests.json")["quests"]
    items = J(ROOT, "data", "items.json")["items"]
    boss_flag = {b["id"]: b["name"] for b in J(ROOT, "data", "flags.json")["bosses"]}
    graces = (J(ASSETS, "gamedata", "graces_pos.json") or {}).get("graces", [])
    gworld = J(ASSETS, "gamedata", "graces_world.json")

    def key(gid):
        for k in (gid, gid - gid % 100, gid - gid % 10000) if gid < 0x10000000 else (gid,):
            if str(k) in items: return int(k)
        return None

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
    for e in world:
        nid, t = ("n", e["name_id"]), ("t", e["talk"])
        if MERCHANT.search(e["name"]): union(t, t); continue  # generic merchants: keyed by their talk script only
        if e["name_id"] in SOLO: union(nid, nid); continue
        union(nid, t)
        if e["talk"] // 1000000 not in NPC_CODE_FREE: union(nid, ("c", e["talk"] // 1000000))
    groups = collections.defaultdict(list)
    for e in world: groups[find(("t", e["talk"]) if MERCHANT.search(e["name"]) else ("n", e["name_id"]))].append(e)

    npcs, range_users = {}, collections.defaultdict(set)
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
        ranges = set()
        for t in talks:
            s = scripts.get(f"t{t:09d}", {})
            ranges |= {tuple(r) for r in s.get("shops", [])}
            gives = [key(LOT_CAT[c] + i) for lid in s.get("lots", []) for c, i, *_ in
                     ((lots.get("map", {}).get(str(lid)) or lots.get("enemy", {}).get(str(lid)) or {}).get("items", [])) if c in LOT_CAT]
            n.setdefault("gives", set()).update(k for k in gives if k)
        n["_ranges"] = ranges
        for r in ranges: range_users[r].add(slug)
        npcs[slug] = n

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
        return [it, max(price, 0), cur, qty, boss_flag.get(release) or (1 if release else 0)]
    nranges = {s: len(n["_ranges"]) for s, n in npcs.items()}
    def owner(r):
        users = [s for s in range_users[r] if npcs[s]["n"]["en"] != HUSKS]
        return min(users, key=lambda s: (nranges[s], s)) if users else None
    sold = collections.defaultdict(set)
    for slug, n in npcs.items():
        husks = n["n"]["en"] == HUSKS
        out, bell = [], []
        for r in sorted(n.pop("_ranges")):
            o = owner(r)
            rows = [x for x in (row(i) for i in range(r[0], r[1] + 1)) if x]
            if husks and o: bell.append([o, rows]); continue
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

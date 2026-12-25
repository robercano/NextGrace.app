#!/usr/bin/env python3
"""extract_flags.py — genera data/flags.json a partir de SaveForge (BST, gracias, jefes) y ER-Save-Editor (jefes de campo).
Uso: python tools/extract_flags.py <SaveForge/backend/db/data> <ER-Save-Editor/src/db>
"""
import json, os, re, sys
SF, ER = sys.argv[1], sys.argv[2]
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
rd = lambda p: open(p, encoding="utf-8", errors="replace").read()

bst = {}
for line in rd(os.path.join(SF, "eventflag_bst.txt")).splitlines():
    if "," in line:
        a, b = line.strip().split(",", 1); bst[int(a)] = int(b)

# graces: "0x00012944: G("Church of Elleh (Limgrave West)")" grouped under "// --- Region ---" comments
graces, region = [], ""
for line in rd(os.path.join(SF, "graces.go")).splitlines():
    m = re.match(r"\s*// --- (.+?) ---", line)
    if m: region = m.group(1); continue
    m = re.match(r"\s*(0x[0-9A-Fa-f]+):\s*([GBD])\w*\(\"([^\"]+)\"", line)
    if m:
        name = re.sub(r"\s*\([^)]*\)\s*$", "", m.group(3))
        graces.append({"id": int(m.group(1), 16), "name": name, "region": region, "boss": m.group(2) == "B"})

bosses, seen = [], set()
for m in re.finditer(r"^\s*(\d+):\s*\{Name:\s*\"([^\"]+)\",\s*Region:\s*\"([^\"]*)\"(?:,\s*Type:\s*\"(\w+)\")?(?:,\s*Remembrance:\s*(true))?", rd(os.path.join(SF, "bosses.go")), re.M):
    key = m.group(2).lower()
    seen.add(key)
    bosses.append({"id": int(m.group(1)), "name": m.group(2), "region": m.group(3), "type": m.group(4) or "", "rem": bool(m.group(5))})
for m in re.finditer(r"\((\d+),\s*\"([^\"]+)\"\)", rd(os.path.join(ER, "bosses.rs"))):
    full = m.group(2); name = re.sub(r"\s*\([^)]*\)\s*$", "", full); place = (re.search(r"\(([^)]*)\)\s*$", full) or [None, ""])[1]
    if name.lower() in seen: continue
    seen.add(name.lower())
    bosses.append({"id": int(m.group(1)), "name": name, "region": place, "type": "field", "rem": False})

# Corrections (2 Dec 2026). ER-Save-Editor lists some fights that SaveForge already has under another flag and name (the map's
# "defeated" flag vs the 9xxx boss flag): drop those duplicates. And give a region to its field bosses that came without one
# (from the map in the flag id: m18 Stranded Graveyard, m60_43_33 Weeping Peninsula, m60_50_40 Dragonbarrow, m12_03 Deeproot).
DUPLICATES = {10000850, 16000800, 13000800, 15000800, 19000810, 31220800}  # Margit, Rykard, Maliketh, Malenia, Radagon/Elden Beast, Godskin Apostle & Noble
# 11 Dec 2026: more of the same duplicates, whose names differ only in spelling ("and" vs "&", "Faram", "Edtree"...), and
# Borealis's flag: ER-Save-Editor has 1054560800, but the game sets 1254560800 (the boss lives in a large m60 tile, like the
# Night's Cavalry Duo at 1248550800; see the Souls Modding event flag list).
DUPLICATES |= {1051360800, 30010800, 30030800, 30100800, 30120800, 31030800, 31060800, 31070800, 31100800, 31110800, 31180800,
               32050800, 11000850}
FLAG_FIX = {1054560800: 1254560800}  # Borealis the Freezing Fog
REGION_FIX = {18000850: "Stranded Graveyard", 1043330800: "Weeping Peninsula", 1050400800: "Greyoll's Dragonbarrow", 12030390: "Deeproot Depths"}
# 16 Dec 2026: alternative "defeated" flags (any one set = defeated; src/pipeline.js bossDone). Lansseax sets 1037510800 if killed
# at her first spot (Abandoned Coffin) and 1041520800 at Rampartside Path (SoulSplitter Boss.cs, er-save-manager event_flags.json).
# Garris: the map's defeated flag 31190850 next to the 9249 boss flag, in case only one of them is set.
ALT_FLAGS = {1041520800: [1037510800], 9249: [31190850]}
bosses = [b for b in bosses if b["id"] not in DUPLICATES]
# 16 Dec 2026: ER-Save-Editor gives the Alabaster Lord the bare region "Evergaol"; flag 1036500800 is the Royal Grave Evergaol fight
# (Liurnia). SoulSplitter and er-save-manager call it "Onyx Lord", but the wikis name that evergaol's boss Alabaster Lord.
REGION_SET = {1036500800: "Royal Grave Evergaol"}
for b in bosses:
    b["id"] = FLAG_FIX.get(b["id"], b["id"])
    if b["id"] in REGION_SET: b["region"] = REGION_SET[b["id"]]
    if b["id"] in REGION_FIX and not b["region"]: b["region"] = REGION_FIX[b["id"]]
    if b["id"] in ALT_FLAGS: b["alt"] = ALT_FLAGS[b["id"]]

# 17 Dec 2026: when Leyndell turns to ash the game clears the Royal Capital grace flags (71100-71109) and the Ashen Capital ones
# (71120-71125) take over; a save past that point showed none of the royal ones. Every royal grace counts as visited once any
# ashen grace is lit (src/pipeline.js graceDone): they can no longer be reached, and the save no longer says which were.
ASHEN = [g["id"] for g in graces if g["region"] == "Leyndell, Ashen Capital"]
for g in graces:
    if g["region"] == "Leyndell, Royal Capital": g["alt"] = ASHEN

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from add_bosses import merge  # noqa: E402
merge(bosses)  # field bosses missing from both lists, night-only marks and labels for repeated names (25 Dec 2026)

out = {"bst": bst, "graces": graces, "bosses": bosses}
# keep the keys other scripts add (pickups, bolstering, mapRegions, blessings from tools/game/blessings_from_lots.py)
try:
    old = json.load(open(os.path.join(ROOT, "data", "flags.json"), encoding="utf-8"))
    out = {**{k: v for k, v in old.items() if k not in out}, **out}
    ent = {g["id"]: g["ent"] for g in old.get("graces", []) if "ent" in g}  # graces[].ent from tools/game/graces_from_param.py --flags
    for g in graces:
        if g["id"] in ent: g["ent"] = ent[g["id"]]
except FileNotFoundError:
    pass
json.dump(out, open(os.path.join(ROOT, "data", "flags.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print(len(bst), "bloques;", len(graces), "gracias;", len(bosses), "jefes")

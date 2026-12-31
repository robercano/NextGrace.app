#!/usr/bin/env python3
"""build_places.py — cruza el texto de ubicación de cada objeto con los lugares del mapa de la wiki.
Salida: data/places.json  {places:[{id,name,x,y,layer,group,article}], items:{itemId:[placeId,...]}, graces:{itemId:[nombre de gracia,...]}}
"""
import json, os, re, sys
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import wikilib as W  # noqa: E402
DB = json.load(open(os.path.join(ROOT, "data", "items.json"), encoding="utf-8"))["items"]
M = json.load(open(os.path.join(ROOT, "data", "map.json"), encoding="utf-8"))

SKIP_PAGES = re.compile(r"NIGHTREIGN|Network Test|Ver\. 1\.00")
REGIONS = {"limgrave", "liurnia of the lakes", "caelid", "altus plateau", "mountaintops of the giants", "weeping peninsula", "dragonbarrow", "mt. gelmir", "siofra river", "ainsel river", "deeproot depths", "lake of rot", "consecrated snowfield", "leyndell, royal capital"}

# The wiki names every Minor Erdtree marker just "Minor Erdtree" (11 trees); merged by name they all became the Limgrave one, so
# a Mt. Gelmir drop was pinned in Mistwood. Each tree is kept, tagged with the words texts use for it, and a text naming a Minor
# Erdtree gets the tree whose word sits closest to that mention ("Minor Erdtree (Mt. Gelmir)", "Caelid's Minor Erdtree"); no word, no pin.
TREES = [((3900, 1000), ["weeping peninsula", "weeping"]), ((4545, 2040), ["limgrave", "mistwood"]), ((4900, 2950), ["caelid"]),
         ((6040, 2885), ["dragonbarrow"]), ((1450, 3700), ["west liurnia", "west-liurnia", "western liurnia", "southwestern liurnia"]),
         ((2700, 4770), ["liurnia", "east liurnia"]), ((3385, 6175), ["altus plateau", "altus"]), ((4290, 6225), ["capital outskirts", "outskirts"]),
         ((2420, 6330), ["mt. gelmir", "gelmir"]), ((5650, 7050), ["consecrated snowfield", "snowfield"]), ((6195, 6990), ["mountaintops", "giants"])]
TREE_RX = re.compile(r"(?<![a-z])minor erdtree(?! (?:catacombs|church))(?![a-z])")
trees = {}  # index in TREES -> place id
# unique places (merge same name across pages; prefer markers with a layer / most specific page)
places, byname = [], {}
for m in M["markers"]:
    if SKIP_PAGES.search(m["page"]) or not m["name"]:
        continue
    k = m["name"].strip().lower()
    if k == "minor erdtree":
        t = min(range(len(TREES)), key=lambda j: (TREES[j][0][0] - m["x"]) ** 2 + (TREES[j][0][1] - m["y"]) ** 2)
        if t not in trees:
            trees[t] = len(places)
            places.append({"id": len(places), "name": m["name"].strip(), "x": m["x"], "y": m["y"], "layer": m["layer"] or "Layer_TLB",
                           "group": m["group"], "article": m["article"], "region": False})
        continue
    if k in byname:
        continue
    byname[k] = len(places)
    places.append({"id": len(places), "name": m["name"].strip(), "x": m["x"], "y": m["y"],
                   "layer": m["layer"] or ("Layer_GUGR" if m["page"] == "Item Location - Maps" and m["layer"] == "caves" else "Layer_TLB"),
                   "group": m["group"], "article": m["article"], "region": k in REGIONS})
# Two different places can share a name (Artist's Shack in Limgrave and in Liurnia): merged by name, only the first was kept. The
# far ones go in at the end (ids stay put) under the wiki article's name, "Artist's Shack (Liurnia)"; a text finds them only
# when it writes that full name, the rest go in data/overrides/item_places.json.
for m in M["markers"]:
    n, art = (m["name"] or "").strip(), (m["article"] or "").strip()
    first = byname.get(n.lower())
    if m["page"] != "ELDEN RING" or first is None or not art.startswith(n + " (") or art.lower() in byname:
        continue
    if (places[first]["x"] - m["x"]) ** 2 + (places[first]["y"] - m["y"]) ** 2 < 250 ** 2:
        continue
    byname[art.lower()] = len(places)
    places.append({"id": len(places), "name": art, "x": m["x"], "y": m["y"], "layer": m["layer"] or "Layer_TLB", "group": m["group"],
                   "article": art, "region": False})
# longest names first so "Church of Elleh" wins over "Elleh"
names = sorted(byname.items(), key=lambda kv: -len(kv[0]))
pat = [(re.compile(r"(?<![a-z])" + re.escape(n) + r"(?![a-z])"), i) for n, i in names if len(n) >= 4]

items, stats = {}, {"with_loc": 0, "matched": 0, "specific": 0}
for sid, e in DB.items():
    loc = (e.get("loc") or "").lower()
    if not loc:
        continue
    stats["with_loc"] += 1
    hits = []
    for mt in TREE_RX.finditer(loc):  # which tree: the region word closest to this mention, within 80 characters
        best = None
        for j, (_, words) in enumerate(TREES):
            for w in words:
                for wm in re.finditer(r"(?<![a-z])" + re.escape(w) + r"(?![a-z])", loc):
                    d = wm.start() - mt.end() if wm.start() >= mt.end() else mt.start() - wm.end()
                    if 0 <= d <= 80 and j in trees and (best is None or (d, -len(w)) < best[0]):
                        best = ((d, -len(w)), j)
        if best and trees[best[1]] not in hits:
            hits.append(trees[best[1]])
    for rx, i in pat:
        if rx.search(loc):
            hits.append(i)
            # blank the match so a shorter name inside it ("Castle Morne" in "Castle Morne Rampart") is not a second place
            loc = rx.sub(lambda m: " " * len(m.group(0)), loc)
    if hits:
        stats["matched"] += 1
        spec = [i for i in hits if not places[i]["region"]]
        if spec:
            stats["specific"] += 1
        items[sid] = (spec or hits)[:4]
# reviewed pins (data/overrides/item_places.json) replace the ones found in the text
def place_id(name):
    t = re.fullmatch(r"Minor Erdtree \((.+)\)", name)
    if t:
        return trees[next(j for j, (_, words) in enumerate(TREES) if t.group(1) in words)]
    return byname[name.lower()]
over = {k: v for k, v in W.load_json("data/overrides/item_places.json").items() if not k.startswith("_")}
# a site of grace that is no wiki place has its position only in the private game data: map.html adds it from "graces"
gnames = {g["name"] for g in W.load_json("data/flags.json")["graces"]}
def is_place(n):
    return n.startswith("Minor Erdtree (") or n.lower() in byname
bad = [n for v in over.values() for n in v if not is_place(n) and n not in gnames]
if bad:
    sys.exit("item_places.json names unknown places: " + ", ".join(bad))
used, graces = set(), {}
for sid, e in DB.items():
    k = e["n"] if e["n"] in over else W.base_name(e["n"], e.get("k"), sid)
    if k in over:
        items[sid] = [place_id(n) for n in over[k] if is_place(n)]
        if any(not is_place(n) for n in over[k]):
            graces[sid] = [n for n in over[k] if not is_place(n)]
        used.add(k)
if set(over) - used:
    sys.exit("item_places.json names unknown items: " + ", ".join(sorted(set(over) - used)))
json.dump({"places": places, "items": items, "graces": graces}, open(os.path.join(ROOT, "data", "places.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print(f"{len(places)} lugares; objetos con texto de ubicación {stats['with_loc']}, con lugar {stats['matched']}, con lugar concreto (no solo región) {stats['specific']}")

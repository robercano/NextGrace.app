#!/usr/bin/env python3
"""
itemguide_from_gamesrc.py — per-item facts for the guide page (guide.html), from what is already extracted: shop prices
(ShopLineupParam via gamesrc/itemlots.json), exact spots on the map (gamedata/pickups_pos.json), and whether an NPC talk
script or a map event hands it out (item lots awarded in gamesrc/talk/index.json and gamesrc/events/index.json).
Facts only, no game text. Runs anywhere (cloud included); reads and writes the private assets repo.

Output: <assets>/gamedata/itemguide.json = {"<items.json id>": {"shop": [runes…], "spots": n, "npc": n, "event": n}}
(served as /gamedata/itemguide.json, see GAMEDATA_PUBLIC in worker/index.js).

  python tools/game/itemguide_from_gamesrc.py
"""
import collections, json, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gamefiles import ASSETS, GAMESRC, write_json  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
LOT_CAT = {1: 0x40000000, 2: 0, 3: 0x10000000, 4: 0x20000000, 5: 0x80000000}   # ItemLotParam lotItemCategory
SHOP_TYPE = {0: 0, 1: 0x10000000, 2: 0x20000000, 3: 0x40000000, 4: 0x80000000}  # ShopLineupParam equipType


def main():
    items = json.load(open(os.path.join(ROOT, "data", "items.json"), encoding="utf-8"))["items"]
    lots = json.load(open(os.path.join(GAMESRC, "itemlots.json"), encoding="utf-8"))
    talk = json.load(open(os.path.join(GAMESRC, "talk", "index.json"), encoding="utf-8"))
    ev = json.load(open(os.path.join(GAMESRC, "events", "index.json"), encoding="utf-8"))
    pk = json.load(open(os.path.join(ASSETS, "gamedata", "pickups_pos.json"), encoding="utf-8"))["pickups"]

    def key(gid):
        """items.json key for a game id with offset; weapons fall back to their base (no level / affinity)."""
        for k in (gid, gid - gid % 100, gid - gid % 10000) if gid < 0x10000000 else (gid,):
            if str(k) in items: return str(k)
        return None
    out = collections.defaultdict(lambda: {"shop": set(), "spots": 0, "npc": 0, "event": 0})
    for typ, gid, price, *_ in lots.get("shop", {}).values():
        k = key(SHOP_TYPE.get(typ, -1) + gid) if typ in SHOP_TYPE and gid > 0 else None
        if k and price >= 0: out[k]["shop"].add(price)
    for p in pk:
        for x in p["items"]:
            k = key(x["id"])
            if k: out[k]["spots"] += 1

    def lot_items(lid):
        l = lots.get("map", {}).get(str(lid)) or lots.get("enemy", {}).get(str(lid))
        return [key(LOT_CAT[c] + i) for c, i, *_ in (l["items"] if l else []) if c in LOT_CAT]
    for s in talk["scripts"].values():
        for lid in s.get("lots", []):
            for k in filter(None, lot_items(lid)): out[k]["npc"] += 1
    for lid in ev.get("lots", {}):
        for k in filter(None, lot_items(int(lid))): out[k]["event"] += 1
    res = {k: {f: (sorted(v) if isinstance(v, set) else v) for f, v in d.items() if v} for k, d in sorted(out.items(), key=lambda kv: int(kv[0]))}
    size = write_json(os.path.join(ASSETS, "gamedata", "itemguide.json"), res)
    c = collections.Counter(f for d in res.values() for f in d)
    print(f"itemguide.json: {len(res)} items ({dict(c)}), {size // 1024} KB")


if __name__ == "__main__":
    main()

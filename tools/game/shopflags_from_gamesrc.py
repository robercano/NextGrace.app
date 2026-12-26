#!/usr/bin/env python3
"""
shopflags_from_gamesrc.py — which event flag says "this one-off shop item was bought", so an item the character bought and no
longer holds (sold, altered…) counts as obtained (src/pipeline.js → progress.bought). Runs anywhere.

Also "merchants": {"<Bell Bearing item id>": [flag of the bearing picked up, flag of its merchant dead]}, so a bearing that is
missing can be told apart: merchant alive, or dead with the bearing never picked up (progress.merchants).

Input: <assets>/gamesrc/itemlots.json (ShopLineupParam rows), gamesrc/events + gamesrc/talk/index.json, gamedata/npcguide.json
(which bearing is whose), data/items.json.
Output: a "shops" key inside <assets>/gamedata/pickups_pos.json: {"<item id>": [stock flag…]} (that file, and not one of its
own, because every installed desktop companion already downloads it). calibrate_map.py keeps the key when it rewrites the file.

Only rows that sell a single unit: the game sets their stock flag on purchase, and the Twin Maiden Husks sell a dead merchant's
stock from the same rows, so it does not matter who sold it. Flags shared with another item are skipped (they prove nothing).
"""
import collections, glob, json, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gamefiles import ASSETS, GAMESRC  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SHOP_TYPE = {0: 0, 1: 0x10000000, 2: 0x20000000, 3: 0x40000000, 4: 0x80000000}  # ShopLineupParam equipType
LOT_CAT = {1: 0x40000000, 2: 0, 3: 0x10000000, 4: 0x20000000, 5: 0x80000000}   # ItemLotParam lotItemCategory


def shop_flags(lots, items):
    rows, out = lots["shop"], collections.defaultdict(set)
    gid = lambda r: SHOP_TYPE[r[0]] + r[1] if r[0] in SHOP_TYPE else None

    def proves(flag, item):
        for ref in lots["by_flag"].get(str(flag), []):
            kind, n = ref.split(":")
            if kind == "shop":
                if rows[n][3] == flag and gid(rows[n]) != item: return False
            elif item not in [LOT_CAT.get(c, 0) + i for c, i, *_ in lots[kind][n]["items"]]: return False
        return True
    for r in rows.values():
        item, flag, qty = gid(r), r[3], r[5]
        if flag and qty == 1 and str(item) in items and proves(flag, item): out[item].add(flag)
    return {str(k): sorted(v) for k, v in sorted(out.items())}


def merchant_flags(lots):
    """The dead flag is the second argument of common event 90005702 (entity, dead, first, last) in the merchant's map; it sits
    among the 4xxx state flags his own talk script checks."""
    J = lambda *p: json.load(open(os.path.join(*p), encoding="utf-8"))
    dead = set()
    for f in glob.glob(os.path.join(GAMESRC, "events", "*.json")):
        evs = J(f).get("events")
        for ev in evs.values() if isinstance(evs, dict) else ():
            for ins in ev.get("instrs", []):
                if ins[0] == 2000 and len(ins[2]) > 2 and ins[2][1] == 90005702: dead.add(ins[2][2][1])
    picked = {}
    for lot in lots["map"].values():
        for c, i, *_ in lot["items"]:
            if c == 1 and lot["flag"]: picked.setdefault(LOT_CAT[c] + i, lot["flag"])
    npcs, scripts, out = J(ASSETS, "gamedata", "npcguide.json")["npcs"], J(GAMESRC, "talk", "index.json")["scripts"], {}
    for owner, _rows, *bearing in npcs["twin-maiden-husks"]["bell"]:
        if not bearing: continue
        d = [x for x in scripts[f"t{npcs[owner]['talk'][0]}"]["flags_check"] if x in dead]
        assert len(d) == 1 and bearing[0] in picked, (owner, d)
        out[str(bearing[0])] = [picked[bearing[0]], d[0]]
    return out


def main():
    items = json.load(open(os.path.join(ROOT, "data", "items.json"), encoding="utf-8"))["items"]
    lots = json.load(open(os.path.join(GAMESRC, "itemlots.json"), encoding="utf-8"))
    path = os.path.join(ASSETS, "gamedata", "pickups_pos.json")
    pos = json.load(open(path, encoding="utf-8"))
    pos["shops"], pos["merchants"] = shop_flags(lots, items), merchant_flags(lots)
    with open(path, "w", encoding="utf-8") as f: json.dump(pos, f, ensure_ascii=False, indent=0)
    print(f"pickups_pos.json: {len(pos['shops'])} shop items with a purchase flag, {len(pos['merchants'])} merchants")


if __name__ == "__main__":
    main()

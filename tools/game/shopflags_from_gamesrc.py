#!/usr/bin/env python3
"""
shopflags_from_gamesrc.py — which event flag says "this one-off shop item was bought", so an item the character bought and no
longer holds (sold, altered…) counts as obtained (src/pipeline.js → progress.bought). Runs anywhere.

Input: <assets>/gamesrc/itemlots.json (ShopLineupParam rows), data/items.json.
Output: a "shops" key inside <assets>/gamedata/pickups_pos.json: {"<item id>": [stock flag…]} (that file, and not one of its
own, because every installed desktop companion already downloads it). calibrate_map.py keeps the key when it rewrites the file.

Only rows that sell a single unit: the game sets their stock flag on purchase, and the Twin Maiden Husks sell a dead merchant's
stock from the same rows, so it does not matter who sold it. Flags shared with another item are skipped (they prove nothing).
"""
import collections, json, os, sys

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


def main():
    items = json.load(open(os.path.join(ROOT, "data", "items.json"), encoding="utf-8"))["items"]
    lots = json.load(open(os.path.join(GAMESRC, "itemlots.json"), encoding="utf-8"))
    path = os.path.join(ASSETS, "gamedata", "pickups_pos.json")
    pos = json.load(open(path, encoding="utf-8"))
    pos["shops"] = shop_flags(lots, items)
    with open(path, "w", encoding="utf-8") as f: json.dump(pos, f, ensure_ascii=False, indent=0)
    print(f"pickups_pos.json: {len(pos['shops'])} shop items with a purchase flag")


if __name__ == "__main__":
    main()

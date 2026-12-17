#!/usr/bin/env python3
"""
itemlots_from_params.py — item lots and shop rows from the params, so the talk/event indexes (gamesrc/talk/index.json,
gamesrc/events/index.json: "AwardItemLot(103200)") can be turned into "gives item X and sets flag 400xxx", and quest steps
that use an item-acquisition flag can be checked against the game. See tools/game/README.md §5.

Input: a folder with the CSVs params_from_regulation.py writes (kept outside every repo):
  ItemLotParam_map.csv, ItemLotParam_enemy.csv, ShopLineupParam.csv   (any of them may be missing)

Output (private assets repo): <assets>/gamesrc/itemlots.json
  {"map": {"<lot>": {"flag": f, "items": [[category, id, count, flag]...]}}, "enemy": {...},
   "shop": {"<row>": [equipType, equipId, price, stock flag, release flag, quantity, costType, mtrlId]},
   "by_flag": {"<flag>": ["map:<lot>" | "enemy:<lot>" | "shop:<row>"...]}}
Category (lots): 1 goods, 2 weapon, 3 armor, 4 talisman, 5 ash of war (as in the param). equipType (shops): 0 weapon,
1 armor, 2 talisman, 3 goods, 4 ash of war. costType: 0 runes, 1 dragon hearts, 2 starlight shards, 4 lost ashes of war,
5 Heart of Bayle; mtrlId: EquipMtrlSetParam row of an exchange (Enia's remembrances, Boc's alterations), -1 if none.

  py tools\\game\\params_from_regulation.py "C:\\...\\Game\\regulation.bin" C:\\ng-work ItemLotParam_map ItemLotParam_enemy ShopLineupParam
  py tools\\game\\itemlots_from_params.py C:\\ng-work
"""
import argparse, collections, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gamefiles import GAMESRC, read_param_csv, write_json  # noqa: E402


def num(v, default=0):
    try: return int(float(v))
    except (TypeError, ValueError): return default


def lots(path):
    out = {}
    for lid, r in read_param_csv(path).items():
        items = []
        for i in range(1, 9):
            iid, cat = num(r.get(f"lotItemId{i:02d}")), num(r.get(f"lotItemCategory{i:02d}"))
            if iid > 0 and cat > 0:
                items.append([cat, iid, num(r.get(f"lotItemNum{i:02d}"), 1) or 1, num(r.get(f"getItemFlagId{i:02d}"))])
        flag = num(r.get("getItemFlagId"))
        if items or flag: out[str(lid)] = {"flag": flag, "items": items}
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("csvdir", help="folder with ItemLotParam_map.csv, ItemLotParam_enemy.csv, ShopLineupParam.csv")
    ap.add_argument("--out", default=os.path.join(GAMESRC, "itemlots.json"))
    a = ap.parse_args()
    res, by_flag = {}, collections.defaultdict(list)
    for key, name in (("map", "ItemLotParam_map"), ("enemy", "ItemLotParam_enemy")):
        p = os.path.join(a.csvdir, name + ".csv")
        if not os.path.exists(p): print(f"  {name}.csv not found, skipped"); continue
        res[key] = lots(p)
        for lid, l in res[key].items():
            for f in {l["flag"], *(it[3] for it in l["items"])} - {0}: by_flag[str(f)].append(f"{key}:{lid}")
        print(f"{name}: {len(res[key])} lots")
    p = os.path.join(a.csvdir, "ShopLineupParam.csv")
    if os.path.exists(p):
        shop = {}
        for rid, r in read_param_csv(p).items():
            row = [num(r.get("equipType")), num(r.get("equipId")), num(r.get("value"), -1), num(r.get("eventFlag_forStock")),
                   num(r.get("eventFlag_forRelease")), num(r.get("sellQuantity"), -1), num(r.get("costType")), num(r.get("mtrlId"), -1)]
            shop[str(rid)] = row
            for f in {row[3], row[4]} - {0}: by_flag[str(f)].append(f"shop:{rid}")
        res["shop"] = shop
        print(f"ShopLineupParam: {len(shop)} rows")
    else: print("  ShopLineupParam.csv not found, skipped")
    if not res: raise SystemExit("no CSV found in " + a.csvdir)
    res["by_flag"] = dict(sorted(by_flag.items(), key=lambda kv: int(kv[0])))
    size = write_json(a.out, res)
    print(f"{len(res['by_flag'])} flags → {a.out} ({size // 1024} KB)")


if __name__ == "__main__":
    main()

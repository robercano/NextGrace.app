#!/usr/bin/env python3
"""
gone_from_gamesrc.py — items that are lost when Leyndell burns, from the game data instead of a hand list.

The game keeps two copies of the capital: map m11_00 (Royal) and m11_05 (Ashen). Defeating Maliketh swaps one for the other
(event common/900). An item whose every source (treasure, enemy lot, lot an event awards, shop row) belongs to m11_00 can
no longer be got from then on. An item with any other source, or with one this script cannot place, is left out: a wrong
rule would hide a real pickup. Cross-checked on 31 Dec 2026 with the list of Fextralife's Leyndell page.

  python tools/game/gone_from_gamesrc.py [--world DIR] [--check]

Reads <assets>/gamesrc (itemlots, events/index, drops_pos) and pickups_world.json + entities_world.json, which only exist on
the PC that extracted them (<assets>/gamedata, or DIR). Rewrites the rule tagged "auto": "leyndell" of data/unobtainable.json:
  "items": names; "flags": {name: lot flag}: once set the character did pick it up, so it is not "gone" (it was sold or lost).
"""
import collections, json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE)); sys.path.insert(0, HERE)
import calibrate_map as CM  # noqa: E402

ASSETS = os.path.dirname(CM.OUT); ROYAL, DST = "m11_00_00_00", os.path.join(ROOT, "data", "unobtainable.json")
CATS = {"melee_armaments", "ranged_and_catalysts", "shields", "head", "chest", "arms", "legs", "talismans", "ashes_of_war", "ashes", "sorceries", "incantations", "key_items"}

def main():
    load = lambda *p: json.load(open(os.path.join(*p), encoding="utf-8"))
    world = sys.argv[sys.argv.index("--world") + 1] if "--world" in sys.argv else CM.OUT
    db, lots = CM.load("data/items.json")["items"], load(ASSETS, "gamesrc", "itemlots.json")
    calls, drops = load(ASSETS, "gamesrc", "events", "index.json")["lots"], load(ASSETS, "gamesrc", "drops_pos.json")
    where = collections.defaultdict(set)  # (table, lot) → maps
    for p in load(world, "pickups_world.json"):  # raw on purpose: calibrate_map's clean_pickups drops the Ashen twin of a treasure
        if not CM.is_zero(p): where["map", p["lot"]].add(p["map"])
    for e in load(world, "entities_world.json"):
        for lot, table in zip(drops["npc"].get(str(e.get("npc")), ()), ("enemy", "map")):
            if lot > 0: where[table, lot].add(e["map"])
    for lot, evs in calls.items():
        for ev in evs: where["map", int(lot)].add(ev.split("@")[1].split("/")[0] if "@" in ev else ev.split("/")[0])
    def maps(table, lot):  # a row without a user of its own belongs to the chain that starts a few ids before
        for n in range(lot, lot - 12, -1):
            if where.get((table, n)): return where[table, n]
            if str(n - 1) not in lots[table]: break
        return {"?"}
    src = collections.defaultdict(list)
    for table in ("map", "enemy"):
        for lot, row in lots[table].items():
            for cat, iid, *_ in row["items"]:
                if cat == 6 and str(iid) in drops["custom"]:
                    w, gem, _lv = drops["custom"][str(iid)]; ids = [w] + ([0x80000000 + gem] if gem > 0 else [])
                else: ids = [CM.CAT[cat] + iid] if cat in CM.CAT and iid > 0 else []
                for i in ids: src[i].append((maps(table, int(lot)), row["flag"]))
    # shop rows: [equipType, id, …, mtrlId]; a tailoring row (material 900xxx = the altered garment itself) is not a source
    sold = {({0: 0, 1: 0x10000000, 2: 0x20000000, 3: 0x40000000}.get(r[0], -1) + r[1]) for r in lots["shop"].values() if r[7] < 900000}
    out = {}
    for i, ss in src.items():
        e = db.get(str(i))
        if not e or e.get("f") or e["c"] not in CATS or i in sold: continue
        if set().union(*[m for m, _ in ss]) == {ROYAL}: out[e["n"]] = next((f for _, f in ss if f), 0)
    items = sorted(out); print(f"{len(items)} items only in {ROYAL}: {', '.join(items)}")
    d = load(DST); hand = {n for r in d["rules"] if r.get("auto") != "leyndell" for n in r["items"] if r["when"] == {"boss": "Maliketh, the Black Blade"}}
    items = [n for n in items if n not in hand]
    rule = {"auto": "leyndell", "items": items, "flags": {n: out[n] for n in items if out[n]}, "when": {"boss": "Maliketh, the Black Blade"},
            "why": {"es": "Solo estaba en Leyndell, Royal Capital, y la ciudad ya es la Capital en Cenizas.", "en": "It was only in Leyndell, Royal Capital, and the city is now the Ashen Capital."}}
    new = {**d, "rules": [r for r in d["rules"] if r.get("auto") != "leyndell"] + [rule]}
    if "--check" in sys.argv: print("up to date" if new == d else "data/unobtainable.json is out of date"); sys.exit(new != d)
    with open(DST, "w", encoding="utf-8") as f: json.dump(new, f, ensure_ascii=False, indent=2); f.write("\n")

if __name__ == "__main__":
    main()

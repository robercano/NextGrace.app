#!/usr/bin/env python3
"""
reqs_from_equip.py — the numbers of data/reqs.json (from the wiki) that the game contradicts, written as overrides.

  python tools/game/reqs_from_equip.py [--check]     then: python tools/fetch_reqs.py --apply-only

Compares every spell (requirements, FP, memory slots) and every weapon (requirements, weight) of data/reqs.json with
<assets>/gamedata/equip.json (Magic and EquipParamWeapon of the current regulation.bin, tools/game/equip_from_params.py) and adds
the game's values to data/overrides/reqs.json, which always wins over the wiki. Runs anywhere; rerun it after a game patch.
"""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import calibrate_map as CM  # noqa: E402

def main():
    eq, db, reqs = CM.load("gamedata/equip.json"), CM.load("data/items.json")["items"], CM.load("data/reqs.json")
    ids = {}
    for k, e in db.items():
        if e["k"] == "weapon" or e["c"] in ("sorceries", "incantations"): ids.setdefault(e["n"], int(k))
    path = os.path.join(CM.ROOT, "data", "overrides", "reqs.json"); ov, n = json.load(open(path, encoding="utf-8")), 0
    def put(kind, name, new):
        nonlocal n
        cur = reqs[kind][name]; diff = {k: v for k, v in new.items() if cur.get(k) != v}
        if not diff: return
        n += 1; print(f"{name}: " + ", ".join(f"{k} {cur.get(k)} → {v}" for k, v in diff.items()))
        ov.setdefault(kind, {}).setdefault(name, {}).update(diff)
    for name in reqs["spells"]:
        m = eq["Magic"].get(str(ids.get(name, 0) - 0x40000000))
        if m: put("spells", name, {"req": {"int": m["requirementIntellect"], "fai": m["requirementFaith"], "arc": m["requirementLuck"]}, "fp": m["mp"], "slots": m["slotLength"]})
    for name in reqs["weapons"]:
        w = eq["EquipParamWeapon"].get(str(ids.get(name)))
        if w: put("weapons", name, {"req": {"str": w["properStrength"], "dex": w["properAgility"], "int": w["properMagic"], "fai": w["properFaith"], "arc": w["properLuck"]}, "weight": w["weight"]})
    print(f"{n} entries differ from the game")
    if "--check" in sys.argv: sys.exit(n > 0)
    with open(path, "w", encoding="utf-8") as f: json.dump(ov, f, ensure_ascii=False, indent=1); f.write("\n")

if __name__ == "__main__":
    main()

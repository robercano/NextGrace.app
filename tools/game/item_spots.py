#!/usr/bin/env python3
"""
item_spots.py — the exact spot of the items that are not lying in the world but that the game ties to ONE source with a
position: a boss's reward, an enemy an event watches (the scarabs that carry Ashes of War and spells), an invader, or an
enemy that stands in at most 4 places and has the item in its own lot. Runs anywhere (no game files): it only reads the
private assets repo.

  python tools/game/item_spots.py            # writes <assets>/gamedata/item_spots.json
  python tools/game/item_spots.py --check    # regenerates in memory and fails if the published file differs or a rule breaks

Inputs (assets repo): gamesrc/itemlots.json (lots), gamesrc/events/index.json (which event awards which lot, with the
arguments of the call), gamesrc/drops_pos.json (tools/game/drops_from_msb.py, run on the PC: entities and enemies in map
pixels), gamedata/bosses_pos.json, gamedata/pickups_pos.json; and data/items.json.

How a lot gets its spot (the item's wiki text is never used: it names Gaius for a greave an archer drops):
  common/1100, common/1200 [boss flag, lot…]            the boss with that flag (gamedata/bosses_pos.json)
  common_func 90005860/861/880 [flag, …, lot…]          field boss: same, or the enemy with that entity id in the caller's map
  common_func 90005300/301 [flag, enemy, lot…]          the enemy whose death hands the lot out (scarabs, named enemies)
  common_func 90005792 [flag, …, …, invader, lot…]      the invader
  NpcParam itemLotId_enemy / itemLotId_map              an enemy (not a human NPC, model c0000) standing in ≤ 4 places
An entity only counts when it stands in the map file that makes the call. Anything else (NPC gifts, shops, random drops of
common enemies, events with no entity) is left to the other sources of the map, so this file only holds what is certain.

Output: gamedata/item_spots.json
  { "items": { "<item id>": [[x, y, layer, how, who]...] } }   how: boss | enemy | invader | drop; who: boss name, enemy
                                                               model, or the chance in percent for a drop
Items that also lie in the world as a treasure (gamedata/pickups_pos.json) are left out: the map already pins them there.
"""
import collections, json, math, os, sys

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
ASSETS = os.environ.get("NEXTGRACE_ASSETS") or os.path.join(os.path.dirname(ROOT), "nextgrace-assets")
OFF = {1: 0x40000000, 2: 0, 3: 0x10000000, 4: 0x20000000, 5: 0x80000000}
BOSS_FN = {"common/1100", "common/1200", "common_func/90005860", "common_func/90005861", "common_func/90005880"}
ENEMY_FN = {"common_func/90005300", "common_func/90005301"}
MAX_PLACES, MERGE = 4, 40  # an enemy type in more places is a random drop, not a spot; spots closer than 40 px are one


def J(*p):
    with open(os.path.join(*p), encoding="utf-8") as f: return json.load(f)


def base_id(i):
    """A weapon's catalogue id (no upgrade level / affinity)."""
    return i - i % 10000 if i < 0x10000000 else i


def build():
    lots = J(ASSETS, "gamesrc", "itemlots.json")["map"]; idx = J(ASSETS, "gamesrc", "events", "index.json")
    dp = J(ASSETS, "gamesrc", "drops_pos.json"); bosses = {b["flag"]: b for b in J(ASSETS, "gamedata", "bosses_pos.json")["bosses"]}
    picked = {x["id"] for p in J(ASSETS, "gamedata", "pickups_pos.json")["pickups"] for x in p["items"]}
    known = {int(i) for i in J(ROOT, "data", "items.json")["items"]}
    custom = {int(k): v for k, v in dp.get("custom", {}).items()}
    ents, groups = dp["entities"], dp["groups"]
    mk = lambda m: m[:9]  # m60_43_36_00 and its variant m60_43_36_10 are the same place

    def in_map(eid, caller):
        rows = [(r[0], r[1], r[2], r[5]) for r in ents.get(str(eid), []) if r[4] == "e" and mk(r[3]) == mk(caller)]
        return rows or [(r[0], r[1], r[2], r[5]) for r in groups.get(str(eid), []) if mk(r[3]) == mk(caller)]

    def award(lot, ref):
        """→ ([(x, y, layer, who)], how) for one event reference of a lot, or ([], None)."""
        if "@" not in ref: return [], None
        fn, caller = ref.split("@"); cmap = caller.split("/")[0]
        for c in idx["calls"].get(fn, []):
            if c[0] != caller or lot not in c[2]: continue
            a = c[2]
            if fn in BOSS_FN:
                for i in [a[0]] + a[2:4]:
                    if i in bosses: b = bosses[i]; return [(b["x"], b["y"], b["layer"], b["name"])], "boss"
                    if cmap.startswith("m") and in_map(i, cmap): return in_map(i, cmap), "boss"
            elif fn in ENEMY_FN:
                for i in a[:2]:
                    if in_map(i, cmap): return in_map(i, cmap), "enemy"
            elif fn == "common_func/90005792" and len(a) > 3 and in_map(a[3], cmap): return in_map(a[3], cmap), "invader"
        return [], None

    out = collections.defaultdict(list)
    def add(iid, x, y, layer, how, who):
        iid = base_id(iid)
        if iid in picked or iid not in known: return
        for s in out[iid]:
            if s[2] == layer and math.hypot(s[0] - x, s[1] - y) < MERGE: return
        out[iid].append([round(x, 1), round(y, 1), layer, how, who])

    def items_of(lot):
        for c, i, _n, _f in lots[lot]["items"]:
            if c in OFF: yield OFF[c] + i
            elif c == 6 and i in custom:  # a weapon with its Ash of War mounted: both
                yield custom[i][0]
                if custom[i][1] > 0: yield OFF[5] + custom[i][1]

    for lot, refs in idx["lots"].items():
        rows = []; l = int(lot)
        while str(l) in lots: rows.append(str(l)); l += 1  # lot+1… are the rest of the same award
        for ref in refs:
            spots, how = award(int(lot), ref)
            for x, y, layer, who in spots:
                for r in rows:
                    for iid in items_of(r): add(iid, x, y, layer, how, who)

    # enemies with the item in their own lot, standing in few places
    where = collections.defaultdict(set)
    for npc, x, y, layer, _m, _eid, model, entr in dp["enemies"]:
        if not entr: where[npc].add((round(x / 3), round(y / 3), layer, x, y, model))
    drops = collections.defaultdict(dict)  # item → {npc: best chance}
    for npc, (le, lm) in dp["npc"].items():
        for tbl, l0 in (("enemy", le), ("map", lm)):
            l = l0
            while str(l) in dp["lots"][tbl]:
                for iid, _n, pct in dp["lots"][tbl][str(l)]:
                    b = base_id(iid); drops[b][int(npc)] = max(pct, drops[b].get(int(npc), 0))
                l += 1
    for iid, by in drops.items():
        pts = {}
        for npc, pct in by.items():
            for k3x, k3y, layer, x, y, model in sorted(where.get(npc, ())):
                if model != "c0000": pts[(k3x, k3y, layer)] = (x, y, layer, pct)
        if not pts or len(pts) > MAX_PLACES: continue
        if any(m == "c0000" for npc in by for *_, m in where.get(npc, ())): continue  # a human NPC also carries it: not ours to decide
        for x, y, layer, pct in sorted(pts.values()): add(iid, x, y, layer, "drop", pct)
    return {str(k): v for k, v in sorted(out.items()) if v}


def main():
    items = build(); dst = os.path.join(ASSETS, "gamedata", "item_spots.json")
    n = sum(len(v) for v in items.values()); kinds = collections.Counter(s[3] for v in items.values() for s in v)
    for iid, spots in items.items():
        for x, y, layer, how, who in spots:
            assert layer in ("Layer_TLB", "Layer_GUGR", "Layer_SOTE") and how in ("boss", "enemy", "invader", "drop"), (iid, spots)
    if "--check" in sys.argv:
        old = J(dst)["items"]
        diff = [k for k in set(old) | set(items) if old.get(k) != items.get(k)]
        if diff: sys.exit(f"gamedata/item_spots.json differs from the game data for {len(diff)} items: {sorted(diff)[:10]}")
        print(f"ok: {len(items)} items, {n} spots match the game data"); return
    with open(dst, "w", encoding="utf-8") as f:
        json.dump({"_source": "events and enemy lots of the game (tools/game/item_spots.py): boss rewards, enemies an event watches, invaders, enemies in at most 4 places", "items": items}, f, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(items)} items, {n} spots {dict(kinds)} → {dst}")


if __name__ == "__main__":
    main()

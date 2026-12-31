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
An entity only counts when it stands in the map file that makes the call. Items none of those rules place get a second
pass, less direct but still read from the game (how: gift | npc | event):
  common_func 90005750 [asset or NPC, action, lot…]     gift: the body, bundle or NPC you interact with to receive the lot
  a talk script that awards the lot                     gift: the NPC of that script, when it stands in one place only
  a human NPC (model c0000) with the item in its lot    npc: where that NPC or invader stands, when it is one place
  any other event of a map file                         event: the enemies (else assets) of that map the event names, when
                                                        they all stand within 150 px; also reached through a flag the
                                                        awarding call only checks (90005774: the invader that sets it)
Shops, random drops of common enemies and whatever stays ambiguous are left to the other sources of the map.

Output: gamedata/item_spots.json
  { "items": { "<item id>": [[x, y, layer, how, who]...] } }   how: boss | enemy | invader | drop | gift | npc | event;
                                                               who: boss or NPC name, enemy model, or the chance in
                                                               percent for a drop
Items that also lie in the world as a treasure (gamedata/pickups_pos.json) are left out: the map already pins them there.

Second output, gamedata/enemy_drops_pos.json: the random drops, which have no spot (the map's "Sin punto fijo" list and its
"Ver dónde hay" view). Every catalogue item an enemy (not a human NPC) has in its lot and that got no spot above:
  { "groups": [{ "who": "<enemy name(s)>", "pts": [[x, y, layer]...] }],      the enemies that share the same lots
    "items": { "<item id>": [group, lowest chance %, highest chance %] } }
The enemy names come from MODEL_NAMES below (written by hand per character model; a model not listed gets no name).
"""
import collections, json, math, os, sys

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
ASSETS = os.environ.get("NEXTGRACE_ASSETS") or os.path.join(os.path.dirname(ROOT), "nextgrace-assets")
OFF = {1: 0x40000000, 2: 0, 3: 0x10000000, 4: 0x20000000, 5: 0x80000000}
BOSS_FN = {"common/1100", "common/1200", "common_func/90005860", "common_func/90005861", "common_func/90005880"}
ENEMY_FN = {"common_func/90005300", "common_func/90005301"}
MAX_PLACES, MERGE = 4, 40  # an enemy type in more places is a random drop, not a spot; spots closer than 40 px are one


# character model → the enemy's English name (by hand: the game has no name for common enemies)
MODEL_NAMES = {
    "c2140": "Omen", "c3000": "Exile Soldier", "c3010": "Banished Knight", "c3020": "Large Exile Soldier", "c3060": "Skeleton", "c3070": "Dominula Celebrant",
    "c3080": "Imp", "c3170": "Albinauric Archer", "c3300": "Nox Monk / Swordstress", "c3360": "Ancestral Follower", "c3370": "Ancestral Follower Shaman",
    "c3450": "Misbegotten", "c3451": "Scaly Misbegotten", "c3470": "Second-Generation Albinauric", "c3471": "Large Second-Generation Albinauric",
    "c3500": "Skeleton", "c3510": "Skeleton", "c3610": "Oracle Envoy", "c3620": "Large Oracle Envoy", "c3650": "Erdtree Guardian", "c3660": "Commoner",
    "c3670": "First-Generation Albinauric", "c3700": "Depraved Perfumer", "c3701": "Perfumer", "c3702": "Glintstone Sorcerer", "c3703": "Page",
    "c3704": "Battlemage", "c3750": "Clayman", "c3800": "Cleanrot Knight", "c3810": "Kindred of Rot", "c3850": "Marionette Soldier", "c3860": "Avionette Soldier",
    "c3900": "Fire Monk", "c3950": "Man-Serpent", "c3970": "Azula Beastman", "c4050": "Kaiden Sellsword", "c4100": "Demi-Human", "c4101": "Large Demi-Human",
    "c4110": "Small Demi-Human", "c4120": "Demi-Human Chief", "c4210": "Warhawk", "c4230": "Land Octopus", "c4260": "Erdtree Burial Watchdog",
    "c4300": "Wandering Noble", "c4311": "Godrick Soldier", "c4312": "Raya Lucaria Soldier", "c4313": "Leyndell Soldier", "c4314": "Radahn Soldier",
    "c4315": "Mausoleum Soldier", "c4316": "Haligtree Soldier", "c4321": "Vulgar Militia", "c4340": "Mad Pumpkin Head", "c4351": "Godrick Knight",
    "c4352": "Cuckoo Knight", "c4353": "Leyndell Knight", "c4354": "Redmane Knight", "c4355": "Mausoleum Knight", "c4356": "Haligtree Knight",
    "c4371": "Godrick Foot Soldier", "c4372": "Raya Lucaria Foot Soldier", "c4373": "Leyndell Foot Soldier", "c4374": "Radahn Foot Soldier",
    "c4376": "Haligtree Foot Soldier", "c4377": "Highwayman", "c4381": "Thorn Sorcerer", "c4382": "Miner", "c4383": "Glintstone Miner", "c4384": "Glintstone Miner",
    "c4660": "Guardian Golem", "c5040": "Curseblade", "c5080": "Bloodfiend", "c5160": "Fire Knight", "c5250": "Horned Warrior", "c5651": "Common Soldier (Realm of Shadow)",
    "c5661": "Shadow Militiaman", "c5830": "Messmer Soldier", "c5840": "Black Knight", "c5870": "Imp (Realm of Shadow)", "c7000": "Fallen Hawk Soldier",
}
LAYER = {"Layer_TLB": "tlb", "Layer_GUGR": "gugr", "Layer_SOTE": "sote"}


def build_drops(spotted):
    """The random drops: items an enemy has in its lot that got no spot (`spotted` = the ids item_spots.json places)."""
    dp = J(ASSETS, "gamesrc", "drops_pos.json")
    picked = {x["id"] for p in J(ASSETS, "gamedata", "pickups_pos.json")["pickups"] for x in p["items"]}
    known = {int(i) for i in J(ROOT, "data", "items.json")["items"]}
    where = collections.defaultdict(dict); models = collections.defaultdict(set)
    for npc, x, y, layer, _m, _eid, model, _entr in dp["enemies"]:
        if model != "c0000": where[npc][(round(x / 3), round(y / 3), layer)] = [round(x), round(y), LAYER[layer]]; models[npc].add(model)
    drops = collections.defaultdict(dict)
    for npc, (le, lm) in dp["npc"].items():
        if int(npc) not in where: continue
        for tbl, l0 in (("enemy", le), ("map", lm)):
            l = l0
            while str(l) in dp["lots"][tbl]:
                for iid, _n, pct in dp["lots"][tbl][str(l)]:
                    b = base_id(iid); drops[b][int(npc)] = max(pct, drops[b].get(int(npc), 0))
                l += 1
    groups, gidx, items = [], {}, {}
    for iid in sorted(drops):
        by = drops[iid]
        if iid in picked or iid not in known or iid in spotted or min(by.values()) >= 100: continue  # always dropped: not random
        key = tuple(sorted(by))
        if key not in gidx:
            pts = {}; names = []
            for npc in key:
                pts.update(where[npc])
                for m in sorted(models[npc]):
                    n = MODEL_NAMES.get(m)
                    if n and n not in names: names.append(n)
            gidx[key] = len(groups); groups.append({"who": " / ".join(names[:3]), "pts": [pts[k] for k in sorted(pts)]})
        items[str(iid)] = [gidx[key], min(by.values()), max(by.values())]
    return {"_source": "enemy lots and enemy positions of the game (tools/game/item_spots.py): random drops with no fixed spot", "groups": groups, "items": items}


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
    mk = lambda m: m[:3] if m[:3] in ("m60", "m61") else m[:9]  # a legacy map and its variants; the open world as a whole:
    # an enemy of a tile can live in the bigger tile that covers it (entity 1248550800 of m60_48_55 is in a large tile)
    u32 = lambda i: i + (1 << 32) if isinstance(i, int) and i < 0 else i  # ids past 2^31 come out of the event files as negatives

    def in_map(eid, caller):
        rows = [(r[0], r[1], r[2], r[5]) for r in ents.get(str(u32(eid)), []) if r[4] == "e" and mk(r[3]) == mk(caller)]
        return rows or [(r[0], r[1], r[2], r[5]) for r in groups.get(str(u32(eid)), []) if mk(r[3]) == mk(caller)]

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

    def near(eid, cmap, kinds):
        return [(r[0], r[1], r[2], r[5]) for r in ents.get(str(u32(eid)), []) if r[4] in kinds and mk(r[3]) == mk(cmap)]

    def one(rows):
        """The rows when they all stand within 150 px of the first (one place), else nothing."""
        return rows[:1] if rows and all(r[2] == rows[0][2] and math.hypot(r[0] - rows[0][0], r[1] - rows[0][1]) < 150 for r in rows) else []

    def event_ids(ref):
        """(map file, ids) an event reference names: the arguments of its call, or the event's own instructions."""
        if "@" in ref:
            fn, caller = ref.split("@"); return caller.split("/")[0], [a for c in idx["calls"].get(fn, []) if c[0] == caller for a in c[2] if isinstance(a, int)]
        f, ev = ref.split("/"); ids = []
        try: E = EV.setdefault(f, J(ASSETS, "gamesrc", "events", f + ".json")["events"]).get(ev, {})
        except OSError: E = EV.setdefault(f, {})
        def walk(v):
            if isinstance(v, bool): return
            if isinstance(v, int): ids.append(v)
            elif isinstance(v, list):
                for a in v: walk(a)
        walk([i[2] for i in E.get("instrs", [])])
        return f, ids + [a for c in idx["calls"].get(ref, []) for a in c[2] if isinstance(a, int)]

    def soft(lot, ref):
        """Second pass → ([(x, y, layer, who)], how)."""
        fn = ref.split("@")[0]; cmap, ids = event_ids(ref)
        if "@" in ref: ids = [a for c in idx["calls"].get(fn, []) if c[0] == ref.split("@")[1] and lot in c[2] for a in c[2]]
        ids = [i for i in ids if i != lot]
        if not cmap.startswith("m"): return [], None
        if fn == "common_func/90005750":
            r = near(ids[0], cmap, "ae") if ids else []
            return (r[:1], "gift") if r else ([], None)
        for kinds in ("e", "a"):
            r = one([x for i in ids for x in near(i, cmap, kinds)])
            if r: return r, "event"
        for i in ids:  # a flag the call only checks: the event of a map file that sets it names who
            for r2 in (idx["flags"].get(str(i), {}).get("set") or [])[:4]:
                if r2 == ref or not r2.split("@")[-1].startswith("m"): continue
                m2, ids2 = event_ids(r2)
                r = one([x for j in ids2 if j != i for x in near(j, m2, "e")])
                if r: return r, "event"
        return [], None

    EV = {}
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

    # second pass: only for items the direct rules left without a spot
    hard = {k for k, v in out.items() if v}; more = collections.defaultdict(list)
    def add2(iid, x, y, layer, how, who):
        iid = base_id(iid)
        if iid in hard or iid in picked or iid not in known: return
        if not any(s[2] == layer and math.hypot(s[0] - x, s[1] - y) < MERGE for s in more[iid]): more[iid].append([round(x, 1), round(y, 1), layer, how, who])
    for lot, refs in idx["lots"].items():
        rows = []; l = int(lot)
        while str(l) in lots: rows.append(str(l)); l += 1
        for ref in refs:
            spots, how = soft(int(lot), ref)
            for x, y, layer, who in spots:
                for r in rows:
                    for iid in items_of(r): add2(iid, x, y, layer, how, who)
    npcg = J(ASSETS, "gamedata", "npcguide.json")["npcs"]; by_talk = collections.defaultdict(list)
    for k, n in npcg.items():
        for t in n.get("talk", []): by_talk[t].append(n)
    for sid, sc in J(ASSETS, "gamesrc", "talk", "index.json")["scripts"].items():
        for lot in sc.get("lots") or []:
            for n in by_talk.get(int(sid[1:]), []):
                if len(n.get("spots", [])) != 1 or str(lot) not in lots: continue
                l = int(lot)
                while str(l) in lots:
                    for iid in items_of(str(l)): add2(iid, n["spots"][0][0], n["spots"][0][1], n["spots"][0][2], "gift", n["n"]["en"])
                    l += 1
    for iid, by in drops.items():
        rows = sorted((x, y, layer, "c0000") for npc in by for _a, _b, layer, x, y, model in where.get(npc, ()) if model == "c0000")
        if rows and not any(m != "c0000" for npc in by for *_, m in where.get(npc, ())):
            for x, y, layer, who in one(rows): add2(iid, x, y, layer, "npc", "")
    for k, v in more.items():
        if v and len(v) <= 2: out[k] = v  # more than two candidate places: not certain enough
    return {str(k): v for k, v in sorted(out.items()) if v}


def main():
    items = build(); dst = os.path.join(ASSETS, "gamedata", "item_spots.json")
    n = sum(len(v) for v in items.values()); kinds = collections.Counter(s[3] for v in items.values() for s in v)
    for iid, spots in items.items():
        for x, y, layer, how, who in spots:
            assert layer in ("Layer_TLB", "Layer_GUGR", "Layer_SOTE") and how in ("boss", "enemy", "invader", "drop", "gift", "npc", "event"), (iid, spots)
    drops = build_drops({int(k) for k in items}); ddst = os.path.join(ASSETS, "gamedata", "enemy_drops_pos.json")
    if "--check" in sys.argv:
        if J(ddst) != drops: sys.exit("gamedata/enemy_drops_pos.json differs from the game data")
        old = J(dst)["items"]
        diff = [k for k in set(old) | set(items) if old.get(k) != items.get(k)]
        if diff: sys.exit(f"gamedata/item_spots.json differs from the game data for {len(diff)} items: {sorted(diff)[:10]}")
        print(f"ok: {len(items)} items, {n} spots match the game data"); return
    with open(dst, "w", encoding="utf-8") as f:
        json.dump({"_source": "events and enemy lots of the game (tools/game/item_spots.py): boss rewards, enemies an event watches, invaders, enemies in at most 4 places; then gifts, NPCs and map events with one place", "items": items}, f, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(items)} items, {n} spots {dict(kinds)} → {dst}")
    with open(ddst, "w", encoding="utf-8") as f: json.dump(drops, f, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(drops['items'])} random drops, {len(drops['groups'])} enemy groups → {ddst}")


if __name__ == "__main__":
    main()

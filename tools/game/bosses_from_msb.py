#!/usr/bin/env python3
"""
bosses_from_msb.py — where every boss of data/flags.json stands, read from the game's map files. Run on the PC with the game
unpacked by UXM, after events_from_emevd.py (it uses <assets>/gamesrc/events to tie a boss flag to its enemy).

  py tools/game/bosses_from_msb.py "C:\\...\\ELDEN RING\\Game\\map\\mapstudio"
  py tools/game/calibrate_map.py          # turns the positions into map pixels → gamedata/bosses_pos.json

How a boss flag becomes an enemy: field bosses use their own entity id as defeat flag (Agheel: flag and enemy 1043360800 in
m60_43_36_00). The rest (9xxx: Dancing Lion 9140, Midra 9156…) are set by an event of the boss's map that first waits for the
boss's death (IfCharacterDeadalive / HandleBossDefeat on entity 20000800 for 9140); every entity id that event names is a
candidate, the first one that is an enemy (or an enemy group) of that map wins. Enemies are read with the minimal MSB reader of
pickups_from_msb.py plus the entity data block (EntityID, then the entity group ids; layout from SoulsFormats MSBE Part).

Output (game data: private assets repo only): gamedata/bosses_world.json
  [{ "flag": 9140, "name": "Divine Beast Dancing Lion", "map": "m20_00_00_00", "entity": 20000800, "x": …, "y": …, "z": …, "npc": <NpcParam id> }]
  (npc: the enemy part's NpcParam row; for a group, its first member's. bossstats_from_params.py reads it.)
"""
import glob, json, os, struct, sys

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
from pickups_from_msb import _utf16, OUT  # noqa: E402
from gamefiles import GAMESRC  # noqa: E402

PART_ENEMY = 2

def enemies(b):
    """→ [(entity id, [group ids], x, y, z, NpcParam id)] of the enemy parts of one MSB."""
    lists, pos = {}, 0x10
    while pos:
        _v, count, no = struct.unpack_from("<iiq", b, pos)
        offs = struct.unpack_from(f"<{count - 1}q", b, pos + 16) if count > 1 else ()
        lists[_utf16(b, no)] = offs; pos = struct.unpack_from("<q", b, pos + 16 + 8 * (count - 1))[0]
    out = []
    for p in lists.get("PARTS_PARAM_ST", ()):
        _no, _inst, typ = struct.unpack_from("<qiI", b, p)
        if typ != PART_ENEMY: continue
        x, y, z = struct.unpack_from("<fff", b, p + 0x20)
        ent = p + struct.unpack_from("<q", b, p + 0x60)[0]  # entity data: EntityID, 4 unknown bytes, 8 bytes, EntityGroupIDs[8]
        eid = struct.unpack_from("<I", b, ent)[0]
        groups = [g for g in struct.unpack_from("<8I", b, ent + 0x0C) if g]
        td = p + struct.unpack_from("<q", b, p + 0x68)[0]  # subtype data (character): 8 pad bytes, ThinkParam id, NpcParam id, talk id (soulstruct CharacterDataStruct)
        npc = struct.unpack_from("<i", b, td + 0x0C)[0]
        out.append((eid, groups, x, y, z, npc))
    return out

def event_entities(index, flag):
    """Entity ids named by the map events that set this flag, in order, with the map file of each."""
    out = []
    for ref in (index.get("flags", {}).get(str(flag), {}).get("set") or []):
        f, ev = ref.split("/", 1)
        if "@" in ev:
            # a shared event (common_func 90005860: field boss defeat) called by a map with the flag among its arguments: the
            # other ids of that call are the boss (Night's Cavalry: [1043370800, 0, 1043370340, …] from m60_43_37_00)
            fn, caller = ref.split("@", 1); cf = caller.split("/", 1)[0]
            for c in index.get("calls", {}).get(fn, []):
                if c[0] == caller and flag in c[2]:
                    for a in c[2]:
                        if isinstance(a, int) and a >= 1000000 and a != flag and (cf, a) not in out: out.append((cf, a))
            continue
        if not f.startswith("m"): continue
        try: E = json.load(open(os.path.join(GAMESRC, "events", f + ".json"), encoding="utf-8"))["events"][ev]
        except (OSError, KeyError): continue
        for ins in E.get("instrs", []):
            if isinstance(ins[2], list):
                for a in ins[2]:
                    if isinstance(a, int) and a >= 1000000 and a != flag and (f, a) not in out: out.append((f, a))
    return out

def main():
    if len(sys.argv) < 2: print(__doc__); sys.exit(1)
    from soulstruct.dcx import decompress
    F = json.load(open(os.path.join(ROOT, "data", "flags.json"), encoding="utf-8"))
    try: index = json.load(open(os.path.join(GAMESRC, "events", "index.json"), encoding="utf-8"))
    except OSError: index = {}; print("gamesrc/events/index.json missing: run events_from_emevd.py first (only field bosses will be found)")
    by_eid, by_group = {}, {}
    for path in sorted(glob.glob(os.path.join(sys.argv[1], "m*.msb.dcx"))):
        m = os.path.basename(path).split(".")[0]
        try: raw, _ = decompress(path); es = enemies(raw)
        except Exception as e: print("skip", m, type(e).__name__, str(e)[:80]); continue
        for eid, groups, x, y, z, npc in es:
            if eid: by_eid.setdefault(eid, (m, x, y, z, npc))
            for g in groups: by_group.setdefault((m, g), []).append((x, y, z, npc))
    out, miss = [], []
    for b in F["bosses"]:
        hit = None
        if b["id"] in by_eid: hit = (b["id"],) + by_eid[b["id"]]
        for f, a in ([] if hit else event_entities(index, b["id"])):
            if a in by_eid and by_eid[a][0] == f: hit = (a,) + by_eid[a]; break
            g = by_group.get((f, a))
            if g:  # an enemy group (a duo, a pack): its centre
                n = len(g); hit = (a, f) + tuple(sum(p[i] for p in g) / n for i in range(3)) + (g[0][3],); break
        if not hit:
            for f, a in event_entities(index, b["id"]):  # same entity in another file of the map (a sub-map)
                if a in by_eid: hit = (a,) + by_eid[a]; break
        if not hit: miss.append(b["name"] + " (" + str(b["id"]) + ")"); continue
        out.append({"flag": b["id"], "name": b["name"], "map": hit[1], "entity": hit[0], "x": round(hit[2], 2), "y": round(hit[3], 2), "z": round(hit[4], 2), "npc": hit[5]})
    os.makedirs(OUT, exist_ok=True); dst = os.path.join(OUT, "bosses_world.json")
    json.dump(out, open(dst, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    print(f"{len(out)} of {len(F['bosses'])} bosses found → {dst}")
    for n in miss: print("  not found:", n)

if __name__ == "__main__":
    main()

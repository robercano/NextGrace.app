#!/usr/bin/env python3
"""
npcs_from_msb.py — every talking NPC placed in the world: map, position, NpcParam row, name and talk script, read from the
game's map files. This is the NPC ↔ talk script link the guide's shop and NPC pages need (tools/game/README.md §6).
Run on the PC with the game unpacked by UXM (the mapstudio folder) and the same Python 3.13 with soulstruct.

  py tools\\game\\params_from_regulation.py "C:\\...\\Game\\regulation.bin" C:\\ng-work NpcParam
  py tools\\game\\npcs_from_msb.py "C:\\...\\ELDEN RING\\Game\\map\\mapstudio" C:\\ng-work

Output (private, never committed: *_world.json is git-ignored in the assets repo):
  <assets>/gamedata/npcs_world.json = [{"map": "m60_42_38_00", "part": "c0000_9000", "entity": 1042380700, "npc": 523260010,
    "name_id": 132600, "talk": 326006000, "x": .., "y": .., "z": ..}]
tools/game/calibrate_map.py turns it into gamedata/npcs_pos.json, and npcguide_from_gamesrc.py into gamedata/npcguide.json.
Enemy parts (MSB part type 2) whose type data carries a talk id that exists as a talk script (t<talk>.esd, from
gamesrc/talk/index.json) and whose NpcParam row has a name. Enemy type data (SoulsFormats MSBE PartsParam.Enemy): two zero
ints, ThinkParamID, NPCParamID, TalkID, …; EntityID is the first int of the part's entity data.
"""
import collections, glob, json, os, struct, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gamefiles import ASSETS, GAMESRC, read_param_csv, undcx, write_json  # noqa: E402
from pickups_from_msb import _utf16  # noqa: E402

PART_ENEMY = 2
UNNAMED_TALK = {603}  # talk script codes kept even without an NPC name: t603… = Wandering Mausoleum


def read_lists(b):
    if b[:4] != b"MSB " or struct.unpack_from("<ii", b, 4) != (1, 0x10): raise ValueError("not an MSB file")
    lists, pos = {}, 0x10
    while pos:
        _ver, count, name_off = struct.unpack_from("<iiq", b, pos)
        offs = struct.unpack_from(f"<{count - 1}q", b, pos + 16) if count > 1 else ()
        lists[_utf16(b, name_off)] = offs
        pos = struct.unpack_from("<q", b, pos + 16 + 8 * (count - 1))[0]
    return lists


def enemies(b):
    """[(part name, entity id, npc param, talk id, x, y, z)] of the enemy parts of one MSB."""
    out = []
    for p in read_lists(b).get("PARTS_PARAM_ST", ()):
        name_off, _iid, ptype = struct.unpack_from("<qiI", b, p)
        if ptype != PART_ENEMY: continue
        x, y, z = struct.unpack_from("<fff", b, p + 0x20)
        _d1, _d2, ent_off, type_off = struct.unpack_from("<4q", b, p + 0x50)
        entity = struct.unpack_from("<I", b, p + ent_off)[0]
        _z0, _z1, _think, npc, talk = struct.unpack_from("<5i", b, p + type_off)
        out.append((_utf16(b, p + name_off), entity, npc, talk, x, y, z))
    return out


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if len(args) < 2: print(__doc__); sys.exit(1)
    msb_dir, csvdir = args
    npcp = read_param_csv(os.path.join(csvdir, "NpcParam.csv"))
    names = json.load(open(os.path.join(GAMESRC, "text", "en", "NpcName.json"), encoding="utf-8"))
    scripts = json.load(open(os.path.join(GAMESRC, "talk", "index.json"), encoding="utf-8"))["scripts"]
    out, failed, maps = [], collections.Counter(), 0
    for path in sorted(glob.glob(os.path.join(msb_dir, "m*.msb.dcx"))):
        map_id = os.path.basename(path).split(".")[0]
        try:
            with open(path, "rb") as fh: rows = enemies(undcx(fh.read()))
        except Exception as e:
            failed[f"{type(e).__name__}: {str(e)[:80]}"] += 1; continue
        maps += 1
        for part, entity, npc, talk, x, y, z in rows:
            if talk <= 0 or f"t{talk:09d}" not in scripts: continue
            row = npcp.get(npc)
            try: name_id = int(float(row.get("nameId") or 0)) if row else 0
            except ValueError: name_id = 0
            if name_id <= 0 or not names.get(str(name_id)):
                if talk // 1000000 not in UNNAMED_TALK: continue
                name_id = 0  # a talking part with no name (the Wandering Mausoleums' remembrance duplication)

            out.append({"map": map_id, "part": part, "entity": entity, "npc": npc, "name_id": name_id, "name": names.get(str(name_id), ""),
                        "talk": talk, "x": round(x, 3), "y": round(y, 3), "z": round(z, 3)})
    write_json(os.path.join(ASSETS, "gamedata", "npcs_world.json"), out, compact=False)
    for reason, n in failed.most_common(): print(f"  {n:4d} maps not read: {reason}")
    print(f"{maps} maps, {len(out)} NPC placements, {len({e['name_id'] for e in out})} names, "
          f"{len({e['talk'] for e in out})} talk scripts → gamedata/npcs_world.json")


if __name__ == "__main__":
    main()

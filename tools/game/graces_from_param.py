#!/usr/bin/env python3
"""
graces_from_param.py — every site of grace with its world position, from the game's BonfireWarpParam (Smithbox → Param
Editor → BonfireWarpParam → Export → CSV, all rows). Joined with data/flags.json (graces by event flag) for the names.

  python tools/game/graces_from_param.py path/to/BonfireWarpParam.csv [path/to/WorldMapLegacyConvParam.csv] [--flags]
      →  gamedata/graces_world.json (+ gamedata/legacy_conv_world.json, used by calibrate_map.py for legacy dungeons)

Output: [{ "flag": 71000, "entity": 10001950, "name": "Godrick the Grafted", "map": "m10_00_00_00", "x": 12.3, "y": 45.6, "z": -7.8 }]
"entity" is the row's bonfireEntityId: the save stores the last grace rested at as bonfireEntityId + 1000 (ersave.js lastGrace).
With --flags the script also writes it into data/flags.json (graces[].ent), which the site and the advisor use to name it.
"map" is the game map that owns the grace (m60_gx_gz_00 overworld tiles, m61 for the DLC, m12_* underground, legacy
dungeons m10/m11/m13/m14/m15/m16/m19…); x/y/z are the local coordinates inside that map, as the game stores them.
tools/game/calibrate_map.py turns them into pixels of the site's map images.
"""
import csv, json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
# Extracted game data stays out of the public repo: it goes to the private assets repo (NEXTGRACE_ASSETS or ../nextgrace-assets)/gamedata
OUT = os.path.join(os.environ.get("NEXTGRACE_ASSETS") or os.path.join(os.path.dirname(ROOT), "nextgrace-assets"), "gamedata")

def read_param_csv(path):
    """Smithbox CSV: a header row with the field names (ID, Name, …); values may be quoted. Returns a list of dicts."""
    with open(path, newline="", encoding="utf-8-sig") as f:
        rows = list(csv.reader(f))
    head = [h.strip() for h in rows[0]]
    out = []
    for r in rows[1:]:
        if not r or not r[0].strip():
            continue
        out.append({head[i]: (r[i].strip() if i < len(r) else "") for i in range(len(head))})
    return out

def num(v, default=0.0):
    try:
        return float(v)
    except (TypeError, ValueError):
        return default

def main():
    write_flags = "--flags" in sys.argv
    sys.argv = [a for a in sys.argv if a != "--flags"]
    if len(sys.argv) < 2:
        print(__doc__); sys.exit(1)
    rows = read_param_csv(sys.argv[1])
    flags = json.load(open(os.path.join(ROOT, "data", "flags.json"), encoding="utf-8"))
    by_flag = {g["id"]: g for g in flags["graces"]}
    # field names as Smithbox prints them (Paramdex); accept a few spellings
    def get(r, *names):
        for n in names:
            if n in r: return r[n]
        return ""
    out, unknown = [], 0
    for r in rows:
        flag = int(num(get(r, "eventflagId", "eventFlagId", "EventFlagId")))
        if not flag: continue
        area = int(num(get(r, "areaNo"))); gx = int(num(get(r, "gridXNo"))); gz = int(num(get(r, "gridZNo")))
        map_id = f"m{area:02d}_{gx:02d}_{gz:02d}_00"
        g = by_flag.get(flag)
        if not g: unknown += 1
        out.append({"flag": flag, "entity": int(num(get(r, "bonfireEntityId", "BonfireEntityId"))), "name": g["name"] if g else None, "region": g.get("region") if g else None, "map": map_id,
                    "x": round(num(get(r, "posX")), 3), "y": round(num(get(r, "posY")), 3), "z": round(num(get(r, "posZ")), 3)})
    out.sort(key=lambda e: e["flag"])
    os.makedirs(OUT, exist_ok=True); dst = os.path.join(OUT, "graces_world.json")
    json.dump(out, open(dst, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    named = sum(1 for e in out if e["name"])
    print(f"{len(out)} graces in the param; {named} matched a name in flags.json, {unknown} unknown flags (DLC/unused) → {dst}")
    if write_flags:  # graces[].ent = bonfireEntityId, so the save's last grace (entity + 1000) resolves to a grace
        ent = {e["flag"]: e["entity"] for e in out if e["entity"]}; n = 0
        for g in flags["graces"]:
            if g["id"] in ent: g["ent"] = ent[g["id"]]; n += 1
        fp = os.path.join(ROOT, "data", "flags.json")
        json.dump(flags, open(fp, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
        print(f"{n} of {len(flags['graces'])} graces in flags.json got their entity id → {fp}")
    if len(sys.argv) > 2:  # WorldMapLegacyConvParam.csv: where each legacy dungeon sits on the overworld map
        conv = []
        for r in read_param_csv(sys.argv[2]):
            m = lambda p: f"m{int(num(get(r, p + 'AreaNo'))):02d}_{int(num(get(r, p + 'GridXNo'))):02d}_{int(num(get(r, p + 'GridZNo'))):02d}_00"
            conv.append({"id": int(num(r.get("ID"))), "src": m("src"), "dst": m("dst"), "base": get(r, "isBasePoint") in ("1", "True", "true"),
                         "sx": num(get(r, "srcPosX")), "sz": num(get(r, "srcPosZ")), "dx": num(get(r, "dstPosX")), "dz": num(get(r, "dstPosZ"))})
        dst = os.path.join(OUT, "legacy_conv_world.json"); json.dump(conv, open(dst, "w", encoding="utf-8"), indent=0)
        print(f"{len(conv)} legacy map conversions ({len({c['src'] for c in conv})} maps) → {dst}")

if __name__ == "__main__":
    main()

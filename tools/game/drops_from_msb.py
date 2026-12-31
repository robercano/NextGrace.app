#!/usr/bin/env python3
"""
drops_from_msb.py — where the items that are NOT lying in the world come from, with a position: every enemy whose own item
lot (NpcParam → ItemLotParam_enemy / ItemLotParam_map) holds a catalogue item, and every part or region whose entity id an
event names (events hand out the rest: a scarab's Ash of War, a field boss's reward, an invader's weapon, an NPC's gift).
Run on the PC with the game unpacked by UXM, after events_from_emevd.py, graces_from_param.py and calibrate_map.py.

  py tools\\game\\params_from_regulation.py "C:\\...\\Game\\regulation.bin" C:\\ng-work NpcParam ItemLotParam_map ItemLotParam_enemy EquipParamCustomWeapon
  py tools\\game\\drops_from_msb.py "C:\\...\\ELDEN RING\\Game\\map\\mapstudio" C:\\ng-work

Inputs: the mapstudio folder (m*.msb.dcx), the CSV folder (NpcParam.csv, ItemLotParam_enemy.csv, ItemLotParam_map.csv, EquipParamCustomWeapon.csv),
<assets>/gamesrc/events/*.json (the entity ids events use), data/items.json (the catalogue), and for the map pixels
<assets>/gamedata/map_calibration.json, legacy_conv_world.json, graces_world.json, graces_pos.json (as calibrate_map.py).

Outputs (game data: private assets repo only):
  gamedata/entities_world.json   every part/region kept, in world coordinates. Stays on the PC (never committed).
  gamedata/drops_pos.json        the same in map pixels:
    { "entities": { "<entity id>": [[x, y, layer, map, kind, model, entrance|""]...] },   kind: e enemy, a asset, c collision,
                                                                                           p player start, r region, d dummy
      "groups":   { "<group id>":  [[x, y, layer, map, entity id, model]...] },           members of an entity group
      "enemies":  [[npc, x, y, layer, map, entity id, model, entrance|""]...],            enemies whose lot has a catalogue item
      "npc":      { "<NpcParam id>": [itemLotId_enemy, itemLotId_map] },
      "lots":     { "enemy": { "<lot>": [[item id, count, percent]...] }, "map": {...} } } the lot rows those NPCs use (chained
                                                                                           rows lot+1… included), site item ids
      "custom":   { "<row id>": [baseWepId, gemId, reinforceLv] } }                      EquipParamCustomWeapon: a weapon with an Ash of War
A lot slot of category 6 is one of those rows: in "lots" it becomes its base weapon and its Ash of War, each with the slot's chance.
Positions outside every calibrated frame fall back to the entrance pin of their cave/catacomb (the name is in `entrance`), or
are left out and counted. MSB layout: the minimal reader of pickups_from_msb.py/bosses_from_msb.py (SoulsFormats MSBE Part:
entity data offset at +0x60, type data at +0x68; Region: position at +0x14, entity id in the third base block).
"""
import glob, json, multiprocessing, os, struct, sys, collections

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
from pickups_from_msb import _utf16, OUT, CAT  # noqa: E402
from gamefiles import GAMESRC, read_param_csv  # noqa: E402
import calibrate_map as CM  # noqa: E402

KIND = {0: "m", 1: "a", 2: "e", 4: "p", 5: "c", 9: "d", 10: "d", 11: "c", 13: "a"}  # MSBE part types (MapPiece, Asset/Object, Enemy, Player, Collision, DummyAsset, DummyEnemy, ConnectCollision, Asset)
CATS = {"melee_armaments", "ranged_and_catalysts", "shields", "head", "chest", "arms", "legs", "talismans", "ashes_of_war", "ashes", "sorceries", "incantations", "key_items"}

def num(v, default=0):
    try: return int(float(v))
    except (TypeError, ValueError): return default

def lists_of(b):
    if b[:4] != b"MSB ": raise ValueError("not an MSB file")
    lists, pos = {}, 0x10
    while pos:
        _v, count, no = struct.unpack_from("<iiq", b, pos)
        offs = struct.unpack_from(f"<{count - 1}q", b, pos + 16) if count > 1 else ()
        lists[_utf16(b, no)] = offs; pos = struct.unpack_from("<q", b, pos + 16 + 8 * (count - 1))[0]
    return lists

def read_parts(b, lists):
    """→ [(kind, name, entity id, [group ids], x, y, z, NpcParam id or 0)] for every part."""
    out = []
    for p in lists.get("PARTS_PARAM_ST", ()):
        name_off, _inst, typ = struct.unpack_from("<qiI", b, p)
        x, y, z = struct.unpack_from("<fff", b, p + 0x20)
        eoff = struct.unpack_from("<q", b, p + 0x60)[0]; eid, groups = 0, []
        if eoff:
            ent = p + eoff; eid = struct.unpack_from("<I", b, ent)[0]
            groups = [g for g in struct.unpack_from("<8I", b, ent + 0x0C) if g]
        npc = 0
        if typ in (2, 10):
            toff = struct.unpack_from("<q", b, p + 0x68)[0]
            if toff: npc = struct.unpack_from("<i", b, p + toff + 0x0C)[0]
        out.append((KIND.get(typ, "?"), _utf16(b, p + name_off), eid, groups, x, y, z, npc))
    return out

def read_regions(b, lists):
    """→ [("r", name, entity id, [], x, y, z, 0)]. Best effort: a region whose layout does not match is skipped."""
    out = []
    for p in lists.get("POINT_PARAM_ST", ()):
        try:
            name_off = struct.unpack_from("<q", b, p)[0]
            x, y, z = struct.unpack_from("<fff", b, p + 0x14)
            base3 = struct.unpack_from("<q", b, p + 0x50)[0]
            if not base3: continue
            eid = struct.unpack_from("<I", b, p + base3 + 4)[0]
            if eid: out.append(("r", _utf16(b, p + name_off), eid, [], x, y, z, 0))
        except (struct.error, UnicodeDecodeError): continue
    return out

def event_ints():
    """Every integer ≥ 1,000,000 an event file names (instruction arguments and the arguments of calls)."""
    seen = set()
    def walk(v):
        if isinstance(v, int) and not isinstance(v, bool):
            if v >= 1000000: seen.add(v)
        elif isinstance(v, list):
            for a in v: walk(a)
        elif isinstance(v, dict):
            for a in v.values(): walk(a)
    for path in glob.glob(os.path.join(GAMESRC, "events", "*.json")):
        try: walk(json.load(open(path, encoding="utf-8")))
        except (OSError, ValueError) as e: print("skip", os.path.basename(path), e)
    return seen

def custom_weapons(path):
    """{row id: [baseWepId, gemId, reinforceLv]} of EquipParamCustomWeapon."""
    return {k: [num(r["baseWepId"]), num(r["gemId"]), num(r["reinforceLv"])] for k, r in read_param_csv(path).items()}

def lot_rows(path, custom):
    """{lot: [[site item id, count, percent]]} with the chance of each slot (lotItemBasePoint / the row's total)."""
    out = {}
    for lid, r in read_param_csv(path).items():
        slots = [(num(r.get(f"lotItemCategory{i:02d}")), num(r.get(f"lotItemId{i:02d}")), num(r.get(f"lotItemNum{i:02d}"), 1) or 1, num(r.get(f"lotItemBasePoint{i:02d}"))) for i in range(1, 9)]
        total = sum(s[3] for s in slots) or 1
        items = [[CAT[c] + i, n, round(100 * pt / total, 1)] for c, i, n, pt in slots if i > 0 and c in CAT]
        for c, i, n, pt in slots:
            if c == 6 and i in custom:
                wep, gem, _lv = custom[i]; pct = round(100 * pt / total, 1)
                items.append([wep, n, pct])
                if gem > 0: items.append([CAT[5] + gem, n, pct])
        if items: out[lid] = items
    return out

def chain(tbl, lot):
    """The rows of a lot: lot, lot+1… while they exist."""
    out = []
    while lot in tbl: out.append(lot); lot += 1
    return out

def read_map(path):
    """One map file → (map id, parts, regions or None, error or None). Runs in a worker process."""
    from soulstruct.dcx import decompress
    m = os.path.basename(path).split(".")[0]
    try: raw, _ = decompress(path); lists = lists_of(raw); parts = read_parts(raw, lists)
    except Exception as e: return m, [], None, f"{type(e).__name__}: {str(e)[:80]}"
    try: return m, parts, read_regions(raw, lists), None
    except Exception: return m, parts, None, None

def main():
    if len(sys.argv) < 3: print(__doc__); sys.exit(1)
    msb_dir, csv_dir = sys.argv[1], sys.argv[2]
    items = json.load(open(os.path.join(ROOT, "data", "items.json"), encoding="utf-8"))["items"]
    catalogue = {int(i) for i, e in items.items() if e.get("c") in CATS}
    npcs = read_param_csv(os.path.join(csv_dir, "NpcParam.csv"))
    if npcs and "itemLotId_enemy" not in next(iter(npcs.values())): sys.exit("NpcParam.csv has no itemLotId_enemy column: check the field names")
    custom = custom_weapons(os.path.join(csv_dir, "EquipParamCustomWeapon.csv"))
    tbl = {"enemy": lot_rows(os.path.join(csv_dir, "ItemLotParam_enemy.csv"), custom), "map": lot_rows(os.path.join(csv_dir, "ItemLotParam_map.csv"), custom)}
    npc_lots, wanted = {}, {}
    for nid, r in npcs.items():
        le, lm = num(r.get("itemLotId_enemy"), -1), num(r.get("itemLotId_map"), -1)
        rows = [("enemy", l) for l in chain(tbl["enemy"], le)] + [("map", l) for l in chain(tbl["map"], lm)]
        if any(it[0] in catalogue for k, l in rows for it in tbl[k][l]): npc_lots[nid] = [le, lm]; wanted[nid] = rows
    print(f"{len(npcs)} NpcParam rows, {len(npc_lots)} with a catalogue item in their lots")
    ints = event_ints(); print(f"{len(ints)} ids named by events")
    world, maps, failed, regions_ok, origin = [], 0, collections.Counter(), 0, collections.Counter()
    paths = sorted(glob.glob(os.path.join(msb_dir, "m*.msb.dcx")))
    with multiprocessing.Pool(max(1, min(4, (os.cpu_count() or 2) // 2))) as pool: read = pool.map(read_map, paths, chunksize=16)
    for m, parts, regs, err in read:
        if err: failed[err] += 1; continue
        if m.endswith("_99"): continue  # test map
        maps += 1
        if regs is None: regs = []
        else: regions_ok += 1
        for kind, name, eid, groups, x, y, z, npc in parts + regs:
            if kind == "m": continue
            keep_e = eid in ints or any(g in ints for g in groups)
            keep_n = kind == "e" and npc in npc_lots
            if (keep_e or keep_n) and x == y == z == 0: origin[kind] += 1; continue  # at the map's origin: no spot of its own
            if keep_e or keep_n:
                world.append({"map": m, "kind": kind, "name": name, "eid": eid, "groups": [g for g in groups if g in ints], "x": round(x, 2), "y": round(y, 2), "z": round(z, 2), "npc": npc if kind in "ed" else 0, "ev": keep_e})
    json.dump(world, open(os.path.join(OUT, "entities_world.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    print(f"{maps} maps ({regions_ok} with regions read), {len(world)} parts/regions kept → gamedata/entities_world.json (stays on this PC)")
    print(f"{sum(origin.values())} left out at (0, 0, 0): {dict(origin)}")
    for reason, n in failed.most_common(): print(f"  {n:4d} maps skipped: {reason}")

    # ---- map pixels, as calibrate_map.py does for treasures -------------------------------------------------------------
    fits = CM.load("gamedata/map_calibration.json") or {}
    CM.CONV.update(CM.load_conv(CM.load("gamedata/legacy_conv_world.json", [])))
    if not CM.CONV: print("no gamedata/legacy_conv_world.json: legacy dungeons will be left out")
    gpos = {g["name"]: g for g in (CM.load("gamedata/graces_pos.json") or {}).get("graces", [])}
    entrance = {}
    for g in CM.load("gamedata/graces_world.json", []) or []:
        fr = CM.frame_of(g["map"], g["x"], g["z"])[0]; p = gpos.get(g.get("name"))
        if fr not in fits and p and p.get("entrance"): entrance.setdefault(fr, (p["x"], p["y"], p["layer"], g["name"]))
    def to_px(m, x, z):
        fr, X, Z = CM.frame_of(m, x, z); f = fits.get(fr) or (fits.get(fr[:-3]) if fr.endswith("/ug") else None)
        if f: return [round(f["ax"][0] * X + f["ax"][1] * Z + f["ax"][2], 1), round(f["ay"][0] * X + f["ay"][1] * Z + f["ay"][2], 1), CM.layer_of_frame(fr), ""]
        en = entrance.get(fr)
        return [en[0], en[1], en[2], en[3]] if en else None
    ents, groups, enemies, lost = collections.defaultdict(list), collections.defaultdict(list), [], collections.Counter()
    for w in world:
        r = to_px(w["map"], w["x"], w["z"])
        if not r: lost[w["map"]] += 1; continue
        model = w["name"].rsplit("-", 1)[-1].split("_")[0]  # large tiles prefix the small one: m60_33_40_00-c6091_9000
        if w["ev"]:
            if w["eid"]:
                row = [r[0], r[1], r[2], w["map"], w["kind"], model, r[3]]
                if row not in ents[w["eid"]]: ents[w["eid"]].append(row)
            for g in w["groups"]: groups[g].append([r[0], r[1], r[2], w["map"], w["eid"], model])
        if w["kind"] == "e" and w["npc"] in npc_lots: enemies.append([w["npc"], r[0], r[1], r[2], w["map"], w["eid"], model, r[3]])
    used = {"enemy": {}, "map": {}}
    for nid in {e[0] for e in enemies}:
        for k, l in wanted[nid]: used[k][str(l)] = tbl[k][l]
    out = {"_source": "map files of the game (parts and regions with an entity id an event names; enemies with a catalogue item in their lot) + NpcParam + ItemLotParam, calibrated like the treasures (tools/game/drops_from_msb.py)",
           "entities": {str(k): v for k, v in sorted(ents.items())}, "groups": {str(k): v for k, v in sorted(groups.items())}, "enemies": enemies,
           "npc": {str(k): v for k, v in sorted(npc_lots.items()) if k in {e[0] for e in enemies}}, "lots": used, "custom": {str(k): v for k, v in sorted(custom.items())}}
    dst = os.path.join(OUT, "drops_pos.json")
    with open(dst, "w", encoding="utf-8") as f: json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(ents)} entities, {len(groups)} groups, {len(enemies)} enemies with a catalogue drop → {dst} ({os.path.getsize(dst) // 1024} KB)")
    if lost: print(f"{sum(lost.values())} left out (frames without calibration or entrance): " + ", ".join(f"{m} {n}" for m, n in lost.most_common(12)))

if __name__ == "__main__":
    main()

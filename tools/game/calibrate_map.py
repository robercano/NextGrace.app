#!/usr/bin/env python3
"""
calibrate_map.py — turns the game's world positions (gamedata/graces_world.json, gamedata/pickups_world.json,
gamedata/bosses_world.json) into pixels of
the site's map images, and writes gamedata/graces_pos.json, gamedata/pickups_pos.json and gamedata/bosses_pos.json.

How: the wiki map already places some graces (data/places.json). Each game map frame (the overworld m60 tiles as one frame,
the DLC m61 tiles as one frame, and every other map file — underground rivers, legacy dungeons — as its own frame) gets an
affine fit  px = a·X + b·Z + c,  py = d·X + e·Z + f  from the graces that exist on both sides (≥ 3 anchors, least squares).
Legacy dungeons and the underground (m12) with a WorldMapLegacyConvParam row are first moved into the overworld frame (how the game draws them on
its own map), so they need no anchors of their own. Frames without enough anchors are reported and skipped (add anchors to data/overrides/map_anchors.json: name → {x, y, layer});
their graces and treasures go to the wiki pin of the place's entrance when one of its graces has a pin ("entrance" in the output).

  python tools/game/calibrate_map.py            # prints the fit quality per frame and writes the outputs
  python tools/game/calibrate_map.py --fix-ids  # only rewrites the item ids of an existing gamedata/pickups_pos.json (see fix_item_ids)
  python tools/game/calibrate_map.py --patch [path/to/pickups_world.json]
        # cloud-safe fix of an existing pickups_pos.json: ids, duplicates (clean_pickups), chained lots (chain_lots)
"""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
# Extracted game data stays out of the public repo: it goes to the private assets repo (NEXTGRACE_ASSETS or ../nextgrace-assets)/gamedata
OUT = os.path.join(os.environ.get("NEXTGRACE_ASSETS") or os.path.join(os.path.dirname(ROOT), "nextgrace-assets"), "gamedata")
TILE = 256.0  # metres per overworld tile (m60_gx_gz_00, m61_gx_gz_00)

def load(p, default=None):
    """p under the public repo (data/…) or under the assets repo (gamedata/…)."""
    base = OUT if p.startswith("gamedata/") else ROOT; p = p.split("/", 1)[1] if p.startswith("gamedata/") else p
    try: return json.load(open(os.path.join(base, p), encoding="utf-8"))
    except FileNotFoundError: return default

# WorldMapLegacyConvParam (gamedata/legacy_conv_world.json, from graces_from_param.py): how the game itself draws a legacy
# dungeon (Leyndell, Farum Azula, Volcano Manor…) on the overworld map: a point srcPos of map src sits at dstPos of map dst.
CONV = {}

# bosses whose arena is a map of its own outside the world: pinned at this grace (the Elden Beast fights in m19, which the game
# draws as Fractured Marika at the Elden Throne, see SAME_AS)
BOSS_AT_GRACE = {"Elden Beast": "Fractured Marika"}
# arenas on a map of their own (m12_08, m12_09), entered by touching the deer carcass of a temple: projecting them lands on
# unrelated ground (the Regal one on the Valiant Gargoyles' arena), so they are pinned at the temple (data/places.json name)
BOSS_AT_PLACE = {"Ancestor Spirit": "Hallowhorn Grounds", "Regal Ancestor Spirit": "Hallowhorn Grounds (North)"}

def load_conv(rows):
    """rows of legacy_conv_world.json → {src map: [(srcX, srcZ, dst map, dstX, dstZ), …]}, base-point rows first, in param order.
    A map can have several base rows (Leyndell: the overworld tile, but also m34/m35/m19 sub-maps); frame_of tries them in order.
    Every row is also added backwards (dst → src) after the forward ones: some maps only appear as a destination (Deeproot
    m12_03 is the dst of a Siofra/Ainsel row, the Elden Beast arena m19 the dst of the Ashen Capital), so the inverse is their
    only way to the overworld."""
    out = {}
    for base in (True, False):
        for r in rows or []:
            if bool(r.get("base")) == base: out.setdefault(r["src"], []).append((r["sx"], r["sz"], r["dst"], r["dx"], r["dz"]))
    for base in (True, False):
        for r in rows or []:
            if bool(r.get("base")) == base and r["src"] != r["dst"]:
                out.setdefault(r["dst"], []).append((r["dx"], r["dz"], r["src"], r["sx"], r["sz"]))
    return out

def _project(map_id, x, z, seen):
    area, gx, gz = map_id[1:3], int(map_id[4:6]), int(map_id[7:9])
    if area in ("60", "61"):
        # m60_gx_gz_vL: L = 0 small tiles (256 m), 1 medium (512 m), 2 large (1024 m; Radahn, Borealis, the Night's Cavalry duo
        # stand only in large tiles). Each tile's local origin is its centre, so a bigger tile's centre sits (size - 256) / 2
        # further than the centre of the first small tile it covers.
        # (the tens digit is a variant of the same tile, m60_43_36_10 or m61_…_12; 99 is a test map: level 0)
        lvl = int(map_id[11]) if len(map_id) > 11 and map_id[11] in "012" else 0
        size = TILE * (1 << lvl)
        return "m" + area, gx * size + (size - TILE) / 2 + x, gz * size + (size - TILE) / 2 + z
    if len(seen) < 6:
        for c in CONV.get(map_id, []):  # the first conversion that ends on the overworld (or the DLC map) wins
            if c[2] in seen: continue
            fr = _project(c[2], c[3] + (x - c[0]), c[4] + (z - c[1]), seen | {c[2]})
            if fr: return fr
    return None

def frame_of(map_id, x, z):
    """(frame key, X, Z) in that frame's coordinates. Legacy dungeons and the underground maps (m12: Siofra, Ainsel, Deeproot,
    Nokron, Mohgwyn…) that the game projects onto the overworld (or the DLC map) go into that frame, so the overworld fit
    places them; the underground ones keep their own layer (frame "m60/ug": same fit, Layer_GUGR). Maps with no conversion
    stay their own frame."""
    fr = _project(map_id, x, z, {map_id})
    if not fr: return map_id, x, z
    if map_id.startswith("m12_") and fr[0] == "m60": return ("m60/ug",) + fr[1:]
    return fr

# graces in an arena that is a world of its own (no map conversion that makes sense) are drawn at the grace you enter it from;
# when that name exists twice (intact and ashen Leyndell) the last one in the param (the later state) is used
SAME_AS = {"Fractured Marika": "Elden Throne"}

def layer_of_frame(frame):
    if frame == "m61": return "Layer_SOTE"
    if frame.startswith("m12_") or frame.endswith("/ug"): return "Layer_GUGR"
    return "Layer_TLB"

def lstsq3(rows, ys):
    """Least squares for y = a·x0 + b·x1 + c; rows = [(x0, x1)], returns (a, b, c)."""
    import itertools
    n = len(rows); A = [[r[0], r[1], 1.0] for r in rows]
    # normal equations AtA p = Aty
    ata = [[sum(A[k][i] * A[k][j] for k in range(n)) for j in range(3)] for i in range(3)]
    aty = [sum(A[k][i] * ys[k] for k in range(n)) for i in range(3)]
    # solve 3x3 by Gaussian elimination
    m = [ata[i] + [aty[i]] for i in range(3)]
    for c in range(3):
        piv = max(range(c, 3), key=lambda r: abs(m[r][c])); m[c], m[piv] = m[piv], m[c]
        if abs(m[c][c]) < 1e-12: raise ValueError("degenerate")
        for r in range(3):
            if r != c:
                f = m[r][c] / m[c][c]; m[r] = [m[r][k] - f * m[c][k] for k in range(4)]
    return [m[i][3] / m[i][i] for i in range(3)]

# pickups_world.json written by pickups_from_msb.py before 12 Dec 2026 used a shifted lotItemCategory table (1 weapon, 2 armour,
# 3 talisman, 4 goods), so only ~4% of the ids matched data/items.json and the map put the rest at the wiki's place (Rob's markers for
# the Dragoncrest Shield Talisman and the Cinquedea, 20 Dec 2026). OLD_TO_NEW maps that old id offset to the right one.
OLD_TO_NEW = {0x0: 0x40000000, 0x1: 0x00000000, 0x2: 0x10000000, 0x4: 0x20000000, 0x8: 0x80000000}

def fix_item_ids(pickups, label):
    """Rewrites the item ids of pickups in place when they follow the old category table (decided by which table matches more
    ids of data/items.json). Returns True when it changed them."""
    db = load("data/items.json")["items"]; ids = [x["id"] for p in pickups for x in p.get("items", [])]
    def new(i): return OLD_TO_NEW.get(i >> 28, i & 0xF0000000) + (i & 0x0FFFFFFF)
    now, old = sum(str(i) in db for i in ids), sum(str(new(i)) in db for i in ids)
    print(f"{label}: {now}/{len(ids)} item ids match data/items.json as they are, {old} with the pre-12-Dec category fix")
    if old <= now: return False
    for p in pickups:
        for x in p.get("items", []): x["id"] = new(x["id"])
    print(f"{label}: ids rewritten (old lotItemCategory table); rerun pickups_from_msb.py on the PC to refresh pickups_world.json")
    return True

def is_zero(p):
    """A treasure whose part the MSB reader could not resolve comes out at (0, 0, 0): the frame's origin, not its spot."""
    return p.get("x") == 0 and p.get("y") == 0 and p.get("z") == 0

def clean_pickups(pickups):
    """Drops repeated treasures (26 Dec 2026, Rob saw items twice on the map): the same treasure is in every variant of a map
    (m61_xx_yy_00 / _10, Leyndell m11_00 / Ashen m11_05), so it was pinned once per variant at the same spot. Same lot, flag and
    position (a variant can move it a few metres) = one treasure. Returns the list without the repeats."""
    seen, out = {}, []
    for p in pickups:
        k, x, y = (p["lot"], p["flag"], p.get("map", "")[:3], p.get("layer")), p["x"], p.get("z", p["y"])
        if any(abs(x - a) < 5 and abs(y - b) < 5 for a, b in seen.get(k, [])): continue
        seen.setdefault(k, []).append((x, y)); out.append(p)
    return out

def chain_lots(pickups, lots):
    """A treasure awards its ItemLotParam_map row and the rows with the next ids (lot+1, lot+2… while they exist): armour sets on a
    corpse, "found alongside" pairs (Golden Sewing Needle + Golden Tailoring Tools, the Minor Erdtree tears). Only the first row was
    read, so the rest of each set fell back to the wiki place (a second pin for the same corpse). lots: gamesrc/itemlots.json "map"
    ({lot: {"flag", "items": [[category, id, n, _]]}}). Rows with the treasure's flag join its items; a row with a flag of its own
    becomes its own entry at the same spot (it is picked up, and flagged, on its own)."""
    have, out = {p["lot"] for p in pickups}, []
    for p in pickups:
        out.append(p); n = p["lot"] + 1
        while str(n) in lots and n not in have:
            r = lots[str(n)]; items = [{"id": CAT[c] + i, "n": k or 1} for c, i, k, *_ in r["items"] if c in CAT and i > 0]
            if items:
                if r["flag"] in (0, p["flag"]): p["items"] = p["items"] + [x for x in items if x not in p["items"]]
                else: out.append({**{k: v for k, v in p.items() if k != "items"}, "lot": n, "flag": r["flag"], "items": items})
            n += 1
    return out

CAT = {1: 0x40000000, 2: 0x00000000, 3: 0x10000000, 4: 0x20000000, 5: 0x80000000}  # lotItemCategory → site id offset (as pickups_from_msb.py)

def main():
    if "--patch" in sys.argv:
        pos = load("gamedata/pickups_pos.json"); pk = pos["pickups"]; n0 = len(pk)
        fix_item_ids(pk, "pickups_pos.json")
        wpath = next((a for a in sys.argv[sys.argv.index("--patch") + 1:] if not a.startswith("--")), None)
        if wpath:  # treasures that came out at (0, 0, 0) were pinned at their frame's origin: drop those pins
            world = json.load(open(wpath, encoding="utf-8")); real = {(p["lot"], p["chest"]) for p in world if not is_zero(p)}
            bad = {(p["lot"], p["chest"]) for p in world if is_zero(p) and p.get("items")} - real
            pk = [p for p in pk if (p["lot"], p["chest"]) not in bad]; print(f"dropped {n0 - len(pk)} pins of treasures at (0, 0, 0)")
        n1 = len(pk); pk = clean_pickups(pk); print(f"dropped {n1 - len(pk)} repeated treasures (map variants)")
        n2 = len(pk); pk = chain_lots(pk, load("gamedata/../gamesrc/itemlots.json")["map"])
        print(f"chained lots: {sum(len(p['items']) for p in pk)} items now, {len(pk) - n2} new entries for rows with their own flag")
        pos["pickups"] = pk
        with open(os.path.join(OUT, "pickups_pos.json"), "w", encoding="utf-8") as f: json.dump(pos, f, ensure_ascii=False, indent=0)
        return
    if "--fix-ids" in sys.argv:
        pos = load("gamedata/pickups_pos.json")
        if pos and fix_item_ids(pos["pickups"], "pickups_pos.json"):
            with open(os.path.join(OUT, "pickups_pos.json"), "w", encoding="utf-8") as f: json.dump(pos, f, ensure_ascii=False, indent=0)
        return
    graces = load("gamedata/graces_world.json"); pickups = load("gamedata/pickups_world.json", []); bosses = load("gamedata/bosses_world.json", [])
    fix_item_ids(pickups, "pickups_world.json")
    pickups = clean_pickups([p for p in pickups if not is_zero(p)])
    lots = load("gamedata/../gamesrc/itemlots.json")
    if lots: pickups = chain_lots(pickups, lots["map"])
    CONV.update(load_conv(load("gamedata/legacy_conv_world.json", [])))
    print(f"{len(CONV)} legacy maps projected onto the overworld (WorldMapLegacyConvParam)" if CONV else
          "no gamedata/legacy_conv_world.json: legacy dungeons need their own anchors (see graces_from_param.py)")
    if not graces: print("gamedata/graces_world.json missing: run graces_from_param.py first"); sys.exit(1)
    places = load("data/places.json")["places"]
    anchors = {}
    for p in places:
        if p.get("region") or not p.get("layer"): continue
        anchors.setdefault(p["name"].lower(), (p["x"], p["y"], p["layer"]))
    for name, a in (load("data/overrides/map_anchors.json", {}) or {}).items():
        if isinstance(a, dict): anchors[name.lower()] = (a["x"], a["y"], a.get("layer", "Layer_TLB"))
    # anchors per frame; a name that the game has twice in the same frame (two Isolated Merchant's Shacks) is no anchor
    per, seen = {}, {}
    for g in graces:
        if not g.get("name"): continue
        fr, X, Z = frame_of(g["map"], g["x"], g["z"])
        seen.setdefault((fr, g["name"].lower()), []).append(g)
    for (fr, key), gs in seen.items():
        a = anchors.get(key)
        if not a or len(gs) > 1 or a[2] != layer_of_frame(fr): continue
        fr, X, Z = frame_of(gs[0]["map"], gs[0]["x"], gs[0]["z"])
        per.setdefault(fr, []).append((X, Z, a[0], a[1], gs[0]["name"]))
    def fit(pts):
        rows = [(p[0], p[1]) for p in pts]
        ax = lstsq3(rows, [p[2] for p in pts]); ay = lstsq3(rows, [p[3] for p in pts]); errs = []
        for X, Z, px, py, nm in pts:
            ex = ax[0] * X + ax[1] * Z + ax[2] - px; ey = ay[0] * X + ay[1] * Z + ay[2] - py; errs.append(((ex * ex + ey * ey) ** 0.5, nm))
        return ax, ay, errs
    fits = {}
    for fr, pts in sorted(per.items()):
        if fr.endswith("/ug"): continue  # underground maps use the overworld fit (checked below against the wiki's labels)
        if len(pts) < 3: print(f"{fr}: only {len(pts)} anchor(s), skipped ({', '.join(p[4] for p in pts)})"); continue
        dropped = []
        try:
            while True:  # robust: refit without the anchors that disagree with the rest (a wiki pin on the wrong spot, a name mix-up)
                ax, ay, errs = fit(pts)
                med = sorted(e for e, _ in errs)[len(errs) // 2]; worst = max(errs)
                if len(pts) <= 3 or worst[0] <= max(3 * med, 40): break
                dropped.append(f"{worst[1]} ({worst[0]:.0f} px)"); pts = [p for p in pts if p[4] != worst[1]]
        except ValueError: print(f"{fr}: degenerate anchors, skipped"); continue
        errs.sort(reverse=True); mean = sum(e for e, _ in errs) / len(errs)
        print(f"{fr}: {len(pts)} anchors, mean error {mean:.0f} px, worst {errs[0][0]:.0f} px ({errs[0][1]})" + (f"; dropped {len(dropped)}: {', '.join(dropped)}" if dropped else ""))
        fits[fr] = {"ax": ax, "ay": ay, "anchors": len(pts), "dropped": dropped, "mean_px": round(mean, 1), "worst_px": round(errs[0][0], 1), "layer": layer_of_frame(fr)}
    if "m60" in fits and per.get("m60/ug"):
        f = fits["m60"]
        errs = sorted(((((f["ax"][0] * X + f["ax"][1] * Z + f["ax"][2] - px) ** 2 + (f["ay"][0] * X + f["ay"][1] * Z + f["ay"][2] - py) ** 2) ** 0.5, nm)
                       for X, Z, px, py, nm in per["m60/ug"]), reverse=True)
        print(f"underground (WorldMapLegacyConvParam + overworld fit): {len(errs)} wiki labels, mean distance "
              f"{sum(e for e, _ in errs) / len(errs):.0f} px, worst {errs[0][0]:.0f} px ({errs[0][1]}); the wiki pins are area labels, not graces")
    # frames without enough anchors can carry a hand-made transform (data/overrides/map_frames.json: {frame: {scale, tx, ty, note}}),
    # e.g. the DLC inset, placed by eye until real anchors exist; marked provisional in the outputs
    for fr, t in (load("data/overrides/map_frames.json", {}) or {}).items():
        if fr in fits or not isinstance(t, dict): continue
        fits[fr] = {"ax": [t["scale"], 0, t["tx"]], "ay": [0, t["scale"], t["ty"]], "anchors": 0, "provisional": True, "note": t.get("note", ""), "layer": layer_of_frame(fr)}
        print(f"{fr}: provisional transform from data/overrides/map_frames.json ({t.get('note', '')})")
    os.makedirs(OUT, exist_ok=True); json.dump(fits, open(os.path.join(OUT, "map_calibration.json"), "w"), indent=1)
    def to_px(map_id, x, z):
        fr, X, Z = frame_of(map_id, x, z); f = fits.get(fr) or (fits.get(fr[:-3]) if fr.endswith("/ug") else None)
        if not f: return None
        return round(f["ax"][0] * X + f["ax"][1] * Z + f["ax"][2], 1), round(f["ay"][0] * X + f["ay"][1] * Z + f["ay"][2], 1), layer_of_frame(fr), bool(f.get("provisional"))
    # entrance pin per uncalibrated frame (a cave, a catacomb, a tower): the wiki pin of a grace inside it; its treasures go there
    entrance = {fr: (pts[0][2], pts[0][3], layer_of_frame(fr), pts[0][4]) for fr, pts in per.items() if fr not in fits and pts}
    gout, miss, at_place = [], 0, 0
    last = {}
    for g in graces:
        if g.get("name"): last[g["name"]] = g
    for g in graces:
        if not g.get("name"): continue
        via = last.get(SAME_AS.get(g["name"]), g)
        r = to_px(via["map"], via["x"], via["z"])
        if not r:
            # a grace in an uncalibrated frame whose name the wiki map already pins (a cave, a catacomb, a tower: the grace is at
            # the entrance, which is what the map shows) takes that pin
            a = anchors.get(g["name"].lower())
            if a:
                gout.append({"flag": g["flag"], "name": g["name"], "x": a[0], "y": a[1], "layer": a[2], "entrance": True}); at_place += 1
                entrance.setdefault(frame_of(g["map"], g["x"], g["z"])[0], (a[0], a[1], a[2], g["name"]))
            else: miss += 1
            continue
        e = {"flag": g["flag"], "name": g["name"], "x": r[0], "y": r[1], "layer": r[2]}
        if r[3]: e["provisional"] = True
        gout.append(e)
    json.dump({"_source": "BonfireWarpParam of the game, calibrated against the wiki map (tools/game/calibrate_map.py)", "graces": gout}, open(os.path.join(OUT, "graces_pos.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    print(f"graces: {len(gout)} placed ({at_place} at the wiki pin of a dungeon entrance), {miss} in frames without calibration → gamedata/graces_pos.json")
    if pickups:
        pout, pmiss, at_ent = [], 0, 0
        for p in pickups:
            if not p.get("items"): continue
            r = to_px(p["map"], p["x"], p["z"])
            if not r:
                # uncalibrated frame with a known entrance: the treasure goes to the entrance pin, marked so the map groups them
                en = entrance.get(frame_of(p["map"], p["x"], p["z"])[0])
                if not en: pmiss += 1; continue
                pout.append({"lot": p["lot"], "flag": p["flag"], "chest": p["chest"], "x": en[0], "y": en[1], "layer": en[2], "items": p["items"], "entrance": en[3]}); at_ent += 1
                continue
            e = {"lot": p["lot"], "flag": p["flag"], "chest": p["chest"], "x": r[0], "y": r[1], "layer": r[2], "items": p["items"]}
            if r[3]: e["provisional"] = True
            pout.append(e)
        kept = {k: v for k, v in (load("gamedata/pickups_pos.json") or {}).items() if k in ("shops", "merchants")}  # written by shopflags_from_gamesrc.py
        json.dump({"_source": "map files of the game (treasures) + ItemLotParam_map, calibrated like the graces", "pickups": pout, **kept}, open(os.path.join(OUT, "pickups_pos.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=0)
        print(f"pickups: {len(pout)} placed ({at_ent} at the entrance pin of their cave/catacomb/tower), {pmiss} in frames without calibration → gamedata/pickups_pos.json")

    if bosses:
        bout, bmiss = [], []
        gpos = {g["name"]: g for g in gout}
        ppos = {p["name"]: p for p in load("data/places.json")["places"]}
        for b in bosses:
            g = gpos.get(BOSS_AT_GRACE.get(b["name"])) or ppos.get(BOSS_AT_PLACE.get(b["name"]))
            if g:  # an arena outside the world (the Elden Beast's void): drawn where the game's map shows it
                bout.append({"flag": b["flag"], "name": b["name"], "x": g["x"], "y": g["y"], "layer": g["layer"]}); continue
            r = to_px(b["map"], b["x"], b["z"])
            if not r: bmiss.append(b["name"]); continue
            e = {"flag": b["flag"], "name": b["name"], "x": r[0], "y": r[1], "layer": r[2]}
            if r[3]: e["provisional"] = True
            bout.append(e)
        json.dump({"_source": "map files of the game (boss enemies, tools/game/bosses_from_msb.py), calibrated like the graces", "bosses": bout}, open(os.path.join(OUT, "bosses_pos.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=0)
        print(f"bosses: {len(bout)} placed, {len(bmiss)} in frames without calibration{': ' + ', '.join(bmiss) if bmiss else ''} → gamedata/bosses_pos.json")

if __name__ == "__main__":
    main()

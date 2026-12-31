#!/usr/bin/env python3
"""
grace_near.py — the nearest site of grace to every item spot and boss, counting height.

On the map two points can touch and be 100 m apart in height (Rob, 31 Dec 2026: the Battlemage set's route left from a grace
right under the hill). The world files keep the height (y); the calibrated *_pos.json do not. Here graces are ranked by
  horizontal metres + 3 × metres of height
among those in the same map: the open world, the DLC's open world, or one dungeon file. Heights of two different dungeon files
are not comparable, so a spot in a map without a grace gets no entry. A straight line is not a route: walls are not considered.

  python tools/game/grace_near.py [--world DIR]

Reads graces/pickups/bosses/entities_world.json (only on the PC that extracted them: <assets>/gamedata, or DIR),
legacy_conv_world.json, gamedata/pickups_pos.json + item_spots.json (which spots the map shows) and map_calibration.json.
Writes <assets>/gamedata/grace_near_pos.json (served):
  { "items": { "<item id>": [spot, …] },   spot = [nearest, and if it is 20 m or more above/below also the nearest at the item's level],
                                               each [grace flag, metres, height (+ = the item is above), compass 0-7 from north clockwise | -1]
    "bosses": { "<boss flag>": [the two best, same shape] } }          compass only in the open world
"""
import collections, json, math, os, sys

HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import calibrate_map as CM  # noqa: E402

MAX_SPOTS, MAX_DIST, LEVEL = 3, 600, 20

def main():
    world = sys.argv[sys.argv.index("--world") + 1] if "--world" in sys.argv else CM.OUT
    load = lambda n: json.load(open(os.path.join(world, n), encoding="utf-8"))
    CM.CONV.update(CM.load_conv(load("legacy_conv_world.json"))); fits = CM.load("gamedata/map_calibration.json")
    def spot(o):
        fr, X, Z = CM.frame_of(o["map"], o["x"], o["z"]); wide = o["map"][1:3] in ("60", "61")
        return (o["map"][:3] if wide else o["map"][:6]), X, Z, o["y"], wide
    graces = collections.defaultdict(list)
    for g in load("graces_world.json"):
        if g.get("name"): s = spot(g); graces[s[0]].append((g["flag"], s))
    def near(s, n):
        c = []
        for flag, g in graces.get(s[0], ()):
            dx, dz, dh = s[1] - g[1], s[2] - g[2], s[3] - g[3]; d = math.hypot(dx, dz)
            if d <= MAX_DIST: c.append((d + 3 * abs(dh), [flag, round(d), round(dh), round(math.degrees(math.atan2(dx, dz)) / 45) % 8 if s[4] and d >= 15 else -1]))
        c = [r for _, r in sorted(c)]
        if n > 1 or not c or abs(c[0][2]) < LEVEL: return c[:n]
        # the nearest one is on another level: add the nearest that is not, the likelier start of a walk
        return c[:1] + [r for r in sorted(c, key=lambda r: r[1]) if abs(r[2]) < LEVEL][:1]
    items = collections.defaultdict(list)
    shown = {(p["lot"], p["flag"]) for p in CM.load("gamedata/pickups_pos.json")["pickups"]}
    pk = load("pickups_world.json"); CM.fix_item_ids(pk, "pickups_world.json")
    pk = CM.chain_lots(CM.clean_pickups([p for p in pk if not CM.is_zero(p)]), CM.load("gamedata/../gamesrc/itemlots.json")["map"])
    for p in pk:
        if (p["lot"], p["flag"]) in shown:
            for x in p["items"]: items[x["id"]].append(spot(p))
    # item_spots.json holds map pixels: find the enemy, body or boss that stands on each one
    bosses, grid = load("bosses_world.json"), collections.defaultdict(list)
    for e in load("entities_world.json") + bosses:
        fr, X, Z = CM.frame_of(e["map"], e["x"], e["z"]); f = fits.get(fr) or (fits.get(fr[:-3]) if fr.endswith("/ug") else None)
        if f: grid[round(f["ax"][0] * X + f["ax"][1] * Z + f["ax"][2]), round(f["ay"][0] * X + f["ay"][1] * Z + f["ay"][2]), CM.layer_of_frame(fr)].append(spot(e))
    lost = 0
    for iid, spots in CM.load("gamedata/item_spots.json")["items"].items():
        if int(iid) in items: continue
        for x, y, layer, *_ in spots:
            c = [s for a in (-1, 0, 1) for b in (-1, 0, 1) for s in grid.get((round(x) + a, round(y) + b, layer), ())]
            # two things on the same pixel at different heights (a tower): which one is it? leave it out
            if c and max(s[3] for s in c) - min(s[3] for s in c) < 10: items[int(iid)].append(c[0])
            else: lost += 1
    out = {}
    for iid, ss in items.items():
        if len(ss) > MAX_SPOTS: continue
        r = [n for n in (near(s, 1) for s in ss) if n]
        if len(r) == len(ss): out[str(iid)] = r
    bout = {str(b["flag"]): r for b in bosses for r in [near(spot(b), 2)] if r}
    dst = os.path.join(CM.OUT, "grace_near_pos.json")
    with open(dst, "w", encoding="utf-8") as f:
        json.dump({"_source": "map files of the game (tools/game/grace_near.py): nearest grace counting height", "items": out, "bosses": bout}, f, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(out)} items and {len(bout)} bosses with a grace; {lost} item_spots without a clear height → {dst}")

if __name__ == "__main__":
    main()

"""blessings_from_lots.py — every Scadutree Fragment, Revered Spirit Ash, Golden Seed and Sacred Tear in the game, with its
pickup flag and map spot.

Runs anywhere (no game files needed): it reads what the other scripts already extracted into the private assets repo
(../nextgrace-assets or NEXTGRACE_ASSETS):
  gamesrc/itemlots.json       ItemLotParam_map / _enemy rows (getItemFlagId + items), from itemlots_from_params.py
  gamesrc/events/common.json  the boss reward table (boss flag → reward lot → award flag)
  gamedata/pickups_pos.json   treasures placed on the map (pickups_from_msb.py), calibrated like the graces
  gamedata/bosses_pos.json    boss arenas (bosses_from_msb.py)
  gamedata/graces_pos.json    graces (the nearest one names each spot)

Writes
  gamedata/blessings_pos.json (assets repo → R2, served like every *_pos.json): one entry per source
      { item, n, flag, how, x, y, layer, approx, near, boss? }
  data/flags.json "blessings" (DLC) and "flask" (Golden Seeds / Sacred Tears, since 20 Dec 2026, tl-v249) (public repo;
      event flags, counts, grace names and our own location texts from data/overrides/blessings.json):
      { "<items.json id>": [[flag, n, near, how, text_es, text_en, checked], …] }
      how: cross | statue | altar | corpse | ground | drop | boss | chalice | npc (chest/ground/drop/boss without an override)
      read by src/pipeline.js (progress.bless / progress.flask = the flags set in the save) and the MCP server.

Where a source has no placed treasure (an enemy drop, a treasure the MSB reader did not place), its spot is approximated:
open-world map tiles (flag 20XXYY…: m61_XX_YY, 10XXYY…: m60_XX_YY) by a straight-line fit of the placed treasures' tiles, legacy dungeons
(m20_00 Belurat, m21_00 Shadow Keep…) by the centroid of that dungeon's placed treasures. Such entries carry approx: true.

    python tools/game/blessings_from_lots.py [--assets ../nextgrace-assets]
"""
import argparse, json, math, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
GOODS = 0x40000000  # data/items.json ids = game id + category offset
ITEMS = {2010000: "Scadutree Fragment", 2010100: "Revered Spirit Ash", 10010: "Golden Seed", 10020: "Sacred Tear"}
LAYER = {2010000: "Layer_SOTE", 2010100: "Layer_SOTE", 10010: "Layer_TLB", 10020: "Layer_TLB"}  # open world the item lives in
GROUP = {2010000: "blessings", 2010100: "blessings", 10010: "flask", 10020: "flask"}  # flags.json key
# what the game holds: the DLC blessings need 50 / 25 at most; 30 seeds give the 14 charges and 12 tears the +12 flask
# (the game places more seeds than needed)
EXPECTED = {2010000: 50, 2010100: 25, 10010: 42, 10020: 12}
# Golden Seed lot 112200 (flag 400220) is referenced by no map treasure, event or talk script: unused, left out.
# Sacred Tear lot 39200170 (flag 39207170, Ruin-Strewn Precipice): every other m39_20 lot (…000–…160) is a placed treasure,
# this one is not, and the game has 12 tears (one per church); unused, left out (Rob asked about it, 25 Dec 2026).
SKIP = {400220, 39207170}
# given by an NPC (talk script lots in gamesrc/talk/index.json): flag → (grace, how). Roderika (t320…, lots 101900/101910)
# hands a Golden Seed over at Stormhill Shack (event 90005750 in m60_41_38).
NPC = {400191: ("Stormhill Shack", "npc")}


# Enemy drops cross-checked by hand (18 Dec 2026, fextralife "Scadutree Fragment" location table; facts only): the drop sits
# relative to a grace (dx, dy in map px; y grows northwards). The tile fit alone named the wrong grace for these.
HAND = {2047417995: ("Scorched Ruins", 60, 15),      # Shadowpot (pot-bearing shadow that runs away), east of the grace, by the graveyard
        2044417995: ("Cliffroad Terminus", -120, -60)}  # Shadowpot among shadows and a dog, in the graves southwest of the grace
# spots Rob marked in game (map markers, Dec 2026): exact, not approximate
SEEN = {2047397070: (4249.5, 2812.6),
        2047417700: (4430.0, 3327.2),  # the game spot drew the pin over the gap; the altar is a little west, on the cliff
        2046477960: (3993.0, 4922.0),  # Rauh Shadowpot (19 Dec); the enemy-drop guess was off
        2044467950: (3610.2, 4777.0)}  # Rauh West Shadowpot at the top of the lift (19 Dec)
NEAR = {2047407100: "Cerulean Coast West"}  # the grace you walk from (the nearest one, Lamenter's Gaol, is a dungeon)
# (18 Dec 2026: Rob's marker in the cave north of Cerulean Coast West sits on the placed treasure 2047407100, so that flag is the
# cave body and the unplaced 2047397070 is the Lesser Golden Hippopotamus of Charo's Hidden Grave; data/overrides/blessings.json)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--assets", default=os.environ.get("NEXTGRACE_ASSETS") or os.path.join(os.path.dirname(ROOT), "nextgrace-assets"))
    a = ap.parse_args()
    A = lambda *p: os.path.join(a.assets, *p)
    lots = json.load(open(A("gamesrc", "itemlots.json"), encoding="utf-8"))
    picks = json.load(open(A("gamedata", "pickups_pos.json"), encoding="utf-8"))["pickups"]
    bosses = {b["flag"]: b for b in json.load(open(A("gamedata", "bosses_pos.json"), encoding="utf-8"))["bosses"]}
    allg = json.load(open(A("gamedata", "graces_pos.json"), encoding="utf-8"))["graces"]
    common = open(A("gamesrc", "events", "common.json"), encoding="utf-8").read()
    # boss reward table in common.json: [boss flag, reward lot, 0, award flag]; the lot's next rows (lot+1…) share the award flag
    award = {int(m.group(3)): int(m.group(1)) for m in re.finditer(r"\[(\d+),(\d+),0,(\d+)\]", common)}
    # map lots awarded when a placed enemy dies (event 90005300 [enemy, enemy, lot, …] in any map's events): enemy drops
    # (the Lesser Ulcerated Tree Spirits' Golden Seeds, a "wyrm" to Rob)
    elot = set()
    for fn in os.listdir(A("gamesrc", "events")):
        if fn.endswith(".json"): elot.update(int(m.group(1)) for m in re.finditer(r"90005300,\[\d+,\d+,(\d+)", open(A("gamesrc", "events", fn), encoding="utf-8").read()))

    # tile fit: m61 flags 20XXYY…… / m60 flags 10XXYY…… → pixel ≈ ax·XX + bx, ay·YY + by (least squares over the placed
    # treasures of that open world)
    def tile(flag):
        s = str(flag)
        return (int(s[2:4]), int(s[4:6])) if len(s) == 10 and s[:2] in ("10", "20") else None
    def fit(pairs):
        n = len(pairs); mx = sum(p[0] for p in pairs) / n; my = sum(p[1] for p in pairs) / n
        k = sum((p[0] - mx) * (p[1] - my) for p in pairs) / sum((p[0] - mx) ** 2 for p in pairs)
        return k, my - k * mx
    FIT = {}
    for pre, lay in (("20", "Layer_SOTE"), ("10", "Layer_TLB")):
        tiled = [(tile(p["flag"]), p) for p in picks if p["layer"] == lay and str(p["flag"]).startswith(pre) and tile(p["flag"])]
        FIT[pre] = (fit([(t[0] + .5, p["x"]) for t, p in tiled]), fit([(t[1] + .5, p["y"]) for t, p in tiled]), lay)
    # legacy dungeons: flags 2X0Y…… (8 digits) → centroid of that map's placed treasures
    def legacy(flag):
        s = str(flag)
        return s[:4] if len(s) == 8 else None
    cent = {}
    for p in picks:
        k = legacy(p["flag"])
        if k: cent.setdefault(k, []).append(p)
    def approx(flag):
        t = tile(flag)
        if t: fx, fy, lay = FIT[str(flag)[:2]]; return round(fx[0] * (t[0] + .5) + fx[1], 1), round(fy[0] * (t[1] + .5) + fy[1], 1), lay
        k = legacy(flag)
        if k in cent:  # the layer most of that dungeon's treasures sit on
            ps = cent[k]; lay = max({p["layer"] for p in ps}, key=lambda l: sum(p["layer"] == l for p in ps))
            ps = [p for p in ps if p["layer"] == lay]
            return round(sum(p["x"] for p in ps) / len(ps), 1), round(sum(p["y"] for p in ps) / len(ps), 1), lay
        return None
    def near(x, y, lay):
        g = min((g for g in allg if g["layer"] == lay), key=lambda g: (g["x"] - x) ** 2 + (g["y"] - y) ** 2)
        return g["name"], math.hypot(g["x"] - x, g["y"] - y)

    placed = {}
    for p in picks:
        for it in p["items"]:
            if it["id"] - GOODS in ITEMS: placed.setdefault(p["flag"], []).append(p)  # goods ids carry the 0x40000000 offset (raw before the 20 Dec 2026 id fix)
    out, seen = [], set()
    for kind in ("map", "enemy"):
        for lot, row in lots[kind].items():
            for cat, iid, n, _ in row["items"]:
                if cat != 1 or iid not in ITEMS: continue  # lotItemCategory 1 = goods (3 = armour: same id, other item)
                flag = row["flag"]
                if not flag or flag in SKIP or (flag, iid) in seen: continue
                seen.add((flag, iid))
                e = {"item": GOODS + iid, "name": ITEMS[iid], "n": n, "flag": flag}
                if flag in placed:
                    ps = placed[flag]
                    e.update(how="chest" if any(p["chest"] for p in ps) else "ground", x=round(sum(p["x"] for p in ps) / len(ps), 1),
                             y=round(sum(p["y"] for p in ps) / len(ps), 1), layer=ps[0]["layer"], approx=False)
                elif kind == "map" and flag in award and award[flag] in bosses:
                    b = bosses[award[flag]]
                    e.update(how="boss", boss=b["name"], x=b["x"], y=b["y"], layer=b["layer"], approx=False)
                else:
                    xy = approx(flag)
                    e.update(how="drop" if kind == "enemy" or int(lot) in elot else "ground", layer=LAYER[iid], approx=True)
                    if xy: e.update(x=xy[0], y=xy[1], layer=xy[2])
                if flag in HAND:
                    g = next(g for g in allg if g["name"] == HAND[flag][0]); e.update(x=round(g["x"] + HAND[flag][1], 1), y=round(g["y"] + HAND[flag][2], 1))
                if flag in SEEN: e.update(x=SEEN[flag][0], y=SEEN[flag][1], approx=False)
                if flag in NPC:
                    g = next(g for g in allg if g["name"] == NPC[flag][0]); e.update(x=g["x"], y=g["y"], layer=g["layer"], how=NPC[flag][1], approx=False)
                if "x" in e: e["near"] = NEAR.get(flag) or near(e["x"], e["y"], e["layer"])[0]
                out.append(e)
    # Golden Seeds always sit in a glowing golden sapling (the MSB marks it like a chest); a Sacred Tear lies on the ground
    for e in out:
        if GROUP[e["item"] - GOODS] == "flask" and e["how"] in ("chest", "ground") and not e.get("approx"): e["how"] = "sapling" if e["item"] == GOODS + 10010 else "ground"
    out.sort(key=lambda e: (e["item"], e.get("y", 0), e.get("x", 0)))
    for iid, want in EXPECTED.items():
        got = sum(e["n"] for e in out if e["item"] == GOODS + iid)
        print(f"{ITEMS[iid]}: {got} in {sum(1 for e in out if e['item'] == GOODS + iid)} spots (game total {want})"
              + ("" if got == want else "  <-- MISMATCH"), file=sys.stderr)
    for e in out:
        if e.get("approx") or "x" not in e: print(f"  approx: {e['name']} flag {e['flag']} {e['how']} → {e.get('near')}", file=sys.stderr)

    fp = os.path.join(ROOT, "data", "flags.json")
    flags = json.load(open(fp, encoding="utf-8"))
    # own-words location texts (data/overrides/blessings.json: flag → [how, es, en, checked?]) refine `how` and add the texts
    ov = json.load(open(os.path.join(ROOT, "data", "overrides", "blessings.json"), encoding="utf-8"))
    # the "near" label follows the grace the steps start from ("gracia X" in the Spanish text): the nearest grace in a straight
    # line can sit on another level (Bonny Village under the cliff for the Shadowpot south of Moorth Ruins, Rob 18 Dec 2026)
    gnames = sorted({g["name"] for g in allg}, key=len, reverse=True)
    for e in out:
        o = ov.get(str(e["flag"]))
        if o: e["how"] = o[0]
        if o and e["flag"] not in NEAR:
            m = re.search(r"gracia (.+)", o[1])
            g = next((n for n in gnames if m and m.group(1).startswith(n)), None)
            if g: e["near"] = g
        else: print(f"  no location text: {e['name']} flag {e['flag']}", file=sys.stderr)
    json.dump({"_source": "ItemLotParam_map/_enemy getItemFlagId + map treasures, boss arenas and graces (tools/game/blessings_from_lots.py)",
               "spots": out}, open(A("gamedata", "blessings_pos.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    row = lambda e, o: [e["flag"], e["n"], e.get("near", ""), e["how"]] + ([o[1], o[2], 1 if len(o) < 4 or o[3] else 0] if o else [])
    for key in ("blessings", "flask"):
        flags[key] = {str(GOODS + iid): [row(e, ov.get(str(e["flag"]))) for e in out if e["item"] == GOODS + iid] for iid in ITEMS if GROUP[iid] == key}
    json.dump(flags, open(fp, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main()

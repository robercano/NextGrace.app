#!/usr/bin/env python3
"""
bossstats_from_params.py — damage negation and status resistance of every boss, for the boss pages of guide.html.
Run on the PC with the game, after bosses_from_msb.py (which records each boss's NpcParam row in bosses_world.json):

  py tools/game/params_from_regulation.py "C:\\...\\ELDEN RING\\Game\\regulation.bin" WORK NpcParam SpEffectParam
  py tools/game/bosses_from_msb.py "C:\\...\\ELDEN RING\\Game\\map\\mapstudio"
  py tools/game/bossstats_from_params.py WORK

How it is computed:
- Damage negation: the NpcParam row has a damage multiplier per type (neutralDamageCutRate, slashDamageCutRate…
  darkDamageCutRate, 1 = takes full damage); negation = (1 − multiplier) × 100, rounded. Negative = weak to it.
  "std" is neutralDamageCutRate (standard physical), "holy" is darkDamageCutRate (the game's internal name for holy).
  The special effects of the row (spEffectID0…31) are not applied: checked for the 208 bosses, only the Crystalians carry one
  that changes these rates (11550, ×0.1 to all but strike), the crystal shell that breaks in the fight. Any
  other one is listed on the console, so a game patch that adds it is noticed.
- Status resistance: NpcParam resist_poison, resist_desease (scarlet rot), resist_blood, resist_freeze, resist_sleep,
  resist_madness, resist_curse (death blight). Base values, before the area scaling; 999 = immune.
- "human": true on the human NPC bosses (NpcParam 52xxxxxxx: Gideon, Vyke, Patches…): their row is generic and the armour they
  wear is not included, so the negation is not the real one.
- "crystal": true on the Crystalians (special effect 11550): the values are without the crystal shell; with it they take 10 % of
  that damage, except strike.

Output (game data: private assets repo only, served as /gamedata/bossstats.json):
  { "_source": …, "bosses": { "<flags.json boss id>": { "npc": 21000020, "neg": {"std": 0, "slash": 0, "strike": 0, "pierce": 0,
    "magic": 20, "fire": 20, "light": 20, "holy": 40}, "res": {"poison": 154, …, "deathblight": 999}, "human": true, "crystal": true } } }  (the last two only where they apply)
"""
import csv, json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from pickups_from_msb import OUT  # noqa: E402

NEG = {"std": "neutralDamageCutRate", "slash": "slashDamageCutRate", "strike": "blowDamageCutRate", "pierce": "thrustDamageCutRate",
       "magic": "magicDamageCutRate", "fire": "fireDamageCutRate", "light": "thunderDamageCutRate", "holy": "darkDamageCutRate"}
RES = {"poison": "resist_poison", "rot": "resist_desease", "blood": "resist_blood", "frost": "resist_freeze", "sleep": "resist_sleep",
       "madness": "resist_madness", "deathblight": "resist_curse"}
# bosses whose bosses_world.json entity is not the boss itself (fine for the map pin, wrong for the stats): left out
SKIP = {9248: "Godskin Apostle & Noble: 31220800 is a 190 HP helper; the bosses are 31220801 (NpcParam 35600950) and 31220802 (35700950)",
        2051450800: "Count Ymir: the group 2051455300 is what he summons (NpcParam 55600390, 296 HP)"}

CRYSTAL = 11550  # SpEffectParam row of the Crystalians' shell

def rows(path):
    with open(path, encoding="utf-8", newline="") as f:
        return {int(r["ID"]): r for r in csv.DictReader(f)}

def num(r, k, default=0.0):
    try: return float(r.get(k, default))
    except (TypeError, ValueError): return default

def main():
    if len(sys.argv) < 2: print(__doc__); sys.exit(1)
    work = sys.argv[1]
    npc, sp = rows(os.path.join(work, "NpcParam.csv")), rows(os.path.join(work, "SpEffectParam.csv"))
    missing = [k for k in list(NEG.values()) if k not in next(iter(npc.values())) or k not in next(iter(sp.values()))] + [k for k in RES.values() if k not in next(iter(npc.values()))]
    if missing: raise SystemExit("columns not found (Paramdex names changed?): " + ", ".join(missing))
    world = json.load(open(os.path.join(OUT, "bosses_world.json"), encoding="utf-8"))
    out, miss, extra = {}, [], []
    for b in world:
        if b["flag"] in SKIP: continue
        r = npc.get(b.get("npc") or -1)
        if not r: miss.append(f"{b['name']} ({b['flag']}, npc {b.get('npc')})"); continue
        mult = {k: num(r, col, 1.0) for k, col in NEG.items()}
        shell = False
        for i in range(32):
            e = sp.get(int(num(r, f"spEffectID{i}", -1)))
            if e and int(e["ID"]) == CRYSTAL: shell = True
            elif e and any(num(e, col, 1.0) != 1 for col in NEG.values()): extra.append(f"{b['name']} ({b['flag']}): {e['ID']}")
        out[str(b["flag"])] = {"npc": b["npc"], "neg": {k: round((1 - m) * 100) for k, m in mult.items()},
                               "res": {k: int(num(r, col)) for k, col in RES.items()}}
        if 520000000 <= b["npc"] < 530000000: out[str(b["flag"])]["human"] = True
        if shell: out[str(b["flag"])]["crystal"] = True
    dst = os.path.join(OUT, "bossstats.json")
    json.dump({"_source": "NpcParam of the game (tools/game/bossstats_from_params.py): damage negation % and base status resistance (999 = immune)",
               "bosses": out}, open(dst, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    print(f"{len(out)} of {len(world)} bosses → {dst}")
    for n in SKIP.values(): print("  left out:", n)
    for n in miss: print("  no NpcParam row:", n)
    for n in extra: print("  special effect with damage rates, not applied:", n)
    # sanity lines to compare with the wikis (Godrick: 0/0/0/0 physical, 20 magic/fire/lightning, 40 holy)
    for f in ("9101", "9100", "1042360800"):
        if f in out: print(" ", f, out[f])

if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""
quest_check.py — checks every event flag used by gamedata/quests.json against the game's own scripts and params in
gamesrc/ (talk_from_esd.py, events_from_emevd.py, itemlots_from_params.py): who sets it (an NPC talk script, an event, an
item lot or shop row = the flag of picking up / buying that item) and who checks it. A flag nobody sets is suspicious.
Reads the private assets repo only; prints a report, writes nothing. Runs anywhere (cloud included).

  python tools/game/quest_check.py [--npc Millicent] [--missing]
"""
import argparse, json, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gamefiles import ASSETS, GAMESRC  # noqa: E402


def load(path, default=None):
    return json.load(open(path, encoding="utf-8")) if os.path.exists(path) else default


def flags_of(c):
    if isinstance(c, int): return [c]
    if isinstance(c, list): return [f for x in c for f in flags_of(x)]
    if isinstance(c, dict): return [f for k, v in c.items() if k in ("any", "all", "not", "flag") for f in flags_of(v)]
    return []


def collect_pickup_flags(o, out):
    if isinstance(o, dict):
        if isinstance(o.get("flag"), int): out.add(o["flag"])
        for v in o.values(): collect_pickup_flags(v, out)
    elif isinstance(o, list):
        for v in o: collect_pickup_flags(v, out)
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--npc", help="only quests whose NPC name contains this")
    ap.add_argument("--missing", action="store_true", help="only flags no script, lot or shop sets")
    a = ap.parse_args()
    quests = load(os.path.join(ASSETS, "gamedata", "quests.json"))["quests"]
    # the conditions of gamedata/quest_locks.json are checked like steps (shown as "lock:<id>")
    by_q = {q["id"]: q for q in quests}
    for l in load(os.path.join(ASSETS, "gamedata", "quest_locks.json"), {"locks": []})["locks"]:
        if l.get("when") is not None and l["quest"] in by_q:
            by_q[l["quest"]]["steps"] = by_q[l["quest"]]["steps"] + [{"id": "lock:" + l["id"], "when": l["when"]}]
    talk = load(os.path.join(GAMESRC, "talk", "index.json"), {"scripts": {}, "flags": {}})
    ev = load(os.path.join(GAMESRC, "events", "index.json"), {"flags": {}, "lots": {}})
    lots = load(os.path.join(GAMESRC, "itemlots.json"), {})
    pickups = collect_pickup_flags(load(os.path.join(ASSETS, "gamedata", "pickups_pos.json"), {}), set())
    # an event's own id is a flag the game sets when that event ends
    ev_ids = {}
    evdir = os.path.join(GAMESRC, "events")
    for fn in os.listdir(evdir) if os.path.isdir(evdir) else []:
        if fn.startswith("m") or fn.startswith("common"):
            for eid in load(os.path.join(evdir, fn), {}).get("events", {}): ev_ids[int(eid)] = fn[:-5]
    # item lots awarded by talk scripts / events → who hands out a lot's flag
    lot_givers = {}
    for s, i in talk["scripts"].items():
        for l in i.get("lots", []): lot_givers.setdefault(str(l), []).append(s)
    for l, refs in ev.get("lots", {}).items(): lot_givers.setdefault(l, []).extend(refs)
    total = bad = 0
    for q in quests:
        if a.npc and a.npc.lower() not in q["npc"].lower(): continue
        lines = []
        for s in q["steps"]:
            for f in flags_of(s.get("when")):
                total += 1
                t, e = talk["flags"].get(str(f), {}), ev["flags"].get(str(f), {})
                src = []
                if t.get("set"): src.append("talk sets: " + ", ".join(t["set"][:3]))
                if e.get("set"): src.append("event sets: " + ", ".join(e["set"][:2]))
                for ref in lots.get("by_flag", {}).get(str(f), [])[:3]:
                    kind, lid = ref.split(":")
                    giver = lot_givers.get(lid) if kind != "shop" else None
                    src.append(f"{ref}" + (f" (given by {', '.join(giver[:2])})" if giver else ""))
                if f in pickups: src.append("world pickup")
                if f in ev_ids: src.append(f"end of event {ev_ids[f]}/{f}")
                checks = len(t.get("check", [])) + len(e.get("check", []))
                if not src: bad += 1
                if a.missing and src: continue
                lines.append(f"  {s['id']:<12} {f:<11} {' | '.join(src) or '*** nobody sets it ***'}"
                             + (f"  [checked by {checks}]" if checks else ""))
        if lines: print(f"## {q['npc']}\n" + "\n".join(lines))
    print(f"\n{total} flags, {bad} without a known setter"
          + ("" if lots else " (no gamesrc/itemlots.json yet: item-acquisition flags 4xxxxx cannot be resolved)"))


if __name__ == "__main__":
    main()

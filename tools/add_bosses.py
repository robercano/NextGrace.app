#!/usr/bin/env python3
"""add_bosses.py: merges data/overrides/extra_bosses.json (field bosses the source lists lack) into data/flags.json.
extract_flags.py calls merge() at the end; run this file alone to apply a change of the overrides without the source lists.
  python tools/add_bosses.py
"""
import json, os
from collections import Counter
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")

def merge(bosses):
    """Adds or refreshes the extra bosses (by id) in the list, and marks the ones that only appear at night."""
    X = json.load(open(os.path.join(ROOT, "data", "overrides", "extra_bosses.json"), encoding="utf-8"))
    at = {b["id"]: i for i, b in enumerate(bosses)}
    for b in X["bosses"]:
        if b["id"] in at: bosses[at[b["id"]]] = b
        else: bosses.append(b)
    for b in bosses:
        if b["id"] in X["night"]: b["night"] = True
    # label: how to name a boss whose name repeats: "Deathbird (Capital Outskirts)", or the nearest place when the region repeats too
    names, areas = Counter(b["name"] for b in bosses), Counter((b["name"], b["region"]) for b in bosses)
    for b in bosses:
        b.pop("label", None)
        if names[b["name"]] > 1:
            b["label"] = f'{b["name"]} ({b["region"] if areas[b["name"], b["region"]] == 1 else b.get("near") or b["region"]})'
    return bosses

if __name__ == "__main__":
    p = os.path.join(ROOT, "data", "flags.json"); F = json.load(open(p, encoding="utf-8"))
    merge(F["bosses"]); json.dump(F, open(p, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(len(F["bosses"]), "bosses")

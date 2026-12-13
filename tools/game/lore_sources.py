#!/usr/bin/env python3
"""
lore_sources.py — the source pack for a lore summary (guide phase 5): every text of the game that mentions a subject.
For each subject in tools/game/lore_subjects.json it scans, in English (the aliases are English), the item captions
(weapons, armour, talismans, goods, spells, ashes of war), every NPC line of TalkMsg that names it plus every line the subject
itself speaks ("speaker": regexes over TalkMsg ids, whose leading digits are the speaker), and the loading-screen texts, and writes the matches with their Spanish counterpart and ids, so the summary can cite them.

Output: <assets>/gamesrc/lore/<subject>.json (private: game text, never in the public repo) and a one-line count per subject.
The summaries themselves are our own words (data/lore.json in the public repo, CC BY-SA 4.0), written from these packs.

  python tools/game/lore_sources.py [subject ...]
"""
import json, os, re, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gamefiles import GAMESRC, write_json  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
# caption table → (name table, items.json category offset); ids in the packs are items.json ids like the guide page
TABLES = {"WeaponCaption": ("WeaponName", 0), "ProtectorCaption": ("ProtectorName", 0x10000000), "AccessoryCaption": ("AccessoryName", 0x20000000),
          "GoodsCaption": ("GoodsName", 0x40000000), "MagicCaption": ("MagicName", 0x40000000), "GemCaption": ("GemName", 0x80000000)}


def load(lang, table):
    p = os.path.join(GAMESRC, "text", lang, table + ".json")
    return json.load(open(p, encoding="utf-8")) if os.path.exists(p) else {}


def main(only):
    subjects = {k: v for k, v in json.load(open(os.path.join(HERE, "lore_subjects.json"), encoding="utf-8")).items() if not k.startswith("_")}
    if only:
        subjects = {k: subjects[k] for k in only}
    text = {lang: {t: load(lang, t) for t in list(TABLES) + [n for n, _ in TABLES.values()] + ["LoadingText", "LoadingTitle"]} for lang in ("en", "es")}
    talk_en, talk_es = load("en", "TalkMsg"), load("es", "TalkMsg")
    for slug, sub in subjects.items():
        rx = re.compile(r"\b(?:" + "|".join(re.escape(a) for a in sub["aliases"]) + r")\b")
        items, seen = [], set()
        for cap, (name, off) in TABLES.items():
            for gid, t in text["en"][cap].items():
                n = text["en"][name].get(gid, "")
                if not t or "dummy" in t or not (rx.search(t) or rx.search(n)) or t in seen:
                    continue
                seen.add(t)  # the same caption repeats for every upgrade level, affinity or +N
                items.append({"id": int(gid) + off, "table": cap, "en": {"n": n, "d": t},
                              "es": {"n": text["es"][name].get(gid, ""), "d": text["es"][cap].get(gid, "")}})
        own = [re.compile(r) for r in sub.get("speaker", [])]
        talk = [{"id": int(i), "own": any(r.match(i) for r in own), "en": t, "es": talk_es.get(i, "")} for i, t in sorted(talk_en.items(), key=lambda x: int(x[0]))
                 if t and t.strip(". ") and (rx.search(t) or any(r.match(i) for r in own))]
        loading = [{"id": int(i), "en": t, "es": text["es"]["LoadingText"].get(i, "")} for i, t in text["en"]["LoadingText"].items() if rx.search(t)]
        write_json(os.path.join(GAMESRC, "lore", slug + ".json"), {"subject": sub, "items": items, "talk": talk, "loading": loading})
        print(f"{slug}: {len(items)} item texts, {len(talk)} dialogue lines, {len(loading)} loading screens")


if __name__ == "__main__":
    main(sys.argv[1:])

#!/usr/bin/env python3
"""
itemtext_from_gamesrc.py — the official name and description of every item the site knows (data/items.json), in English
and Spanish, from the game text that text_from_msg.py extracted (<assets>/gamesrc/text/<en|es>/). This is the "short
quote" the guide publishes under option B (decided 2026-12-12): the description shown in each item's detail; full dialogue
is not published. Runs anywhere (cloud included); reads and writes the private assets repo only.

Output: <assets>/gamedata/itemtext_en.json and itemtext_es.json = {"<items.json id>": {"n": name, "d": description}}
(served as /gamedata/itemtext_<lang>.json, see GAMEDATA_PUBLIC in worker/index.js; the browser loads it when an item
detail opens). Items are matched by id (items.json ids carry the save's category offset) and, when the id does not give
the same English name (ashes of war, a few cut items), by English name.

  python tools/game/itemtext_from_gamesrc.py
"""
import json, os, re, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gamefiles import ASSETS, GAMESRC, write_json  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TABLES = {"weapon": ("Weapon", 0), "ammo": ("Weapon", 0), "armor": ("Protector", 0x10000000),
          "talisman": ("Accessory", 0x20000000), "goods": ("Goods", 0x40000000), "aow": ("Gem", 0x80000000)}


def clean(s):
    s = re.sub(r"^\[ERROR\]", "", s or "")
    s = re.sub(r"<[^>]+>", "", s)  # colour/font tags
    return s.strip()


def main():
    items = json.load(open(os.path.join(ROOT, "data", "items.json"), encoding="utf-8"))["items"]
    text = {}
    for lang in ("en", "es"):
        d = os.path.join(GAMESRC, "text", lang)
        if not os.path.isdir(d): raise SystemExit(f"missing {d}: run text_from_msg.py first")
        text[lang] = {t: {k: json.load(open(os.path.join(d, f"{t}{k}.json"), encoding="utf-8")) for k in ("Name", "Caption")}
                      for t in {t for t, _ in TABLES.values()}}
    by_name = {t: {} for t in text["en"]}
    for t, tabs in text["en"].items():
        for i, n in tabs["Name"].items(): by_name[t].setdefault(clean(n), i)
    stats = {"items": len(items), "matched": 0, "by_name": 0, "with_description": 0}
    out = {"en": {}, "es": {}}
    for key, it in items.items():
        t, off = TABLES.get(it["k"], (None, 0))
        if not t: continue
        gid = str(int(key) - off)
        if clean(text["en"][t]["Name"].get(gid)) != it["n"]:
            gid = by_name[t].get(it["n"])
            if gid is None: continue
            stats["by_name"] += 1
        stats["matched"] += 1
        base = str(int(gid) - int(gid) % 10000) if t == "Weapon" else gid  # affinity variants share the base text
        for lang in ("en", "es"):
            n = clean(text[lang][t]["Name"].get(gid))
            d = clean(text[lang][t]["Caption"].get(gid) or text[lang][t]["Caption"].get(base))
            if n or d: out[lang][key] = {k: v for k, v in (("n", n), ("d", d)) if v}
        if key in out["en"] and out["en"][key].get("d"): stats["with_description"] += 1
    for lang in ("en", "es"):
        size = write_json(os.path.join(ASSETS, "gamedata", f"itemtext_{lang}.json"), out[lang])
        print(f"itemtext_{lang}.json: {len(out[lang])} items, {size // 1024} KB")
    print(stats)


if __name__ == "__main__":
    main()

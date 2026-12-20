#!/usr/bin/env python3
"""
locations_es.py — Spanish versions of the wiki "where to get it" texts (data/items.json `loc`).

data/locations_es.json = { "_": attribution, "h": [fnv1a32 hex of the English text], "s": [Spanish text] }
The site (I18N.loc in src/i18n.js) hashes an item's English `loc` the same way and shows the Spanish text when the
hash matches; a changed English text simply falls back to English until it is translated again.

The English source is eldenring.wiki.gg (CC BY-SA 4.0); the translation is ours and keeps that licence. Game names
(items, places, NPCs, bosses, graces) stay in English, as in the rest of the site.

Usage:
  python tools/locations_es.py                       # report English texts with no translation (exit 1 if any)
  python tools/locations_es.py --import es.tsv en.json
        es.tsv: lines "k<TAB>spanish", en.json: list of English texts (k = index). Adds/replaces entries.
  python tools/locations_es.py --prune               # drop translations whose English text no longer exists
"""
import argparse, json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "locations_es.json")
ATTR = ("Traducción al español de los textos de ubicación de eldenring.wiki.gg (CC BY-SA 4.0), hecha por Next Grace; "
        "misma licencia. Clave: FNV-1a 32 del texto inglés (unidades UTF-16), ver tools/locations_es.py.")


def fnv(s):
    """FNV-1a 32 over UTF-16 code units, same as I18N.loc in src/i18n.js."""
    h = 0x811C9DC5
    b = s.encode("utf-16-le")
    for i in range(0, len(b), 2):
        h ^= b[i] | (b[i + 1] << 8)
        h = (h * 0x01000193) & 0xFFFFFFFF
    return format(h, "08x")


def load():
    if not os.path.exists(OUT):
        return {}
    d = json.load(open(OUT, encoding="utf-8"))
    return dict(zip(d["h"], d["s"]))


def save(m):
    keys = sorted(m)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump({"_": ATTR, "h": keys, "s": [m[k] for k in keys]}, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")


def english():
    items = json.load(open(os.path.join(ROOT, "data", "items.json"), encoding="utf-8"))["items"]
    return {e["loc"] for e in items.values() if e.get("loc")}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--import", dest="imp", nargs=2, metavar=("ES_TSV", "EN_JSON"))
    ap.add_argument("--prune", action="store_true")
    a = ap.parse_args()
    m = load()
    if a.imp:
        en = json.load(open(a.imp[1], encoding="utf-8"))
        n = 0
        for line in open(a.imp[0], encoding="utf-8"):
            line = line.rstrip("\n")
            if not line.strip():
                continue
            k, es = line.split("\t", 1)
            m[fnv(en[int(k)])] = es.strip()
            n += 1
        print(f"imported {n} texts")
    want = {fnv(t): t for t in english()}
    if a.prune:
        gone = [k for k in m if k not in want]
        for k in gone:
            del m[k]
        print(f"pruned {len(gone)}")
    if a.imp or a.prune:
        save(m)
    missing = [t for k, t in want.items() if k not in m]
    print(f"{len(want) - len(missing)}/{len(want)} English location texts translated")
    for t in sorted(missing)[:20]:
        print("  missing:", t[:120])
    return 1 if missing else 0


if __name__ == "__main__":
    sys.exit(main())

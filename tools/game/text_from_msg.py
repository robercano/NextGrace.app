#!/usr/bin/env python3
"""
text_from_msg.py — every text of the game (item names and descriptions, NPC dialogue, place names, menu and event texts)
from the game's own message files, in English and Spanish, base game and DLC. Source for lore (item descriptions) and for
labelling NPC quests (dialogue lines, TalkMsg). Runs on the PC with the game unpacked (UXM); see tools/game/README.md §5.

Input: the `Game\\msg` folder (or `Game`). Each language folder (engus, spaes, spaar, …) holds `item*.msgbnd.dcx` and
`menu*.msgbnd.dcx` (base, `_dlc01`, `_dlc02`); each BND holds the FMG text tables. They are read directly (soulstruct
decompresses DCX and unpacks BND4; the FMG reader is below), so WitchyBND is not needed. A folder WitchyBND already
unpacked (loose `.fmg` files) works too.

Output (game text: private assets repo only): <assets>/gamesrc/text/<lang>/<Table>.json = {"<id>": "text"} for every
table, DLC tables merged into the base one (`GoodsName_dlc02` → `GoodsName`; the DLC wins on the same id), empty entries
dropped; plus gamesrc/text/report.json (tables, entries per language, source files).

  py -m pip install soulstruct           (Python 3.13; outside Windows also pyooz)
  py tools\\game\\text_from_msg.py "C:\\...\\ELDEN RING\\Game\\msg"
  py tools\\game\\text_from_msg.py <msg folder> --langs engus spaspain spaar    (default: engus spaes spaspain)

Tables worth knowing: GoodsName/GoodsInfo/GoodsCaption (items: name, short and long description), WeaponName/…Caption,
ProtectorName/…Caption (armor), AccessoryName/…Caption (talismans), GemName/…Caption (ashes of war), ArtsName/…Caption
(skills), MagicName/…Caption (spells), NpcName, PlaceName, TalkMsg (all dialogue; ids come from TalkParam.msgId),
EventTextForTalk (menu options in conversations), EventTextForMap, LoadingTitle/LoadingText, BloodMsg, MovieSubtitle.
"""
import argparse, collections, os, re, struct, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gamefiles import GAMESRC, iter_inner, write_json  # noqa: E402

LANG_CODES = {"engus": "en", "spaes": "es", "spaspain": "es", "spaar": "es-419"}  # the Spanish folder is spaes in current versions


def read_fmg(b):
    """{id: text} of an FMG (versions 1 and 2; Elden Ring is 2, 64-bit offsets). Layout as in SoulsFormats' FMG."""
    if len(b) < 0x28: raise ValueError("too short for an FMG")
    big, version = b[1], b[2]
    if big: raise ValueError("big-endian FMG (console)")
    wide = version >= 2
    groups, strings = struct.unpack_from("<ii", b, 0x0C)
    off_table = struct.unpack_from("<q" if wide else "<i", b, 0x18 if wide else 0x14)[0]
    p = 0x28 if wide else 0x1C
    out = {}
    for _ in range(groups):
        idx, first, last = struct.unpack_from("<iii", b, p); p += 16 if wide else 12
        for sid in range(first, last + 1):
            so = struct.unpack_from("<q" if wide else "<i", b, off_table + idx * (8 if wide else 4))[0]; idx += 1
            if so <= 0: continue
            e = so
            while b[e:e + 2] != b"\0\0": e += 2
            out[sid] = b[so:e].decode("utf-16-le", "replace")
    return out


def table_name(inner):
    """'N:\\GR\\...\\GoodsCaption_dlc02.fmg' → ('GoodsCaption', 2)."""
    base = re.sub(r"\.fmg$", "", os.path.basename(inner.replace("\\", "/")), flags=re.I)
    m = re.match(r"(.+?)_dlc0?(\d+)$", base, re.I)
    return (m.group(1), int(m.group(2))) if m else (base, 0)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("msg", help="Game\\msg folder (or Game, or one language folder)")
    ap.add_argument("--langs", nargs="+", default=["engus", "spaes", "spaspain"])
    ap.add_argument("--out", default=os.path.join(GAMESRC, "text"))
    a = ap.parse_args()

    root = a.msg
    if os.path.isdir(os.path.join(root, "msg")): root = os.path.join(root, "msg")
    langs = [(l, os.path.join(root, l)) for l in a.langs if os.path.isdir(os.path.join(root, l))]
    if not langs:  # a single language folder (or a WitchyBND folder) given directly
        langs = [(os.path.basename(os.path.normpath(root)).lower(), root)]
    report = {"langs": {}, "errors": []}
    for lang, folder in langs:
        code = LANG_CODES.get(lang, lang)
        tables = collections.defaultdict(dict)  # name → {dlc level: {id: text}}
        sources = collections.Counter()
        for container, inner, data in iter_inner(folder, [".fmg"]):
            if inner is None:
                report["errors"].append(f"{lang}/{container}: {data}"); continue
            try: entries = read_fmg(data)
            except Exception as ex:
                report["errors"].append(f"{lang}/{container}/{inner}: {ex}"); continue
            name, dlc = table_name(inner)
            tables[name].setdefault(dlc, {}).update(entries)
            sources[container] += 1
        if not tables:
            report["errors"].append(f"{lang}: no FMG found in {folder}"); continue
        counts = {}
        for name, levels in sorted(tables.items()):
            merged = {}
            for dlc in sorted(levels): merged.update(levels[dlc])
            clean = {str(k): v for k, v in sorted(merged.items()) if v and v.strip() and v.strip() != "%null%"}
            if not clean: continue
            write_json(os.path.join(a.out, code, name + ".json"), clean, compact=False)
            counts[name] = len(clean)
        report["langs"][code] = {"folder": lang, "sources": dict(sources), "tables": counts}
        print(f"{code}: {len(counts)} tables, {sum(counts.values())} texts from {len(sources)} containers")
    write_json(os.path.join(a.out, "report.json"), report, compact=False)
    for e in report["errors"][:20]: print("  error:", e)
    print("written to", a.out)
    if not report["langs"]: sys.exit(1)


if __name__ == "__main__":
    main()

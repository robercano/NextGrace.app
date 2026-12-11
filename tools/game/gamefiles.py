"""
gamefiles.py — shared helpers for the text/event/talk extractors (text_from_msg.py, events_from_emevd.py, talk_from_esd.py).

Reads the game's containers straight from the UXM-unpacked `Game` folder, so WitchyBND is optional: a `.msgbnd.dcx`,
`.emevd.dcx` or `.talkesdbnd.dcx` is decompressed (DCX, Oodle) and unpacked (BND4) with soulstruct; a folder that WitchyBND
already unpacked (loose `.fmg` / `.esd` / `.emevd` files) works too.

Where things go (never the public repo): `<assets>/gamesrc/` in the private assets repo (NEXTGRACE_ASSETS or
../nextgrace-assets). `gamesrc/` is not synced to the R2 bucket and the Worker serves nothing from it; what the site will use
from it is decided later and copied to `gamedata/` by a separate step.
"""
import json, os, re

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
ASSETS = os.environ.get("NEXTGRACE_ASSETS") or os.path.join(os.path.dirname(ROOT), "nextgrace-assets")
GAMESRC = os.path.join(ASSETS, "gamesrc")

_patched = False


def _soulstruct():
    """Quiet soulstruct, and outside Windows use pyooz for Oodle (same trick as params_from_regulation.py)."""
    global _patched
    if not _patched:
        import logging; logging.disable(logging.WARNING)  # soulstruct is chatty (Oodle notices, DCX guesses)
        if os.name != "nt":
            try:
                import ooz
                import soulstruct.dcx.oodle as oodle
                oodle.decompress = lambda data, size: ooz.decompress(bytes(data), size)
            except ImportError:
                pass  # only zlib/zstd DCX then; Elden Ring uses Oodle (DCX_KRAK) → pip install pyooz
        _patched = True


def undcx(data):
    """Bytes of a file that may be DCX-compressed."""
    if data[:4] != b"DCX\0": return data
    _soulstruct()
    from soulstruct.dcx import decompress
    out = decompress(data)
    return out[0] if isinstance(out, tuple) else out


def binder_entries(data):
    """[(entry name, bytes)] of a BND3/BND4 (DCX or not)."""
    data = undcx(data)
    _soulstruct()
    from soulstruct.containers import Binder
    b = Binder.from_bytes(data)
    return [(os.path.basename(e.path.replace("\\", "/")), bytes(e.data)) for e in b.entries]


def iter_inner(path, inner_exts):
    """Yields (container name, inner name, bytes) for every inner file with one of `inner_exts` found under `path`:
    loose files, DCX-compressed files and BND containers (by magic, whatever their extension)."""
    paths = [path] if os.path.isfile(path) else sorted(
        os.path.join(d, f) for d, _, fs in os.walk(path) for f in fs)
    for p in paths:
        name = os.path.basename(p)
        low = name.lower()
        if low.endswith((".bak", ".json", ".xml", ".txt", ".csv", ".py")): continue
        with open(p, "rb") as fh: head = fh.read(4)
        if head not in (b"DCX\0", b"BND4", b"BND3") and not any(low.endswith(e) or low.endswith(e + ".dcx") for e in inner_exts):
            continue
        try:
            with open(p, "rb") as fh: raw = undcx(fh.read())
        except Exception as ex:
            yield name, None, ex; continue
        if raw[:4] in (b"BND4", b"BND3"):
            try:
                for inner, b in binder_entries(raw):
                    if any(inner.lower().endswith(e) or inner.lower().endswith(e + ".dcx") for e in inner_exts):
                        yield name, re.sub(r"\.dcx$", "", inner, flags=re.I), undcx(b)
            except Exception as ex:
                yield name, None, ex
        elif any(low.endswith(e) or low.endswith(e + ".dcx") for e in inner_exts):
            yield name, re.sub(r"\.dcx$", "", name, flags=re.I), raw


def stem(name):
    """'m60_42_36_00.emevd.dcx' → 'm60_42_36_00'."""
    return re.split(r"\.", os.path.basename(name), maxsplit=1)[0]


def write_json(path, obj, compact=True):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as fh:
        if compact: json.dump(obj, fh, ensure_ascii=False, separators=(",", ":"), sort_keys=False)
        else: json.dump(obj, fh, ensure_ascii=False, indent=1)
    return os.path.getsize(path)


def read_param_csv(path):
    """{row id: {field: value}} of a CSV written by params_from_regulation.py (or Smithbox)."""
    import csv
    out = {}
    with open(path, encoding="utf-8-sig", newline="") as fh:
        for row in csv.DictReader(fh):
            try: out[int(row.get("ID") or row.get("Row ID") or row.get("id"))] = row
            except (TypeError, ValueError): pass
    return out

#!/usr/bin/env python3
"""
stitch_maptiles.py — rebuilds the in-game world map at full resolution from the game's own map tiles
(Game/menu/71_maptile.tpfbhd), so the site's map backgrounds come from the owner's copy of the game and nothing is copied
from anywhere else. Runs on the PC with the game unpacked (UXM); see tools/game/README.md, section 4.

Input: the folder WitchyBND makes from 71_maptile.tpfbhd (thousands of MENU_MapTile_*.tpf.dcx). Each .tpf.dcx holds one
DDS texture; DCX is decompressed with soulstruct (the game's oo2core DLL, same as pickups_from_msb.py), the TPF container is
read by a minimal reader below and the DDS decoded with Pillow. Folders of already converted .dds or .png tiles (texconv)
work too.

Tile names: MENU_MapTile_M<map>_L<level>_<x>_<y>_<mask>. M00 = the Lands Between, M01 = underground, M10 = Realm of Shadow;
L0 is the most detailed level. <mask> marks variants of a tile (map states); the default variant 00000000 wins, otherwise the
lowest mask. Every variant found is listed in the report so another one can be picked with --mask.

Output (game art: private assets repo only, never the public one): <assets>/mapsrc/M00.webp, M01.webp, M10.webp plus
mapsrc/report.json. mapsrc/ is not synced to the bucket; tools/game/tile_map.py turns it into the site's tile pyramid.

  py -m pip install soulstruct pillow
  py tools\\game\\stitch_maptiles.py "C:\\...\\Game\\menu\\71_maptile-tpfbhd"            # stitches L0 of every map
  py tools\\game\\stitch_maptiles.py <folder> --level 1 --maps M00 --mask M00:00000001   # options
"""
import argparse, collections, glob, io, json, os, re, struct, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
ASSETS = os.environ.get("NEXTGRACE_ASSETS") or os.path.join(os.path.dirname(ROOT), "nextgrace-assets")
NAME = re.compile(r"MENU_MapTile_M(\d+)_L(\d+)_(\d+)_(\d+)_([0-9A-Fa-f]+)", re.I)


def read_tpf(b):
    """Minimal TPF reader (PC): [(name, dds bytes)]. Layout as in SoulsFormats' TPF."""
    if b[:4] != b"TPF\0": raise ValueError("not a TPF")
    count = struct.unpack_from("<i", b, 8)[0]; platform, flag2, encoding = b[12], b[13], b[14]
    if platform != 0: raise ValueError(f"platform {platform} (not PC)")
    out, p = [], 16
    for _ in range(count):
        off, size, fmt, typ, mips, flags1 = struct.unpack_from("<IiBBBB", b, p); p += 12
        name_off, has_float = struct.unpack_from("<Ii", b, p); p += 8
        if has_float == 1:
            _, length = struct.unpack_from("<ii", b, p); p += 8 + length
        if encoding == 1:
            e = name_off
            while b[e:e + 2] != b"\0\0": e += 2
            name = b[name_off:e].decode("utf-16-le")
        else:
            name = b[name_off:b.index(b"\0", name_off)].decode("shift-jis", "replace")
        data = b[off:off + size]
        if flags1 in (2, 3):
            from soulstruct.dcx import decompress
            with tempfile.NamedTemporaryFile(suffix=".dcx", delete=False) as t: t.write(data)
            try: data, _ = decompress(t.name)
            finally: os.unlink(t.name)
        out.append((name, data))
    return out


def decode_dds(data, name):
    from PIL import Image
    try:
        im = Image.open(io.BytesIO(data)); im.load(); return im.convert("RGB")
    except Exception:
        pass
    # formats Pillow cannot read: texconv (DirectXTex) if it is on PATH
    with tempfile.TemporaryDirectory() as d:
        src = os.path.join(d, "t.dds"); open(src, "wb").write(data)
        try: subprocess.run(["texconv", "-nologo", "-y", "-ft", "png", "-o", d, src], check=True, capture_output=True)
        except Exception as e: raise RuntimeError(f"{name}: Pillow cannot decode this DDS and texconv is not on PATH ({e})")
        return Image.open(os.path.join(d, "t.png")).convert("RGB")


def scan(folder):
    """{(map, level, x, y, mask): path} for every tile file under folder."""
    found = {}
    for path in glob.glob(os.path.join(folder, "**", "*"), recursive=True):
        low = path.lower()
        if not (low.endswith(".tpf.dcx") or low.endswith(".tpf") or low.endswith(".dds") or low.endswith(".png")): continue
        m = NAME.search(os.path.basename(path))
        if not m: continue
        key = ("M" + m.group(1).zfill(2), int(m.group(2)), int(m.group(3)), int(m.group(4)), m.group(5).upper())
        # prefer the ready image over the container when both exist
        if key not in found or low.endswith(".png") or (low.endswith(".dds") and found[key].lower().endswith(".dcx")): found[key] = path
    return found


def load_tile(path):
    from PIL import Image
    low = path.lower()
    if low.endswith(".png"): return Image.open(path).convert("RGB")
    if low.endswith(".dds"): return decode_dds(open(path, "rb").read(), path)
    if low.endswith(".dcx"):
        from soulstruct.dcx import decompress
        raw, _ = decompress(path)
    else:
        raw = open(path, "rb").read()
    texs = read_tpf(raw)
    if not texs: raise ValueError("empty TPF")
    return decode_dds(texs[0][1], texs[0][0])


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("folder")
    ap.add_argument("--level", type=int, default=0)
    ap.add_argument("--maps", default="", help="comma list, e.g. M00,M10 (default: all found)")
    ap.add_argument("--mask", action="append", default=[], help="MAP:MASK to prefer another tile variant, e.g. M00:00000001")
    ap.add_argument("--out", default=os.path.join(ASSETS, "mapsrc"))
    ap.add_argument("--quality", type=int, default=92)
    a = ap.parse_args()
    from PIL import Image
    Image.MAX_IMAGE_PIXELS = None

    found = scan(a.folder)
    if not found: sys.exit(f"no MENU_MapTile_* files under {a.folder}")
    report = {"level": a.level, "maps": {}}
    variants = collections.defaultdict(collections.Counter)
    for (mp, lv, x, y, mask) in found: variants[(mp, lv)][mask] += 1
    for (mp, lv), c in sorted(variants.items()):
        print(f"{mp} L{lv}: {sum(c.values())} tiles, masks {dict(sorted(c.items()))}")
    prefer = dict(s.upper().split(":", 1) for s in a.mask)
    wanted = [m.strip().upper() for m in a.maps.split(",") if m.strip()] or sorted({k[0] for k in found})
    os.makedirs(a.out, exist_ok=True)
    for mp in wanted:
        cells = collections.defaultdict(dict)
        for (m, lv, x, y, mask), path in found.items():
            if m == mp and lv == a.level: cells[(x, y)][mask] = path
        if not cells: print(f"{mp}: no tiles at level {a.level}"); continue
        xs = [x for x, _ in cells]; ys = [y for _, y in cells]
        x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
        first = load_tile(next(iter(cells.values()))[sorted(next(iter(cells.values())))[0]])
        ts = first.size[0]
        W, H = (x1 - x0 + 1) * ts, (y1 - y0 + 1) * ts
        print(f"{mp}: grid x {x0}..{x1}, y {y0}..{y1}, tile {first.size[0]}x{first.size[1]} → {W}x{H}", flush=True)
        canvas = Image.new("RGB", (W, H), (0, 0, 0))
        used, errors = collections.Counter(), []
        for i, ((x, y), byMask) in enumerate(sorted(cells.items())):
            mask = prefer.get(mp) if prefer.get(mp) in byMask else ("00000000" if "00000000" in byMask else sorted(byMask)[0])
            try:
                t = load_tile(byMask[mask])
                if t.size != (ts, ts): t = t.resize((ts, ts), Image.LANCZOS)
                # rows: tile y grows downwards on the canvas; tile_map.py detects and fixes a flipped map when it registers it
                canvas.paste(t, ((x - x0) * ts, (y - y0) * ts)); used[mask] += 1
            except Exception as e:
                errors.append(f"{os.path.basename(byMask[mask])}: {type(e).__name__}: {str(e)[:100]}")
            if i % 200 == 0: print(f"  {i}/{len(cells)}", flush=True)
        dst = os.path.join(a.out, f"{mp}.webp")
        canvas.save(dst, "WEBP", quality=a.quality, method=4)
        report["maps"][mp] = {"grid": [x0, x1, y0, y1], "tile": ts, "size": [W, H], "used_masks": dict(used),
                              "masks": dict(variants[(mp, a.level)]), "errors": errors[:50], "error_count": len(errors)}
        print(f"  → {dst} ({os.path.getsize(dst) // 1024} KB), {len(errors)} errors" + (f", e.g. {errors[0]}" if errors else ""))
    report["all_levels"] = {f"{m} L{lv}": dict(c) for (m, lv), c in sorted(variants.items())}
    json.dump(report, open(os.path.join(a.out, "report.json"), "w"), indent=1)
    print("report:", os.path.join(a.out, "report.json"))


if __name__ == "__main__":
    main()

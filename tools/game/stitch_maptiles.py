#!/usr/bin/env python3
"""
stitch_maptiles.py — rebuilds the in-game world map at full resolution from the game's own map tiles
(Game/menu/71_maptile.tpfbhd), so the site's map backgrounds come from the owner's copy of the game and nothing is copied
from anywhere else. Runs on the PC with the game unpacked (UXM); see tools/game/README.md, section 4.

Input: the game's menu folder unpacked with UXM (Game/menu), or the 71_maptile*.tpfbhd files themselves: the split
binder (.tpfbhd + .tpfbdt) is read directly, no WitchyBND needed. Each entry is a MENU_MapTile_*.tpf.dcx holding one
DDS texture; DCX is decompressed with soulstruct (the game's oo2core DLL, same as pickups_from_msb.py), the TPF container
is read by a minimal reader below and the DDS decoded with Pillow. A folder WitchyBND made from the binder, or folders of
already converted .dds / .png tiles (texconv), work too.

Tile names: MENU_MapTile_M<map>_L<level>_<x>_<y>_<mask>. M00 = the Lands Between, M01 = underground, M10 = Realm of Shadow;
L0 is the most detailed level. <mask> is a bit set of map fragments: 00000000 is the tile with nothing revealed, and a cell
that one or more fragments draw on has one variant per combination of them (e.g. 1, 8 and 9 = both). The fully revealed
map is the variant with the most bits per cell (ties: the highest mask); --base stitches the unrevealed 00000000 tiles and
--mask MAP:MASK forces one variant where it exists. Some bits are world states rather than fragments (e.g. the capital
after the Erdtree burns): --allow MAP:BITS keeps only variants made of those bits, and --dump-bits writes one preview per
bit (mapsrc/bits/<map>_<bit>.jpg) to tell them apart. Tile rows are bottom-up (y grows northwards). Every variant found is
listed in the report.

Some variants are unused or junk (a white debug tile, a burnt Leyndell drawn beside the real one), so by default each cell
takes the variant that looks most like the site's current background at that spot (icons/map/<layer>.webp in the assets
repo, aligned with the offsets in REF below, measured by tools/game/tile_map.py): it only picks among the game's own tiles,
no pixel of the reference is used. --no-ref falls back to the most-bits rule.

Output (game art: private assets repo only, never the public one): <assets>/mapsrc/M00.webp, M01.webp, M10.webp plus
mapsrc/report.json. mapsrc/ is not synced to the bucket; tools/game/tile_map.py turns it into the site's tile pyramid.

  py -m pip install soulstruct pillow
  py tools\\game\\stitch_maptiles.py "C:\\...\\ELDEN RING\\Game\\menu"                    # stitches L0 of every map
  py tools\\game\\stitch_maptiles.py <folder> --level 1 --maps M00 --mask M00:00000001   # options
"""
import argparse, collections, glob, io, json, os, re, struct, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
ASSETS = os.environ.get("NEXTGRACE_ASSETS") or os.path.join(os.path.dirname(ROOT), "nextgrace-assets")
# map → (reference background, frame offset of the stitched image in map units: frame = stitched px + offset). Rows bottom-up.
REF = {"M00": ("tlb", 2.0, 2.5), "M01": ("gugr", 1.9, 2.4), "M10": ("sote", -649.8, -272.2)}
FRAME = (9645, 9119)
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
        im = Image.open(io.BytesIO(data)); im.load(); return im.convert("RGBA")
    except Exception:
        pass
    # formats Pillow cannot read: texconv (DirectXTex) if it is on PATH
    with tempfile.TemporaryDirectory() as d:
        src = os.path.join(d, "t.dds"); open(src, "wb").write(data)
        try: subprocess.run(["texconv", "-nologo", "-y", "-ft", "png", "-o", d, src], check=True, capture_output=True)
        except Exception as e: raise RuntimeError(f"{name}: Pillow cannot decode this DDS and texconv is not on PATH ({e})")
        return Image.open(os.path.join(d, "t.png")).convert("RGBA")


def read_bxf4(bhd_path):
    """Minimal split-binder reader (BHF4 header + BDT data, layout as in SoulsFormats' BXF4): [(name, bytes)].
    soulstruct's Binder is the fallback (2.6 fails on some split binders)."""
    h = open(bhd_path, "rb").read()
    if h[:4] != b"BHF4": raise ValueError("not a BHF4 header")
    if h[9]: raise ValueError("big-endian binder")
    bdt = os.path.splitext(bhd_path)[0] + os.path.splitext(bhd_path)[1].replace("bhd", "bdt")
    d = open(bdt, "rb").read()
    count = struct.unpack_from("<i", h, 0x0C)[0]; entry_size = struct.unpack_from("<q", h, 0x20)[0]
    unicode, raw = h[0x30], h[0x31]
    bit_big_endian = not h[0x0A]
    rev = bit_big_endian or (raw & 1 and not raw & 0x80)
    fmt = raw if rev else int(f"{raw:08b}"[::-1], 2)
    out, p = [], 0x40
    for _ in range(count):
        q = p + 8
        size = struct.unpack_from("<q", h, q)[0]; q += 8
        if fmt & 0x20: q += 8  # uncompressed size
        if fmt & 0x10: off = struct.unpack_from("<q", h, q)[0]; q += 8
        else: off = struct.unpack_from("<I", h, q)[0]; q += 4
        if fmt & 0x02: q += 4  # id
        name = ""
        if fmt & 0x0C:
            no = struct.unpack_from("<I", h, q)[0]; q += 4
            if unicode:
                e = no
                while h[e:e + 2] != b"\0\0": e += 2
                name = h[no:e].decode("utf-16-le")
            else:
                name = h[no:h.index(b"\0", no)].decode("shift-jis", "replace")
        if fmt == 0x04: q += 8
        out.append((name, d[off:off + size]))
        p += entry_size
    return out


def binder_entries(bhd):
    try:
        return read_bxf4(bhd)
    except Exception as e:
        print(f"  built-in reader failed on {os.path.basename(bhd)} ({type(e).__name__}: {e}); trying soulstruct", flush=True)
        from soulstruct.containers import Binder
        return [(en.name, en.data) for en in Binder.from_path(bhd).entries]


def dcx_bytes(data):
    from soulstruct.dcx import decompress
    raw, _ = decompress(data)
    return raw


def tile_image(raw_tpf_or_dcx, name):
    raw = dcx_bytes(raw_tpf_or_dcx) if raw_tpf_or_dcx[:4] == b"DCX\0" else raw_tpf_or_dcx
    texs = read_tpf(raw)
    if not texs: raise ValueError("empty TPF")
    return decode_dds(texs[0][1], texs[0][0] or name)


def scan(src):
    """{(map, level, x, y, mask): loader} for every tile under src: a folder (files, or 71_maptile*.tpfbhd binders in it,
    searched recursively) or a .tpfbhd file."""
    found, binders = {}, []
    paths = [src] if os.path.isfile(src) else glob.glob(os.path.join(src, "**", "*"), recursive=True)
    for path in paths:
        low = path.lower()
        if low.endswith("bhd") and "maptile" in low: binders.append(path); continue
        if not (low.endswith(".tpf.dcx") or low.endswith(".tpf") or low.endswith(".dds") or low.endswith(".png")): continue
        m = NAME.search(os.path.basename(path))
        if not m: continue
        key = ("M" + m.group(1).zfill(2), int(m.group(2)), int(m.group(3)), int(m.group(4)), m.group(5).upper())
        rank = 2 if low.endswith(".png") else 1 if low.endswith(".dds") else 0  # prefer the ready image over the container
        if key not in found or rank > found[key][0]: found[key] = (rank, (lambda p=path: load_tile(p)))
    for bhd in sorted(binders):
        entries = binder_entries(bhd)
        n = 0
        for name, data in entries:
            m = NAME.search(name.replace("\\", "/").rsplit("/", 1)[-1])
            if not m: continue
            key = ("M" + m.group(1).zfill(2), int(m.group(2)), int(m.group(3)), int(m.group(4)), m.group(5).upper())
            if key not in found: found[key] = (-1, (lambda d=data, nm=name: tile_image(d, nm))); n += 1
        print(f"{os.path.basename(bhd)}: {len(entries)} entries, {n} map tiles", flush=True)
    return {k: v[1] for k, v in found.items()}


def load_tile(path):
    from PIL import Image
    low = path.lower()
    if low.endswith(".png"): return Image.open(path).convert("RGBA")
    if low.endswith(".dds"): return decode_dds(open(path, "rb").read(), path)
    return tile_image(open(path, "rb").read(), path)


def main():
    for st in (sys.stdout, sys.stderr):  # Windows consoles/pipes default to cp1252
        try: st.reconfigure(encoding="utf-8", errors="replace")
        except Exception: pass
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("folder")
    ap.add_argument("--level", type=int, default=0)
    ap.add_argument("--maps", default="", help="comma list, e.g. M00,M10 (default: all found)")
    ap.add_argument("--mask", action="append", default=[], help="MAP:MASK to prefer another tile variant, e.g. M00:00000001")
    ap.add_argument("--base", action="store_true", help="unrevealed map (mask 00000000) instead of the fully revealed one")
    ap.add_argument("--allow", action="append", default=[], help="MAP:HEXBITS, only variants whose mask uses these bits, e.g. M00:0003FFFF")
    ap.add_argument("--dump-bits", action="store_true", help="also write mapsrc/bits/<map>_<bit>.jpg, one preview per mask bit")
    ap.add_argument("--no-ref", action="store_true", help="do not use the current backgrounds to choose among tile variants")
    ap.add_argument("--out", default=os.path.join(ASSETS, "mapsrc"))
    ap.add_argument("--quality", type=int, default=92)
    a = ap.parse_args()
    from PIL import Image
    Image.MAX_IMAGE_PIXELS = None

    found = scan(a.folder)
    if not found: sys.exit(f"no MENU_MapTile_* tiles under {a.folder} (expected Game\\menu with 71_maptile.tpfbhd/.tpfbdt from UXM)")
    report = {"level": a.level, "maps": {}}
    variants = collections.defaultdict(collections.Counter)
    for (mp, lv, x, y, mask) in found: variants[(mp, lv)][mask] += 1
    for (mp, lv), c in sorted(variants.items()):
        print(f"{mp} L{lv}: {sum(c.values())} tiles, masks {dict(sorted(c.items()))}")
    prefer = dict(s.upper().split(":", 1) for s in a.mask)
    allows = dict(s.upper().split(":", 1) for s in a.allow)
    wanted = [m.strip().upper() for m in a.maps.split(",") if m.strip()] or sorted({k[0] for k in found})
    os.makedirs(a.out, exist_ok=True)
    for mp in wanted:
        cells = collections.defaultdict(dict)
        for (m, lv, x, y, mask), loader in found.items():
            if m == mp and lv == a.level: cells[(x, y)][mask] = loader
        if not cells: print(f"{mp}: no tiles at level {a.level}"); continue
        xs = [x for x, _ in cells]; ys = [y for _, y in cells]
        x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
        c0 = next(iter(cells.values())); first = c0[sorted(c0)[0]]()
        ts = first.size[0]
        W, H = (x1 - x0 + 1) * ts, (y1 - y0 + 1) * ts
        print(f"{mp}: grid x {x0}..{x1}, y {y0}..{y1}, tile {first.size[0]}x{first.size[1]} -> {W}x{H}", flush=True)
        canvas = Image.new("RGB", (W, H), (0, 0, 0))
        used, errors, alpha_tiles = collections.Counter(), [], 0
        allow = int(allows[mp], 16) if mp in allows else None
        def tile(byMask, mask):
            """the variant over the base tile (variants with transparent pixels are overlays)"""
            nonlocal alpha_tiles
            t = byMask[mask]()
            if t.size != (ts, ts): t = t.resize((ts, ts), Image.LANCZOS)
            if t.mode == "RGBA" and t.getchannel("A").getextrema()[0] < 255:
                alpha_tiles += 1
                if mask != "00000000" and "00000000" in byMask:
                    b = byMask["00000000"]().convert("RGBA")
                    if b.size != (ts, ts): b = b.resize((ts, ts), Image.LANCZOS)
                    t = Image.alpha_composite(b, t)
            return t.convert("RGB")
        pos = lambda x, y: ((x - x0) * ts, (y1 - y) * ts)  # rows are bottom-up
        ref = None
        if not a.no_ref and mp in REF and os.path.exists(os.path.join(ASSETS, "icons", "map", REF[mp][0] + ".webp")):
            ref = Image.open(os.path.join(ASSETS, "icons", "map", REF[mp][0] + ".webp")).convert("RGB")
            print(f"  choosing variants by likeness to icons/map/{REF[mp][0]}.webp", flush=True)
        from PIL import ImageChops, ImageStat
        def ref_crop(x, y):
            if ref is None: return None
            _, ox, oy = REF[mp]; px, py = pos(x, y)
            fx, fy = px + ox, py + oy
            if fx < 0 or fy < 0 or fx + ts > FRAME[0] or fy + ts > FRAME[1]: return None
            sx, sy = ref.size[0] / FRAME[0], ref.size[1] / FRAME[1]
            return ref.crop((round(fx * sx), round(fy * sy), round((fx + ts) * sx), round((fy + ts) * sy))).resize((32, 32), Image.BILINEAR)
        def likeness(byMask, k, rc):
            t = tile(byMask, k).resize((32, 32), Image.BILINEAR)
            return sum(ImageStat.Stat(ImageChops.difference(t, rc)).mean) / 3
        by_ref = 0
        for i, ((x, y), byMask) in enumerate(sorted(cells.items())):
            cands = [k for k in byMask if allow is None or int(k, 16) & ~allow == 0] or list(byMask)
            if prefer.get(mp) in byMask: mask = prefer[mp]
            elif a.base and "00000000" in byMask: mask = "00000000"
            else:
                mask = max(cands, key=lambda k: (bin(int(k, 16)).count("1"), int(k, 16)))  # every (allowed) fragment revealed
                rc = ref_crop(x, y) if len(cands) > 1 else None
                if rc is not None:
                    try:
                        d = {k: likeness(byMask, k, rc) for k in cands}
                        best = min(d.values())
                        # among the variants within 3 levels of the best, the one with most bits
                        mask = max((k for k in cands if d[k] <= best + 3), key=lambda k: (bin(int(k, 16)).count("1"), int(k, 16)))
                        by_ref += 1
                    except Exception as e:
                        errors.append(f"{mp} {x},{y} likeness: {type(e).__name__}: {str(e)[:80]}")
            try:
                canvas.paste(tile(byMask, mask), pos(x, y)); used[mask] += 1
            except Exception as e:
                errors.append(f"{mp} {x},{y} {mask}: {type(e).__name__}: {str(e)[:100]}")
            if i % 200 == 0: print(f"  {i}/{len(cells)}", flush=True)
        if a.dump_bits:
            bd = os.path.join(a.out, "bits"); os.makedirs(bd, exist_ok=True)
            sc = 8; small = ts // sc
            base = Image.new("RGB", (W // sc, H // sc))
            for (x, y), byMask in cells.items():
                if "00000000" in byMask:
                    try: base.paste(tile(byMask, "00000000").resize((small, small)), tuple(v // sc for v in pos(x, y)))
                    except Exception: pass
            dim = Image.eval(base, lambda v: v * 35 // 100)
            bits = sorted({b for (x, y), bm in cells.items() for k in bm for b in range(32) if int(k, 16) >> b & 1})
            for b in bits:
                im, n = dim.copy(), 0
                for (x, y), byMask in cells.items():
                    ks = sorted((k for k in byMask if int(k, 16) >> b & 1), key=lambda k: (bin(int(k, 16)).count("1"), int(k, 16)))
                    if not ks: continue
                    try: im.paste(tile(byMask, ks[0]).resize((small, small)), tuple(v // sc for v in pos(x, y))); n += 1
                    except Exception: pass
                im.save(os.path.join(bd, f"{mp}_{1 << b:08X}.jpg"), quality=80)
                print(f"  bit {1 << b:08X}: {n} cells", flush=True)
        dst = os.path.join(a.out, f"{mp}.webp")
        canvas.save(dst, "WEBP", quality=a.quality, method=4)
        report["maps"][mp] = {"grid": [x0, x1, y0, y1], "tile": ts, "size": [W, H], "used_masks": dict(used),
                              "masks": dict(variants[(mp, a.level)]), "errors": errors[:50], "error_count": len(errors),
                              "alpha_tiles": alpha_tiles, "rows": "bottom-up", "chosen_by_ref": by_ref}
        print(f"  -> {dst} ({os.path.getsize(dst) // 1024} KB), {len(errors)} errors" + (f", e.g. {errors[0]}" if errors else ""))
    report["all_levels"] = {f"{m} L{lv}": dict(c) for (m, lv), c in sorted(variants.items())}
    json.dump(report, open(os.path.join(a.out, "report.json"), "w"), indent=1)
    print("report:", os.path.join(a.out, "report.json"))


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""
tile_map.py — turns the full-resolution map images rebuilt from the game (mapsrc/M00.webp, M01, M10 from stitch_maptiles.py)
into the tile pyramid the site's map loads with Leaflet (icons/map/tiles/<rev>/<layer>/<z>/<x>/<y>.webp + manifest.json).

Alignment: the map's coordinates (markers, routes, graces_pos) live in a fixed frame of W×H units (map.html, data/map.json).
The current low-resolution backgrounds (icons/map/tlb|gugr|sote.webp) already sit in that frame, so they serve only as the
reference to register each game image against (SIFT features + RANSAC similarity, trying the four flips). Nothing from the
reference ends up in the tiles: pixels come only from the game images; parts of a layer the game image does not cover (the
Realm of Shadow inset, the edges of the underground) show the Lands Between darkened, as the game does.

Tiles follow Leaflet's CRS.Simple pixel grid for bounds [[0,0],[H,W]]: at zoom z one unit is 2^z px, x = lng·2^z,
y = −lat·2^z, so image row r (from the top) is at y = (r − H)·2^z and tile rows are negative. z = 0 is one pixel per unit;
the top zoom is the first at which the game image is not upsampled by more than ~1.4×.

  pip install opencv-python-headless numpy pillow
  python tools/game/tile_map.py                       # all layers, writes into the assets repo (icons/map/tiles/)
  python tools/game/tile_map.py --layers tlb --check  # only the registration report and a preview, no tiles
"""
import argparse, json, math, os, shutil, sys, time

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
ASSETS = os.environ.get("NEXTGRACE_ASSETS") or os.path.join(os.path.dirname(ROOT), "nextgrace-assets")
W, H = 9645, 9119  # map frame (map.html W/H, data/map.json crs)
TS = 256
LAYERS = {  # layer → (game image, reference background, fill outside the game image)
    "tlb": ("M00", "tlb", None),
    "gugr": ("M01", "gugr", "M00"),
    "sote": ("M10", "sote", "M00"),
}
DARK = 0.30  # brightness of the Lands Between under the other layers


def load(path, cv2, np):
    from PIL import Image
    Image.MAX_IMAGE_PIXELS = None
    return cv2.cvtColor(np.asarray(Image.open(path).convert("RGB")), cv2.COLOR_RGB2BGR)


def register(src, ref, cv2, np, work=2400):
    """3×3 matrix: source pixel → frame unit. Tries the four flips of the source, keeps the one with most inliers."""
    sf = work / max(src.shape[:2]); rf = work / max(ref.shape[:2])
    s = cv2.cvtColor(cv2.resize(src, None, fx=sf, fy=sf, interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
    r = cv2.cvtColor(cv2.resize(ref, None, fx=rf, fy=rf, interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
    clahe = cv2.createCLAHE(2.0, (8, 8)); s, r = clahe.apply(s), clahe.apply(r)
    sift = cv2.SIFT_create(8000)
    kr, dr = sift.detectAndCompute(r, None)
    best = None
    for fx, fy in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
        sv = s[::fy, ::fx]
        ks, ds = sift.detectAndCompute(sv, None)
        if ds is None or len(ks) < 10: continue
        m = cv2.BFMatcher().knnMatch(ds, dr, k=2)
        good = [a for a, b in (p for p in m if len(p) == 2) if a.distance < 0.75 * b.distance]
        if len(good) < 10: continue
        ps = np.float32([ks[g.queryIdx].pt for g in good]); pr = np.float32([kr[g.trainIdx].pt for g in good])
        A, inl = cv2.estimateAffinePartial2D(ps, pr, method=cv2.RANSAC, ransacReprojThreshold=4.0, maxIters=5000)
        if A is None: continue
        n = int(inl.sum())
        if not best or n > best[0]:
            err = np.sqrt((((ps[inl[:, 0] == 1] @ A[:, :2].T) + A[:, 2] - pr[inl[:, 0] == 1]) ** 2).sum(1)).mean()
            best = (n, len(good), (fx, fy), A, err)
    if not best: raise RuntimeError("registration failed: no consistent matches")
    n, ng, (fx, fy), A, err = best
    hs, ws = s.shape
    # source px → small source (with flip) → small ref → ref px → frame units
    M_flip = np.array([[fx * sf, 0, (ws - 1) * (fx < 0)], [0, fy * sf, (hs - 1) * (fy < 0)], [0, 0, 1]], float)
    M_aff = np.vstack([A, [0, 0, 1]])
    M_ref = np.diag([W / (ref.shape[1] * rf), H / (ref.shape[0] * rf), 1.0])
    M = M_ref @ M_aff @ M_flip
    scale = math.sqrt(abs(np.linalg.det(M[:2, :2])))  # frame units per source px
    info = {"inliers": n, "matches": ng, "flip": [fx, fy], "err_units": round(float(err) * W / (ref.shape[1] * rf), 1),
            "units_per_px": round(scale, 4), "rotation_deg": round(math.degrees(math.atan2(M[1, 0], M[0, 0])), 2)}
    return M, info


def warp_tile(src, M_unit_to_src, z, tx, ty, cv2, np):
    """BGR tile and coverage mask for tile (tx, ty) at zoom z, sampled from src through unit→src."""
    s = 2.0 ** z
    # tile pixel (i, j) → unit (x, row): x = (tx·256 + i)/s, row = (ty·256 + j)/s + H
    T = np.array([[1 / s, 0, tx * TS / s], [0, 1 / s, ty * TS / s + H], [0, 0, 1]], float)
    A = (M_unit_to_src @ T)[:2]
    interp = cv2.INTER_AREA if s * abs(np.linalg.det(M_unit_to_src[:2, :2])) ** 0.5 > 1.5 else cv2.INTER_LINEAR
    img = cv2.warpAffine(src, A, (TS, TS), flags=interp | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0))
    mask = cv2.warpAffine(np.full(src.shape[:2], 255, np.uint8), A, (TS, TS), flags=cv2.INTER_NEAREST | cv2.WARP_INVERSE_MAP, borderValue=0)
    return img, mask


def overlay_alpha(src, ref, M, cv2, np, cell=256, max_diff=10.0):
    """Alpha for a layer drawn over the darkened Lands Between (the underground): transparent where the game image is
    black (transparent texels lost in the stitch) and on whole cells that do not look like the reference at all (unused
    variants, e.g. a second copy of a region): those show the fill instead. The reference only decides; no pixel of it is used."""
    alpha = np.where(src.max(2) >= 10, 255, 0).astype(np.uint8)
    sx, sy = ref.shape[1] / W, ref.shape[0] / H
    dropped = 0
    for cy in range(0, src.shape[0], cell):
        for cx in range(0, src.shape[1], cell):
            m = alpha[cy:cy + cell, cx:cx + cell]
            if m.mean() < 8: continue
            (fx0, fy0), (fx1, fy1) = [(M @ np.array([x, y, 1.0]))[:2] for x, y in ((cx, cy), (cx + cell, cy + cell))]
            if fx0 < 0 or fy0 < 0 or fx1 > W or fy1 > H: continue
            r = ref[round(fy0 * sy):round(fy1 * sy), round(fx0 * sx):round(fx1 * sx)]
            if r.size == 0: continue
            t = cv2.resize(src[cy:cy + cell, cx:cx + cell], (32, 32), interpolation=cv2.INTER_AREA).astype(float)
            r = cv2.resize(r, (32, 32), interpolation=cv2.INTER_AREA).astype(float)
            k = cv2.resize(m, (32, 32), interpolation=cv2.INTER_AREA) > 128
            if k.sum() < 20: continue
            if np.abs(t - r)[k].mean() > max_diff:
                alpha[cy:cy + cell, cx:cx + cell] = 0; dropped += 1
    print(f"  overlay: {dropped} cells unlike the reference left to the fill", flush=True)
    return cv2.GaussianBlur(alpha, (5, 5), 0)


def main():
    for st in (sys.stdout, sys.stderr):  # Windows consoles/pipes default to cp1252
        try: st.reconfigure(encoding="utf-8", errors="replace")
        except Exception: pass
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--src", default=os.path.join(ASSETS, "mapsrc"))
    ap.add_argument("--ref", default=os.path.join(ASSETS, "icons", "map"))
    ap.add_argument("--out", default=os.path.join(ASSETS, "icons", "map", "tiles"))
    ap.add_argument("--layers", default="tlb,gugr,sote")
    ap.add_argument("--min-zoom", type=int, default=-3)
    ap.add_argument("--max-zoom", type=int, default=None, help="default: from the game image's resolution")
    ap.add_argument("--quality", type=int, default=82)
    ap.add_argument("--rev", default=time.strftime("%Y%m%d"))
    ap.add_argument("--check", action="store_true", help="registration report + preview only")
    a = ap.parse_args()
    import cv2, numpy as np

    imgs, fits = {}, {}
    def game(k):
        if k not in imgs:
            p = os.path.join(a.src, k + ".webp")
            if not os.path.exists(p): sys.exit(f"missing {p} (run stitch_maptiles.py on the PC with the game)")
            imgs[k] = load(p, cv2, np)
        return imgs[k]
    def fit(k, refname):
        if k not in fits:
            M, info = register(game(k), load(os.path.join(a.ref, refname + ".webp"), cv2, np), cv2, np)
            print(f"{k} -> frame: {info}", flush=True)
            if info["inliers"] < 40 or info["err_units"] > 25: print(f"  WARNING: weak fit for {k}; check the preview")
            fits[k] = (M, info)
        return fits[k]

    manifest = {"rev": a.rev, "tile": TS, "frame": [W, H], "layers": {}}
    old = os.path.join(a.out, "manifest.json")
    if os.path.exists(old):
        try: manifest["layers"] = json.load(open(old)).get("layers", {}) if json.load(open(old)).get("rev") == a.rev else {}
        except Exception: pass
    for layer in [l.strip() for l in a.layers.split(",") if l.strip()]:
        gk, refname, fillk = LAYERS[layer]
        M, info = fit(gk, refname)
        Minv = np.linalg.inv(M)
        fill = alpha = None
        if fillk:
            Mf, _ = fit(fillk, "tlb"); fill = (game(fillk), np.linalg.inv(Mf))
            if layer == "gugr": alpha = overlay_alpha(game(gk), load(os.path.join(a.ref, refname + ".webp"), cv2, np), M, cv2, np)
        zmax = a.max_zoom if a.max_zoom is not None else max(0, math.floor(math.log2(1.4 / info["units_per_px"])) if info["units_per_px"] < 1 else 0)
        zmax = max(zmax, 0) if a.max_zoom is None else zmax
        if a.check:
            pv = 2400 / W; zz = math.log2(pv)
            canvas = np.zeros((int(H * pv), int(W * pv), 3), np.uint8)
            Tm = np.array([[1 / pv, 0, 0], [0, 1 / pv, 0], [0, 0, 1]], float)
            img = cv2.warpAffine(game(gk), (Minv @ Tm)[:2], canvas.shape[1::-1], flags=cv2.INTER_AREA | cv2.WARP_INVERSE_MAP)
            ref = cv2.resize(load(os.path.join(a.ref, refname + ".webp"), cv2, np), canvas.shape[1::-1])
            dst = os.path.join(a.src, f"check_{layer}.jpg")
            cv2.imwrite(dst, cv2.addWeighted(img, 0.5, ref, 0.5, 0)); print(f"  preview (50/50 blend with the reference): {dst}")
            continue
        base = os.path.join(a.out, a.rev, layer)
        if os.path.isdir(base): shutil.rmtree(base)
        t0 = time.time(); count = 0
        # top zoom: warped straight from the game image
        s = 2.0 ** zmax
        nx, ty0 = math.ceil(W * s / TS), math.floor(-H * s / TS)
        tiles = {}
        for ty in range(ty0, 0):
            for tx in range(nx):
                img, mask = warp_tile(game(gk), Minv, zmax, tx, ty, cv2, np)
                if alpha is not None:
                    am, _ = warp_tile(alpha, Minv, zmax, tx, ty, cv2, np)
                    mask = (mask.astype(np.uint16) * am // 255).astype(np.uint8)
                if fill is not None and mask.min() < 255:
                    fimg, fmask = warp_tile(fill[0], fill[1], zmax, tx, ty, cv2, np)
                    fimg = (fimg * DARK).astype(np.uint8)
                    w = (mask.astype(np.float32) / 255)[..., None]
                    img = (img * w + fimg * (1 - w)).astype(np.uint8); mask = np.maximum(mask, fmask)
                # outside the frame: transparent, so the edge tiles do not paint a black band past the map
                xs = (tx * TS + np.arange(TS)) / s; rows = (ty * TS + np.arange(TS)) / s + H
                inside = ((rows >= 0) & (rows < H))[:, None] & ((xs >= 0) & (xs < W))[None, :]
                tiles[(tx, ty)] = np.dstack([img, np.where(inside, 255, 0).astype(np.uint8)])
        for z in range(zmax, a.min_zoom - 1, -1):
            d = os.path.join(base, str(z))
            for (tx, ty), img in tiles.items():
                os.makedirs(os.path.join(d, str(tx)), exist_ok=True)
                out = img if img[..., 3].min() < 255 else img[..., :3]  # alpha only where the tile has some
                cv2.imwrite(os.path.join(d, str(tx), f"{ty}.webp"), out, [cv2.IMWRITE_WEBP_QUALITY, a.quality]); count += 1
            if z == a.min_zoom: break
            parent = {}
            for (tx, ty) in {(tx // 2, ty // 2) for (tx, ty) in tiles}:
                q = np.zeros((TS * 2, TS * 2, 4), np.uint8)
                for dx in (0, 1):
                    for dy in (0, 1):
                        t = tiles.get((tx * 2 + dx, ty * 2 + dy))
                        if t is not None: q[dy * TS:(dy + 1) * TS, dx * TS:(dx + 1) * TS] = t
                parent[(tx, ty)] = cv2.resize(q, (TS, TS), interpolation=cv2.INTER_AREA)
            tiles = parent
        manifest["layers"][layer] = {"minZoom": a.min_zoom, "maxZoom": zmax, "fit": info}
        print(f"{layer}: zoom {a.min_zoom}..{zmax}, {count} tiles in {time.time() - t0:.0f}s -> {base}", flush=True)
    if not a.check:
        os.makedirs(a.out, exist_ok=True)
        json.dump(manifest, open(os.path.join(a.out, "manifest.json"), "w"), indent=1)
        print("manifest:", os.path.join(a.out, "manifest.json"))


if __name__ == "__main__":
    main()

"""
Character surface textures for the Rompi shark (embedded into character.glb
by scripts/build_character.py).

Output: scripts/src_textures/
  shark_blue_*      blue-grey shark skin (albedo / normal / rough)
  shark_white_*     pale underside / muzzle (albedo / normal / rough)
  hoodie_*          black cotton fleece (albedo / normal / rough)
  denim_*           washed black cargo denim (albedo / normal / rough)
  shoeleather_*     off-white sneaker leather (albedo / normal / rough)
  emblem_print.png  white crown-R print, RGBA (alpha drives the print mask)

Usage: python scripts/gen_char_textures.py
"""
import os
import sys
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_textures
from gen_textures import tile_fbm, tile_blur, height_to_normal  # noqa

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "scripts", "src_textures")
os.makedirs(OUT, exist_ok=True)
# save_rgb / save_gray write into gen_textures.OUT — point it at the character texture dir
gen_textures.OUT = OUT
save_rgb = gen_textures.save_rgb
save_gray = gen_textures.save_gray


# ----------------------------------------------------------------------------
# generic helpers
# ----------------------------------------------------------------------------
def _save(arr, name):
    save_rgb(np.clip(arr, 0, 1), name)


def _save_gray(arr, name):
    save_gray(np.clip(arr, 0, 1), name)


def _norm(h):
    lo, hi = np.percentile(h, 1), np.percentile(h, 99)
    return np.clip((h - lo) / (hi - lo + 1e-9), 0, 1)


# ----------------------------------------------------------------------------
# shark skin
# ----------------------------------------------------------------------------
def shark_skin():
    W = H = 512
    # soft mottled patches + fine dermal-denticle grain
    mott = _norm(tile_fbm(H, W, 3101, octaves=4, base_freq=3, gain=0.55))
    mott2 = _norm(tile_fbm(H, W, 3102, octaves=3, base_freq=10, gain=0.6))
    grain = _norm(tile_fbm(H, W, 3103, octaves=2, base_freq=80, gain=0.7))
    streak = _norm(tile_fbm(H, W, 3104, octaves=3, base_freq=14, gain=0.5, aniso=(0.35, 1.6)))

    # ---- blue-grey top (mid slate blue, low contrast mottling)
    ca = np.array([0.140, 0.168, 0.238])
    cb = np.array([0.228, 0.262, 0.352])
    t = (mott * 0.30 + mott2 * 0.30 + streak * 0.20 + 0.20)[..., None]
    col = ca[None, None, :] * (1 - t) + cb[None, None, :] * t
    col *= (0.95 + 0.08 * grain[..., None])
    print("  shark_blue")
    _save(col, "shark_blue_albedo.png")
    hgt = 0.5 + 0.10 * (grain - 0.5) + 0.10 * (mott2 - 0.5)
    _save(height_to_normal(tile_blur(hgt, 0.5), strength=1.3), "shark_blue_normal.png")
    _save_gray(0.62 + 0.16 * (mott - 0.5) + 0.10 * (grain - 0.5), "shark_blue_rough.png")

    # ---- pale underside (warm bone grey)
    ca2 = np.array([0.630, 0.595, 0.560])
    cb2 = np.array([0.790, 0.760, 0.725])
    t2 = (mott * 0.30 + mott2 * 0.25 + streak * 0.25 + 0.20)[..., None]
    col2 = ca2[None, None, :] * (1 - t2) + cb2[None, None, :] * t2
    col2 *= (0.96 + 0.07 * grain[..., None])
    col2[..., 0] += 0.012 * (mott - 0.5)
    print("  shark_white")
    _save(col2, "shark_white_albedo.png")
    hgt2 = 0.5 + 0.10 * (grain - 0.5) + 0.10 * (mott2 - 0.5)
    _save(height_to_normal(tile_blur(hgt2, 0.5), strength=1.2), "shark_white_normal.png")
    _save_gray(0.66 + 0.12 * (mott - 0.5) + 0.08 * (grain - 0.5), "shark_white_rough.png")


# ----------------------------------------------------------------------------
# black cotton fleece hoodie
# ----------------------------------------------------------------------------
def hoodie():
    W = H = 512
    yy, xx = np.mgrid[0:H, 0:W] / np.array([H, W])[:, None, None]
    f1 = _norm(tile_fbm(H, W, 3201, octaves=4, base_freq=3, gain=0.55))
    f2 = _norm(tile_fbm(H, W, 3202, octaves=3, base_freq=12, gain=0.6))
    f3 = _norm(tile_fbm(H, W, 3203, octaves=2, base_freq=90, gain=0.7))
    # washed fleece: soft cloudy variation, faint horizontal nap
    nap = 0.5 + 0.5 * np.sin(yy * 190 * math.tau + f2 * 5.0)

    base = np.array([0.026, 0.027, 0.031])
    hi = np.array([0.056, 0.058, 0.066])
    t = np.clip(0.22 + 0.42 * f1 + 0.24 * f2 + 0.07 * (nap - 0.5), 0, 1)[..., None]
    col = base[None, None, :] * (1 - t) + hi[None, None, :] * t
    col *= (0.94 + 0.10 * f3[..., None])
    print("  hoodie")
    _save(col, "hoodie_albedo.png")
    hgt = 0.5 + 0.22 * (f1 - 0.5) + 0.26 * (f2 - 0.5) + 0.08 * (f3 - 0.5) + 0.03 * (nap - 0.5)
    _save(height_to_normal(tile_blur(hgt, 0.6), strength=1.5), "hoodie_normal.png")
    _save_gray(0.92 + 0.07 * (f1 - 0.5) + 0.04 * (f2 - 0.5), "hoodie_rough.png")


# ----------------------------------------------------------------------------
# washed black cargo denim
# ----------------------------------------------------------------------------
def denim():
    W = H = 512
    yy, xx = np.mgrid[0:H, 0:W] / np.array([H, W])[:, None, None]
    f1 = _norm(tile_fbm(H, W, 3301, octaves=4, base_freq=3, gain=0.58))
    f2 = _norm(tile_fbm(H, W, 3302, octaves=3, base_freq=9, gain=0.6))
    f3 = _norm(tile_fbm(H, W, 3303, octaves=2, base_freq=80, gain=0.7))
    # 3/1 twill: diagonal ribs
    twill = 0.5 + 0.5 * np.sin((xx * 2.0 + yy) * 128 * math.tau + f2 * 2.0)
    # soft acid-wash clouds
    wash = _norm(tile_fbm(H, W, 3304, octaves=3, base_freq=4, gain=0.6, aniso=(0.7, 1.8)))
    crease = _norm(tile_fbm(H, W, 3305, octaves=3, base_freq=7, gain=0.55, aniso=(0.5, 1.0)))

    base = np.array([0.030, 0.030, 0.034])
    mid = np.array([0.058, 0.059, 0.066])
    hi = np.array([0.115, 0.116, 0.126])
    mixv = np.clip(0.20 + 0.40 * wash + 0.25 * (f1 - 0.5) + 0.10 * (f2 - 0.5), 0, 1)[..., None]
    col = base[None, None, :] * (1 - mixv) + mid[None, None, :] * mixv
    hiv = (np.clip((wash - 0.62) * 2.4, 0, 1) * 0.35 * f2)[..., None]
    col = col * (1 - hiv) + hi[None, None, :] * hiv
    col *= (0.90 + 0.16 * twill[..., None]) * (0.94 + 0.12 * f3[..., None])
    print("  denim")
    _save(col, "denim_albedo.png")
    hgt = 0.5 + 0.20 * (twill - 0.5) + 0.28 * (crease - 0.5) + 0.14 * (f2 - 0.5)
    _save(height_to_normal(tile_blur(hgt, 0.5), strength=1.8), "denim_normal.png")
    _save_gray(0.93 + 0.05 * (f2 - 0.5), "denim_rough.png")


# ----------------------------------------------------------------------------
# sneaker leather (off-white)
# ----------------------------------------------------------------------------
def shoeleather():
    W = H = 256
    f1 = _norm(tile_fbm(H, W, 3401, octaves=4, base_freq=5, gain=0.5))
    f2 = _norm(tile_fbm(H, W, 3402, octaves=3, base_freq=30, gain=0.62))
    ca = np.array([0.640, 0.632, 0.610])
    cb = np.array([0.780, 0.770, 0.745])
    t = np.clip(0.5 + 0.28 * (f1 - 0.5) + 0.14 * (f2 - 0.5), 0, 1)[..., None]
    col = ca[None, None, :] * (1 - t) + cb[None, None, :] * t
    col *= (0.965 + 0.055 * f2[..., None])
    print("  shoeleather")
    _save(col, "shoeleather_albedo.png")
    hgt = 0.5 + 0.18 * (f2 - 0.5) + 0.08 * (f1 - 0.5)
    _save(height_to_normal(tile_blur(hgt, 0.5), strength=2.0), "shoeleather_normal.png")
    _save_gray(0.52 + 0.14 * (f1 - 0.5), "shoeleather_rough.png")


# ----------------------------------------------------------------------------
# crown-R print (RGBA)
# ----------------------------------------------------------------------------
def _brush_mask(size, strokes):
    """Rasterise round-brush strokes: list of ((x,y,r), ...) control points."""
    img = Image.new("L", (size, size), 0)
    d = ImageDraw.Draw(img)
    for pts in strokes:
        # resample with a Catmull-Rom spline for smooth brushy curves
        P = [np.array(p, dtype=np.float64) for p in pts]
        ext = [P[0] + (P[0] - P[1])] + P + [P[-1] + (P[-1] - P[-2])]
        samp = []
        for i in range(1, len(ext) - 2):
            p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
            n = 14
            for k in range(n):
                t = k / n
                t2, t3 = t * t, t * t * t
                q = 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
                           + (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
                samp.append(q)
        samp.append(P[-1])
        for (x, y, r) in samp:
            d.ellipse([x - r, y - r, x + r, y + r], fill=255)
    return np.asarray(img, dtype=np.float32) / 255.0


def emblem_print():
    S = 1024
    # --- crown (tilted slightly counter-clockwise, sits above the R) ---
    crown_pts = [(170, 300), (215, 190), (262, 262), (318, 150), (368, 252), (448, 168), (480, 292)]
    crown_band = [(165, 292), (485, 282), (488, 336), (168, 350)]

    strokes = [
        # R stem: heavy brush from top-left down, tapering
        [(300, 392, 56), (292, 470, 54), (284, 560, 46), (276, 650, 38), (262, 742, 26)],
        # bowl: sweeps right, round, comes back to the stem
        [(310, 396, 54), (420, 372, 60), (520, 392, 60), (572, 462, 56), (552, 548, 46),
         (478, 596, 34), (392, 600, 26)],
        # leg: kicks down-right, long flick
        [(430, 590, 44), (478, 650, 42), (536, 716, 36), (604, 782, 26), (668, 836, 12)],
    ]
    R = _brush_mask(S, strokes)

    al = Image.new("L", (S, S), 0)
    d = ImageDraw.Draw(al)
    d.polygon(crown_pts, fill=255)
    d.polygon(crown_band, fill=255)
    # crown tip + base balls
    for (x, y, r) in [(215, 190, 17), (318, 150, 17), (448, 168, 17), (170, 300, 15), (480, 296, 15),
                      (178, 356, 13), (486, 340, 13)]:
        d.ellipse([x - r, y - r, x + r, y + r], fill=255)
    C = np.asarray(al, dtype=np.float32) / 255.0

    mask = np.clip(R + C, 0, 1)
    # dry-brush erosion + streaks
    n1 = _norm(tile_fbm(S, S, 3501, octaves=4, base_freq=26, gain=0.6))
    n2 = _norm(tile_fbm(S, S, 3502, octaves=3, base_freq=70, gain=0.65, aniso=(0.18, 1.0)))
    n3 = _norm(tile_fbm(S, S, 3503, octaves=2, base_freq=6, gain=0.5))
    erode = np.clip((n1 * 0.55 + n2 * 0.45 - 0.22) * 3.4, 0, 1)
    mask = mask * (0.66 + 0.34 * erode)
    # soft outer wear
    blur = np.asarray(Image.fromarray((mask * 255).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(1.6)),
                      dtype=np.float32) / 255.0
    mask = np.clip(blur * 1.12, 0, 1)
    # tone: off-white with darker ink pooling
    tone = 0.80 + 0.17 * n3
    rgb = np.stack([tone * 1.00, tone * 0.985, tone * 0.955], axis=-1)
    rgba = np.zeros((S, S, 4), dtype=np.float32)
    rgba[..., :3] = rgb
    rgba[..., 3] = mask * 0.97
    out = Image.fromarray(np.clip(rgba * 255, 0, 255).astype(np.uint8), "RGBA").resize((512, 512), Image.LANCZOS)
    out.save(os.path.join(OUT, "emblem_print.png"), optimize=True)
    print("  emblem_print.png")


if __name__ == "__main__":
    shark_skin()
    hoodie()
    denim()
    shoeleather()
    emblem_print()
    print("character textures done")

"""
ROMPILIPOMPOM — procedural PBR texture generator.

Generates every surface texture used by the game into public/assets/textures.
Pure numpy + Pillow; no external downloads. All noise is FFT-based so every
texture tiles seamlessly in both axes.

Usage: python scripts/gen_textures.py
"""
import os
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public", "assets", "textures")
os.makedirs(OUT, exist_ok=True)

rng_global = np.random.default_rng(1337)


# ----------------------------------------------------------------------------
# helpers
# ----------------------------------------------------------------------------
def rgb_to_img(arr):
    """arr float [0..1] HxWx3 -> PIL RGB"""
    return Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8), "RGB")


def gray_to_img(arr):
    return Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8), "L")


def save_rgb(arr, name):
    rgb_to_img(arr).save(os.path.join(OUT, name), optimize=True)
    print("  wrote", name)


def save_gray(arr, name):
    gray_to_img(arr).save(os.path.join(OUT, name), optimize=True)
    print("  wrote", name)


def tile_fbm(h, w, seed, octaves=5, base_freq=2, gain=0.5, lacunarity=2.0, aniso=(1.0, 1.0)):
    """Seamless fbm built from FFT-filtered white noise."""
    rng = np.random.default_rng(seed)
    out = np.zeros((h, w), dtype=np.float64)
    amp_total = 0.0
    fy = np.fft.fftfreq(h)[:, None] * h
    fx = np.fft.fftfreq(w)[None, :] * w
    for o in range(octaves):
        freq = base_freq * (lacunarity ** o)
        amp = gain ** o
        noise = rng.standard_normal((h, w))
        F = np.fft.fft2(noise)
        sy = freq * aniso[0]
        sx = freq * aniso[1]
        gauss = np.exp(-2.0 * (math.pi ** 2) * ((fx * sx / w) ** 2 + (fy * sy / h) ** 2))
        filt = np.fft.ifft2(F * gauss).real
        filt -= filt.mean()
        std = filt.std() + 1e-9
        out += (filt / std) * amp
        amp_total += amp
    out /= amp_total
    # normalise to 0..1 robustly
    lo, hi = np.percentile(out, 1), np.percentile(out, 99)
    return np.clip((out - lo) / (hi - lo + 1e-9), 0, 1)


def tile_blur(arr, sigma):
    """Periodic gaussian blur using FFT."""
    h, w = arr.shape
    fy = np.fft.fftfreq(h)[:, None]
    fx = np.fft.fftfreq(w)[None, :]
    g = np.exp(-2.0 * (math.pi ** 2) * (sigma ** 2) * (fx ** 2 + fy ** 2))
    return np.fft.ifft2(np.fft.fft2(arr) * g).real


def blur_wrap(img, sigma):
    """Periodic blur for PIL 'L' images."""
    a = np.asarray(img, dtype=np.float64) / 255.0
    return gray_to_img(tile_blur(a, sigma))


def height_to_normal(height, strength=2.0, wrap=True):
    if wrap:
        dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5
        dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5
    else:
        dx = np.gradient(height, axis=1)
        dy = np.gradient(height, axis=0)
    nx = -dx * strength
    ny = dy * strength
    nz = np.ones_like(height)
    l = np.sqrt(nx * nx + ny * ny + nz * nz)
    n = np.stack([nx / l, ny / l, nz / l], axis=-1)
    return n * 0.5 + 0.5


def lerp(a, b, t):
    return a + (b - a) * t


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0 + 1e-9), 0, 1)
    return t * t * (3 - 2 * t)


def hex_rgb(h):
    h = h.lstrip("#")
    return np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)])


def periodic_grid_mask(h, w, coords, softness=2.0):
    """soft mask for a polyline/polygon drawn on wrapped coords"""
    img = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(img)
    for pt in coords:
        shifted = []
        for dx in (-w, 0, w):
            for dy in (-h, 0, h):
                shifted.append((pt[0] + dx, pt[1] + dy))
        d.line(shifted, fill=255, width=max(1, int(softness)))
    img = img.filter(ImageFilter.GaussianBlur(softness * 0.45))
    return np.asarray(img, dtype=np.float64) / 255.0


def load_font(names, size):
    font_dir = os.path.join(os.environ.get("WINDIR", "C:/Windows"), "Fonts")
    for n in names:
        p = os.path.join(font_dir, n)
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()


# ----------------------------------------------------------------------------
# ROAD
# ----------------------------------------------------------------------------
def make_road():
    W, H = 1024, 1024
    print("road...")
    rng = np.random.default_rng(11)
    # asphalt aggregate
    grain = tile_fbm(H, W, 101, octaves=3, base_freq=64, gain=0.6)
    mid = tile_fbm(H, W, 102, octaves=4, base_freq=10, gain=0.55)
    macro = tile_fbm(H, W, 103, octaves=3, base_freq=2, gain=0.5)
    # u/x coordinate grids (0..1)
    yy, xx = np.mgrid[0:H, 0:W] / np.array([H, W])[:, None, None]

    base = np.zeros((H, W, 3))
    dark = hex_rgb("#232529")
    light = hex_rgb("#3a3c40")
    t = np.clip(grain * 0.55 + mid * 0.45, 0, 1)
    for c in range(3):
        base[..., c] = lerp(dark[c], light[c], t)
    # subtle warm/cool patching
    base *= (0.92 + 0.16 * macro[..., None])
    # aggregate sparkle (tiny bright stones)
    stones = (rng.random((H, W)) > 0.986).astype(np.float64)
    stones = tile_blur(stones, 0.7) * 6.0
    stones = np.clip(stones, 0, 1)
    base += stones[..., None] * np.array([0.11, 0.11, 0.10])

    # lane geometry
    lane_edges = [0.226, 0.774]
    edge_lines = [0.060, 0.940]
    paint = np.zeros((H, W))
    wear_field = tile_fbm(H, W, 111, octaves=4, base_freq=16, gain=0.6)
    mid_wear = smoothstep(0.25, 0.7, wear_field)
    line_px = 11

    def vline(u, alpha=1.0):
        x = u * W
        x0, x1 = int(x - line_px / 2), int(x + line_px / 2)
        paint[:, x0:x1] = np.maximum(paint[:, x0:x1], alpha)

    for u in edge_lines:
        vline(u, 0.92)
    # dashed lane separators: 3 dashes, 2.5 m painted + 2.5 m gap over 15 m
    for u in lane_edges:
        for d in range(3):
            y0 = int((d * (H / 3.0)) + H * 0.03)
            y1 = y0 + int(H * (2.5 / 15.0))
            x = u * W
            x0, x1 = int(x - line_px / 2), int(x + line_px / 2)
            paint[y0:y1, x0:x1] = 0.95
    # worn paint
    paint_visible = paint * (0.35 + 0.65 * mid_wear)
    paint_col = np.array([0.80, 0.79, 0.74])
    base = base * (1 - paint_visible[..., None] * 0.85) + paint_col[None, None, :] * (paint_visible[..., None] * 0.85)

    # wheel tracks: darker / oilier in each lane at two offsets
    track = np.zeros((H, W))
    lane_centers = [0.5 - 0.2742, 0.5, 0.5 + 0.2742]
    for c in lane_centers:
        for off in (-0.075, 0.075):
            u = c + off
            dx = ((xx - u) * 12.4)  # meters
            track += np.exp(-(dx / 0.38) ** 2)
    track = np.clip(track, 0, 1.2)
    track_mod = track * (0.7 + 0.6 * macro)
    base *= (1.0 - 0.20 * np.clip(track_mod, 0, 1)[..., None])

    # cracks — generated as wrapped polylines
    crack_img = Image.new("L", (W, H), 0)
    cd = ImageDraw.Draw(crack_img)
    for k in range(26):
        x = rng.uniform(0, W)
        y = rng.uniform(0, H)
        ang = rng.uniform(0, math.tau)
        pts = [(x, y)]
        for s in range(rng.integers(14, 42)):
            ang += rng.normal(0, 0.35)
            step = rng.uniform(5, 16)
            x += math.cos(ang) * step
            y += math.sin(ang) * step
            pts.append((x, y))
        for ox in (-W, 0, W):
            for oy in (-H, 0, H):
                cd.line([(p[0] + ox, p[1] + oy) for p in pts], fill=int(rng.integers(140, 255)), width=int(rng.integers(1, 3)))
    crack = np.asarray(crack_img, dtype=np.float64) / 255.0
    crack = np.clip(crack * 1.2, 0, 1)
    crack_soft = tile_blur(crack, 1.5)
    base *= (1.0 - 0.55 * crack[..., None])

    # tar patch rectangles
    patch_mask = np.zeros((H, W))
    for k in range(4):
        px, py = rng.integers(60, W - 60), rng.integers(60, H - 60)
        pw, ph = rng.integers(90, 220), rng.integers(60, 160)
        patch_mask[py:py + ph, px:px + pw] = 1.0
    patch_mask = tile_blur(patch_mask, 2.0)
    patch_mask = smoothstep(0.45, 0.6, patch_mask)
    base = base * (1 - 0.25 * patch_mask[..., None]) + np.array([0.10, 0.105, 0.115]) * 0.25 * patch_mask[..., None]

    # puddles: low-frequency sheets, elongated along the road (vertical).
    # Kept sparse and clean-edged: standing water reads best as a few broad
    # mirror patches, not as scattered speckle.
    pud = tile_fbm(H, W, 121, octaves=3, base_freq=2, gain=0.55, aniso=(0.48, 1.45))
    puddle = smoothstep(0.605, 0.675, pud)
    # puddles prefer road edges & tracks
    puddle = np.clip(puddle * (0.8 + 0.4 * np.clip(track, 0, 1)), 0, 1)

    # albedo: puddles slightly darker and more mirror-like
    base = base * (1 - 0.18 * puddle[..., None])

    # gutter strips at the very edges
    gutter = np.clip(1.0 - np.minimum(xx, 1 - xx) / 0.035, 0, 1)
    base = base * (1 - 0.3 * gutter[..., None]) + np.array([0.12, 0.12, 0.125]) * 0.3 * gutter[..., None]

    save_rgb(np.clip(base, 0, 1), "road_albedo.png")

    # roughness
    # roughness: asphalt is matte; wheel tracks are polished; puddles are glass
    rough = 0.82 + (mid - 0.5) * 0.07 + (grain - 0.5) * 0.03
    rough -= 0.24 * np.clip(track_mod, 0, 1)
    rough -= 0.10 * paint_visible
    rough = lerp(rough, 0.055, puddle)
    rough = np.clip(rough, 0.04, 0.96)
    # wet edges near gutter
    rough = lerp(rough, 0.32, gutter * 0.45)
    save_gray(rough, "road_rough.png")

    # height -> normal (gentle: fine aggregate plus raised crack lips only;
    # puddles are flat, so they stay out of the height field)
    hgt = (
        grain * 0.22
        + mid * 0.14
        + crack_soft * -0.9
        + crack * -0.55
        + patch_mask * 0.04
        + paint_visible * 0.03
    )
    hgt = hgt * 0.5 + 0.5
    nrm = height_to_normal(hgt, strength=2.2)
    save_rgb(nrm, "road_normal.png")


# ----------------------------------------------------------------------------
# SIDEWALK / PAVING
# ----------------------------------------------------------------------------
def make_sidewalk():
    W = H = 512
    print("sidewalk...")
    yy, xx = np.mgrid[0:H, 0:W] / np.array([H, W])[:, None, None]
    f1 = tile_fbm(H, W, 201, octaves=4, base_freq=6, gain=0.55)
    f2 = tile_fbm(H, W, 202, octaves=3, base_freq=24, gain=0.6)
    # 4x4 slabs with running bond offset
    slabs = 4
    su = xx * slabs
    sv = yy * slabs
    row = np.floor(sv)
    su_off = su + 0.5 * (row % 2)
    ci = np.floor(su_off)
    fu = su_off - ci
    fv = sv - row
    # per-slab tint
    rng = np.random.default_rng(203)
    tint = rng.uniform(-0.08, 0.08, (slabs, slabs + 1))
    tint_map = tint[row.astype(int) % slabs, ci.astype(int) % (slabs + 1)]
    grout = np.minimum(np.minimum(fu, 1 - fu), np.minimum(fv, 1 - fv))
    grout_mask = smoothstep(0.055, 0.02, grout)
    basev = 0.42 + 0.10 * f1 + 0.06 * f2 + tint_map
    grime = smoothstep(0.5, 0.9, tile_fbm(H, W, 204, octaves=4, base_freq=5))
    basev = basev * (1 - 0.25 * grime) - 0.18 * grout_mask
    col = np.stack([basev * 1.0, basev * 0.985, basev * 0.95], axis=-1)
    col += np.array([0.02, 0.015, 0.01]) * (f2[..., None] - 0.5) * 2
    # wet puddles
    pud = smoothstep(0.58, 0.72, tile_fbm(H, W, 205, octaves=3, base_freq=3))
    col *= (1 - 0.16 * pud[..., None])
    save_rgb(np.clip(col, 0, 1), "sidewalk_albedo.png")
    rough = 0.72 + 0.15 * (f2 - 0.5) - 0.22 * grout_mask
    rough = lerp(rough, 0.08, pud)
    save_gray(np.clip(rough, 0.04, 0.95), "sidewalk_rough.png")
    hgt = 0.5 + 0.18 * f2 + 0.08 * f1 - 0.5 * grout_mask - 0.25 * pud
    save_rgb(height_to_normal(hgt, strength=5.0), "sidewalk_normal.png")


# ----------------------------------------------------------------------------
# BRICK
# ----------------------------------------------------------------------------
def make_brick():
    W = H = 1024
    print("brick...")
    rng = np.random.default_rng(301)
    yy, xx = np.mgrid[0:H, 0:W] / np.array([H, W])[:, None, None]
    rows = 24
    cols = 8
    v = yy * rows
    row = np.floor(v)
    u = xx * cols + 0.5 * (row % 2)
    ci = np.floor(u)
    fu = u - ci
    fv = v - row
    # brick ids periodic
    bidx = (row.astype(int) % rows) * cols + (ci.astype(int) % cols)
    pal = np.zeros((rows * cols, 3))
    for i in range(rows * cols):
        r = rng.uniform(0, 1)
        # varied clay tones: deep red-brown to orange to dark soot
        c1 = np.array([0.43, 0.17, 0.11])
        c2 = np.array([0.55, 0.26, 0.15])
        c3 = np.array([0.25, 0.13, 0.11])
        base = lerp(c1, c2, r) if r > 0.35 else lerp(c3, c1, r / 0.35)
        base *= rng.uniform(0.82, 1.12)
        pal[i] = base
    brick_col = pal[bidx]
    # mortar
    mortar_w = 0.055
    mx = np.minimum(fu, 1 - fu)
    my = np.minimum(fv, 1 - fv)
    mortar = np.clip(1.0 - np.minimum(mx, my) / mortar_w, 0, 1)
    mortar = smoothstep(0.15, 0.75, mortar)
    # brick face texture
    n1 = tile_fbm(H, W, 302, octaves=5, base_freq=8, gain=0.6)
    n2 = tile_fbm(H, W, 303, octaves=3, base_freq=40, gain=0.6)
    soot = smoothstep(0.45, 0.85, tile_fbm(H, W, 304, octaves=4, base_freq=3, gain=0.55, aniso=(2.4, 0.5)))
    streaks = smoothstep(0.55, 0.85, tile_fbm(H, W, 305, octaves=4, base_freq=(4, 15) if False else 4, gain=0.55, aniso=(0.4, 2.2)))
    col = brick_col * (0.80 + 0.35 * n1[..., None]) * (0.9 + 0.2 * n2[..., None])
    # chipped edges brighten
    edge_dark = smoothstep(0.10, 0.0, np.minimum(mx * 1.0, my * (W / H) * 3.0))
    col *= (1.0 - 0.28 * edge_dark[..., None])
    mortar_col = np.array([0.47, 0.44, 0.40]) * (0.8 + 0.3 * n2[..., None])
    col = col * (1 - mortar[..., None]) + mortar_col * mortar[..., None]
    # grime
    col *= (1.0 - 0.35 * soot[..., None]) * (1.0 - 0.25 * streaks[..., None])
    save_rgb(np.clip(col, 0, 1), "brick_albedo.png")

    hgt = 0.55 + 0.35 * (1 - mortar) + 0.14 * (n1 - 0.5) + 0.08 * (n2 - 0.5) - 0.12 * edge_dark
    save_rgb(height_to_normal(tile_blur(hgt, 0.6), strength=4.0), "brick_normal.png")
    rough = 0.86 + 0.10 * (n1 - 0.5) + 0.08 * mortar
    save_gray(np.clip(rough, 0, 1), "brick_rough.png")


# ----------------------------------------------------------------------------
# CONCRETE PANEL
# ----------------------------------------------------------------------------
def make_concrete():
    W = H = 512
    print("concrete...")
    yy, xx = np.mgrid[0:H, 0:W] / np.array([H, W])[:, None, None]
    f1 = tile_fbm(H, W, 401, octaves=5, base_freq=4, gain=0.55)
    f2 = tile_fbm(H, W, 402, octaves=4, base_freq=28, gain=0.6)
    streak = smoothstep(0.5, 0.9, tile_fbm(H, W, 403, octaves=4, base_freq=4, gain=0.55, aniso=(0.35, 2.0)))
    stain = smoothstep(0.55, 0.85, tile_fbm(H, W, 404, octaves=3, base_freq=3))
    # seams: 2 columns x 2 rows of formwork panels
    seam_u = np.minimum(np.abs(xx - 0.5), np.abs(xx - 0.0) + 9999)
    seam_x = np.minimum(xx % 0.5, 0.5 - (xx % 0.5))
    seam_y = np.minimum(yy % 0.5, 0.5 - (yy % 0.5))
    seam = smoothstep(0.012, 0.0, np.minimum(seam_x, seam_y))
    # tie holes
    holes = np.zeros((H, W))
    for cx in (0.25, 0.75):
        for cy in (0.25, 0.75):
            d = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)
            holes = np.maximum(holes, smoothstep(0.012, 0.006, d))
    val = 0.44 + 0.14 * (f1 - 0.5) * 2 + 0.07 * (f2 - 0.5) * 2
    val = val * (1 - 0.35 * streak) * (1 - 0.18 * stain) - 0.20 * seam - 0.3 * holes
    col = np.stack([val * 1.0, val * 0.985, val * 0.955], axis=-1)
    # rusty water streak tint
    col[..., 0] += streak * 0.05
    save_rgb(np.clip(col, 0, 1), "concrete_albedo.png")
    hgt = 0.5 + 0.22 * (f1 - 0.5) + 0.10 * (f2 - 0.5) - 0.3 * seam - 0.5 * holes
    save_rgb(height_to_normal(tile_blur(hgt, 0.7), strength=4.0), "concrete_normal.png")
    rough = 0.82 + 0.12 * (f2 - 0.5) + 0.05 * (f1 - 0.5)
    save_gray(np.clip(rough, 0, 1), "concrete_rough.png")


# ----------------------------------------------------------------------------
# CORRUGATED METAL
# ----------------------------------------------------------------------------
def make_corrugated():
    W = H = 512
    print("corrugated...")
    yy, xx = np.mgrid[0:H, 0:W] / np.array([H, W])[:, None, None]
    ribs = 16
    wave = 0.5 + 0.5 * np.sin(xx * ribs * math.tau)
    sharp = np.power(wave, 1.6)
    f1 = tile_fbm(H, W, 501, octaves=4, base_freq=5, gain=0.55)
    f2 = tile_fbm(H, W, 502, octaves=3, base_freq=30, gain=0.6)
    rustn = smoothstep(0.52, 0.78, tile_fbm(H, W, 503, octaves=4, base_freq=4, gain=0.6, aniso=(2.2, 0.7)))
    paint = np.array([0.40, 0.44, 0.46])
    shade = 0.72 + 0.32 * sharp + 0.10 * (f1 - 0.5)
    col = paint[None, None, :] * shade[..., None] * (0.86 + 0.22 * f2[..., None])
    rust_col = np.array([0.42, 0.21, 0.09]) * (0.7 + 0.5 * f2[..., None])
    col = col * (1 - rustn[..., None] * 0.85) + rust_col * rustn[..., None] * 0.85
    save_rgb(np.clip(col, 0, 1), "corrugated_albedo.png")
    hgt = 0.25 + 0.6 * sharp + 0.1 * f2 - 0.05 * rustn
    save_rgb(height_to_normal(tile_blur(hgt, 0.5), strength=8.0), "corrugated_normal.png")
    rough = 0.45 + 0.25 * (1 - sharp) * 0 + 0.35 * rustn + 0.12 * (f1 - 0.5)
    save_gray(np.clip(rough, 0.15, 0.98), "corrugated_rough.png")


# ----------------------------------------------------------------------------
# RUSTED PAINTED METAL
# ----------------------------------------------------------------------------
def make_rust():
    W = H = 512
    print("rusted metal...")
    f1 = tile_fbm(H, W, 601, octaves=5, base_freq=4, gain=0.58)
    f2 = tile_fbm(H, W, 602, octaves=4, base_freq=22, gain=0.62)
    f3 = tile_fbm(H, W, 603, octaves=3, base_freq=7, gain=0.55)
    paint_mask = smoothstep(0.42, 0.55, f1)
    paint = np.array([0.12, 0.26, 0.27]) * (0.75 + 0.4 * f2[..., None])
    rust = np.stack([
        0.34 + 0.28 * f3,
        0.16 + 0.16 * f3,
        0.07 + 0.07 * f3,
    ], axis=-1) * (0.7 + 0.5 * f2[..., None])
    col = rust * (1 - paint_mask[..., None]) + paint * paint_mask[..., None]
    save_rgb(np.clip(col, 0, 1), "rust_albedo.png")
    hgt = 0.5 + 0.25 * f2 * (1 - paint_mask) + 0.08 * paint_mask
    save_rgb(height_to_normal(tile_blur(hgt, 0.6), strength=4.0), "rust_normal.png")
    rough = 0.88 * (1 - paint_mask) + 0.48 * paint_mask + 0.1 * (f2 - 0.5)
    save_gray(np.clip(rough, 0, 1), "rust_rough.png")


# ----------------------------------------------------------------------------
# PAINTED METAL (tinted via vertex colors)
# ----------------------------------------------------------------------------
def make_painted():
    W = H = 512
    print("painted metal...")
    f1 = tile_fbm(H, W, 701, octaves=4, base_freq=6, gain=0.55)
    f2 = tile_fbm(H, W, 702, octaves=3, base_freq=36, gain=0.6)
    scratch = smoothstep(0.72, 0.8, tile_fbm(H, W, 703, octaves=4, base_freq=6, gain=0.6, aniso=(0.2, 3.0)))
    # panel seams horizontal every 0.25 and rivets
    yy, xx = np.mgrid[0:H, 0:W] / np.array([H, W])[:, None, None]
    seam = smoothstep(0.008, 0.0, np.minimum(yy % 0.25, 0.25 - (yy % 0.25)))
    val = 0.82 + 0.10 * (f1 - 0.5) + 0.06 * (f2 - 0.5) - 0.25 * seam - 0.22 * scratch
    col = np.stack([val, val, val], axis=-1)
    save_rgb(np.clip(col, 0, 1), "painted_albedo.png")
    hgt = 0.5 + 0.1 * (f2 - 0.5) - 0.3 * seam - 0.15 * scratch + 0.05 * f1
    save_rgb(height_to_normal(tile_blur(hgt, 0.6), strength=3.0), "painted_normal.png")
    rough = 0.5 + 0.18 * (f1 - 0.5) - 0.2 * scratch + 0.25 * seam
    save_gray(np.clip(rough, 0.15, 0.95), "painted_rough.png")


# ----------------------------------------------------------------------------
# ROOF / TARP / HAZARD
# ----------------------------------------------------------------------------
def make_misc_surfaces():
    W = H = 512
    print("roof, hazard, tarp, bark...")
    # roof: tar + gravel
    f1 = tile_fbm(H, W, 801, octaves=4, base_freq=5, gain=0.55)
    f2 = tile_fbm(H, W, 802, octaves=3, base_freq=42, gain=0.65)
    stone = (np.random.default_rng(803).random((H, W)) > 0.97).astype(float)
    stone = np.clip(tile_blur(stone, 0.8) * 5.0, 0, 1)
    val = 0.16 + 0.08 * f1 + 0.07 * f2 + 0.12 * stone
    col = np.stack([val, val * 0.98, val * 0.95], axis=-1)
    save_rgb(np.clip(col, 0, 1), "roof_albedo.png")
    hgt = 0.5 + 0.35 * stone + 0.2 * (f2 - 0.5)
    save_rgb(height_to_normal(tile_blur(hgt, 0.5), strength=6.0), "roof_normal.png")
    save_gray(np.clip(0.9 + 0.1 * (f2 - 0.5), 0, 1), "roof_rough.png")

    # hazard stripes
    W2 = H2 = 256
    yy, xx = np.mgrid[0:H2, 0:W2]
    stripe = ((xx + yy) // 32) % 2
    grime = tile_fbm(H2, W2, 811, octaves=4, base_freq=5, gain=0.6)
    scratch = smoothstep(0.7, 0.82, tile_fbm(H2, W2, 812, octaves=3, base_freq=9, gain=0.6, aniso=(0.3, 3.0)))
    yellow = np.array([0.86, 0.66, 0.06])
    black = np.array([0.055, 0.055, 0.06])
    col = np.where(stripe[..., None] == 1, yellow[None, None, :], black[None, None, :])
    col = col * (0.72 + 0.35 * grime[..., None])
    col = col * (1 - 0.35 * scratch[..., None]) + np.array([0.4, 0.14, 0.06]) * 0.35 * scratch[..., None]
    save_rgb(np.clip(col, 0, 1), "hazard_albedo.png")
    save_gray(np.clip(0.6 + 0.25 * (grime - 0.5) + 0.2 * scratch, 0, 1), "hazard_rough.png")

    # tarp / awning stripes
    yy, xx = np.mgrid[0:H2, 0:W2] / np.array([H2, W2])[:, None, None]
    bands = (np.floor(xx * 8) % 2)
    col = np.where(bands[..., None] == 1, np.array([0.62, 0.12, 0.09])[None, None, :], np.array([0.80, 0.76, 0.66])[None, None, :])
    weave = 0.88 + 0.12 * np.sin(xx * 400) * np.sin(yy * 400) + 0.12 * (grime - 0.5)
    col = col * weave[..., None]
    col *= (1 - 0.25 * smoothstep(0.5, 0.85, tile_fbm(H2, W2, 821, octaves=3, base_freq=4))[..., None])
    save_rgb(np.clip(col, 0, 1), "tarp_albedo.png")

    # bark
    W3 = H3 = 512
    f1 = tile_fbm(H3, W3, 831, octaves=5, base_freq=(2, 10)[0], gain=0.6, aniso=(0.35, 2.6))
    f2 = tile_fbm(H3, W3, 832, octaves=4, base_freq=30, gain=0.6)
    val = 0.28 + 0.30 * f1 + 0.12 * (f2 - 0.5)
    col = np.stack([val * 1.0, val * 0.84, val * 0.66], axis=-1)
    save_rgb(np.clip(col, 0, 1), "bark_albedo.png")
    hgt = f1 * 0.8 + f2 * 0.25
    save_rgb(height_to_normal(tile_blur(hgt, 0.8), strength=9.0), "bark_normal.png")
    save_gray(np.clip(0.88 + 0.1 * (f2 - 0.5), 0, 1), "bark_rough.png")

    # water normal
    W3 = H3 = 512
    f1 = tile_fbm(H3, W3, 841, octaves=5, base_freq=4, gain=0.55, aniso=(0.6, 1.8))
    f2 = tile_fbm(H3, W3, 842, octaves=4, base_freq=14, gain=0.6)
    save_rgb(height_to_normal(f1 * 0.7 + f2 * 0.3, strength=7.0), "water_normal.png")


# ----------------------------------------------------------------------------
# FOLIAGE CARDS (RGBA)
# ----------------------------------------------------------------------------
def draw_leaf(d, cx, cy, length, width, angle, color, vein_color=None):
    pts = []
    steps = 14
    for i in range(steps + 1):
        t = i / steps
        w = math.sin(t * math.pi) ** 0.8 * width * 0.5
        pts.append((t * length, w))
    for i in range(steps, -1, -1):
        t = i / steps
        w = -math.sin(t * math.pi) ** 0.8 * width * 0.5
        pts.append((t * length, w))
    ca, sa = math.cos(angle), math.sin(angle)
    poly = [(cx + p[0] * ca - p[1] * sa, cy + p[0] * sa + p[1] * ca) for p in pts]
    d.polygon(poly, fill=color)
    if vein_color:
        d.line([(cx, cy), (cx + length * ca, cy + length * sa)], fill=vein_color, width=max(1, int(width * 0.07)))


def make_foliage(name, palette, seed):
    print("foliage", name)
    S = 512
    rng = np.random.default_rng(seed)
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    # several overlapping clusters placed around branches
    clusters = [(S * 0.5, S * 0.52, S * 0.42), (S * 0.28, S * 0.36, S * 0.25), (S * 0.72, S * 0.38, S * 0.25),
                (S * 0.35, S * 0.70, S * 0.24), (S * 0.68, S * 0.68, S * 0.24), (S * 0.5, S * 0.24, S * 0.22)]
    # inner dark backing blobs to give density (so alpha cutout has weight)
    for (cx, cy, cr) in clusters:
        for _ in range(22):
            a = rng.uniform(0, math.tau)
            r = rng.uniform(0, cr * 0.8)
            x = cx + math.cos(a) * r
            y = cy + math.sin(a) * r
            col = palette[rng.integers(0, len(palette))]
            col = tuple(int(c * rng.uniform(0.35, 0.65)) for c in col[:3]) + (255,)
            draw_leaf(d, x, y, rng.uniform(22, 38), rng.uniform(10, 18), a + rng.uniform(-1, 1), col)
    # outer bright leaves
    for (cx, cy, cr) in clusters:
        for _ in range(34):
            a = rng.uniform(0, math.tau)
            r = cr * (rng.uniform(0.35, 1.05)) ** 0.7
            x = cx + math.cos(a) * r
            y = cy + math.sin(a) * r
            col = palette[rng.integers(0, len(palette))]
            shade = rng.uniform(0.75, 1.15)
            col = tuple(int(min(255, c * shade)) for c in col[:3]) + (255,)
            vein = tuple(int(c * 0.72) for c in col[:3]) + (255,)
            draw_leaf(d, x, y, rng.uniform(16, 30), rng.uniform(8, 15), rng.uniform(0, math.tau), col, vein)
    # soften alpha edge slightly
    img = img.resize((S, S), Image.LANCZOS)
    img.save(os.path.join(OUT, name), optimize=True)


# ----------------------------------------------------------------------------
# NEON SIGN ATLAS + BILLBOARD + EMBLEM
# ----------------------------------------------------------------------------
def make_signs():
    print("signs...")
    cw, ch = 512, 256
    cols, rows = 2, 4
    atlas = Image.new("RGB", (cw * cols, ch * rows), (0, 0, 0))
    signs = [
        ("ROMPILIPOMPOM", (255, 150, 40), (255, 90, 20), False),
        ("COFFEE", (80, 220, 255), (255, 80, 160), False),
        ("HARBOR", (255, 80, 80), (255, 200, 80), True),
        ("MOTOR", (120, 255, 140), (60, 200, 255), False),
        ("BAKERY", (255, 210, 90), (255, 130, 50), False),
        ("ANCHOR BAR", (255, 90, 200), (120, 90, 255), True),
        ("24/7", (120, 255, 200), (255, 220, 80), True),
        ("HOTEL", (255, 120, 60), (255, 220, 140), False),
    ]
    for i, (text, c1, c2, boxed) in enumerate(signs):
        px, py = (i % cols) * cw, (i // cols) * ch
        panel = Image.new("RGB", (cw, ch), (0, 0, 0))
        glow = Image.new("RGB", (cw, ch), (0, 0, 0))
        d1 = ImageDraw.Draw(panel)
        d2 = ImageDraw.Draw(glow)
        # choose font size to fit
        size = 150
        while size > 30:
            font = load_font(["impact.ttf", "arialbd.ttf", "segoeuib.ttf"], size)
            bb = d1.textbbox((0, 0), text, font=font)
            if bb[2] - bb[0] <= cw - 70:
                break
            size -= 4
        bb = d1.textbbox((0, 0), text, font=font)
        tw, th = bb[2] - bb[0], bb[3] - bb[1]
        tx, ty = (cw - tw) / 2 - bb[0], (ch - th) / 2 - bb[1]
        # tube glow layers (stroke scales with font size so long names stay legible)
        sw = max(0.55, size / 130.0)
        for dr, col, k in ((d2, c1, 9), (d2, c2, 5), (d1, tuple(min(255, c + 40) for c in c1), 3.5), (d1, (255, 250, 235), 1.5)):
            width = max(1, int(round(k * sw)))
            dr.text((tx, ty), text, font=font, fill=col, stroke_width=width, stroke_fill=col)
        if boxed:
            d2.rounded_rectangle([14, 14, cw - 14, ch - 14], radius=22, outline=c2, width=5)
            d1.rounded_rectangle([14, 14, cw - 14, ch - 14], radius=22, outline=tuple(min(255, c + 50) for c in c2), width=2)
        glow = glow.filter(ImageFilter.GaussianBlur(11))
        panel_np = np.asarray(panel, dtype=np.float64) + np.asarray(glow, dtype=np.float64) * 1.4
        atlas.paste(rgb_to_img(np.clip(panel_np / 255.0, 0, 1)), (px, py))
    atlas.save(os.path.join(OUT, "signs_atlas.png"), optimize=True)
    print("  wrote signs_atlas.png")

    # billboard 1024x512: dramatic ad for the game itself
    W, H = 1024, 512
    img = Image.new("RGB", (W, H), (10, 8, 12))
    d = ImageDraw.Draw(img)
    # gradient bg
    yy, xx = np.mgrid[0:H, 0:W] / np.array([H, W])[:, None, None]
    bg = np.zeros((H, W, 3))
    bg[..., 0] = 0.06 + 0.25 * (yy ** 2)
    bg[..., 1] = 0.04 + 0.08 * (yy ** 1.5)
    bg[..., 2] = 0.08 + 0.10 * yy
    # diagonal rays
    rays = np.clip(np.sin((xx * 6.0 + yy * 2.5) * math.pi) * 0.5 + 0.5, 0, 1) ** 3
    bg += rays[..., None] * np.array([0.22, 0.08, 0.02]) * (yy ** 1.3)[..., None]
    img = rgb_to_img(np.clip(bg, 0, 1))
    d = ImageDraw.Draw(img)
    f_big = load_font(["impact.ttf", "arialbd.ttf"], 128)
    f_small = load_font(["arialbd.ttf", "impact.ttf"], 44)
    text = "ROMPILIPOMPOM"
    bb = d.textbbox((0, 0), text, font=f_big)
    tw = bb[2] - bb[0]
    scale = min(1.0, (W - 70) / tw)
    fs = int(128 * scale)
    f_big = load_font(["impact.ttf", "arialbd.ttf"], fs)
    bb = d.textbbox((0, 0), text, font=f_big)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    tx, ty = (W - tw) / 2 - bb[0], 170 - bb[1]
    glow = Image.new("RGB", (W, H), (0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.text((tx, ty), text, font=f_big, fill=(255, 110, 20))
    glow = glow.filter(ImageFilter.GaussianBlur(14))
    base_np = np.asarray(img, dtype=np.float64) + np.asarray(glow, dtype=np.float64) * 1.3
    img = rgb_to_img(np.clip(base_np / 255.0, 0, 1))
    d = ImageDraw.Draw(img)
    for w, col in ((6, (255, 130, 30)), (3, (255, 205, 110)), (1, (255, 245, 220))):
        d.text((tx, ty), text, font=f_big, fill=col, stroke_width=w, stroke_fill=col)
    sub = "DON'T STOP.  RUN."
    bb2 = d.textbbox((0, 0), sub, font=f_small)
    d.text(((W - (bb2[2] - bb2[0])) / 2 - bb2[0], 365), sub, font=f_small, fill=(225, 225, 230))
    d.rectangle([40, 40, W - 40, H - 40], outline=(120, 100, 80), width=3)
    img.save(os.path.join(OUT, "billboard.png"), optimize=True)
    print("  wrote billboard.png")

    # EMBLEM (jacket back / flags) RGBA
    S = 512
    em = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(em)
    d.ellipse([46, 46, 466, 466], fill=(16, 12, 10, 235), outline=(240, 170, 60, 255), width=16)
    d.ellipse([78, 78, 434, 434], outline=(240, 170, 60, 200), width=5)
    # R letter
    f = load_font(["impact.ttf", "arialbd.ttf"], 300)
    bb = d.textbbox((0, 0), "R", font=f)
    tx, ty = (S - (bb[2] - bb[0])) / 2 - bb[0], (S - (bb[3] - bb[1])) / 2 - bb[1] - 10
    d.text((tx, ty), "R", font=f, fill=(245, 175, 60, 255), stroke_width=6, stroke_fill=(255, 220, 140, 255))
    # crown
    crown = [(170, 140), (205, 100), (232, 132), (256, 86), (280, 132), (307, 100), (342, 140)]
    d.line(crown, fill=(245, 175, 60, 255), width=12, joint="curve")
    # star dots
    for a in range(10):
        ang = a / 10 * math.tau + 0.3
        cx, cy = 256 + math.cos(ang) * 225, 256 + math.sin(ang) * 225
        d.ellipse([cx - 5, cy - 5, cx + 5, cy + 5], fill=(245, 190, 90, 255))
    em.save(os.path.join(OUT, "emblem.png"), optimize=True)
    print("  wrote emblem.png")


# ----------------------------------------------------------------------------
# COIN
# ----------------------------------------------------------------------------
def make_coin():
    print("coin...")
    S = 256
    yy, xx = np.mgrid[0:S, 0:S] / np.array([S, S])[:, None, None]
    cx, cy = xx * 2 - 1, yy * 2 - 1
    r = np.sqrt(cx * cx + cy * cy)
    ang = np.arctan2(cy, cx)
    # coin face with embossed R and rim
    disc = smoothstep(1.0, 0.96, r)
    rim = np.exp(-((r - 0.86) / 0.035) ** 2)
    inner_ring = np.exp(-((r - 0.72) / 0.02) ** 2)
    # raise the R using a rendered mask
    letter = Image.new("L", (S, S), 0)
    ld = ImageDraw.Draw(letter)
    f = load_font(["impact.ttf", "arialbd.ttf"], 150)
    bb = ld.textbbox((0, 0), "R", font=f)
    ld.text(((S - (bb[2] - bb[0])) / 2 - bb[0], (S - (bb[3] - bb[1])) / 2 - bb[1] - 6), "R", font=f, fill=255)
    R = np.asarray(letter.filter(ImageFilter.GaussianBlur(2.0)), dtype=np.float64) / 255.0
    height = (rim * 0.9 + inner_ring * 0.5 + R * 1.4 + 0.25) * disc
    # radial ridges on rim
    ridges = 0.5 + 0.5 * np.sin(ang * 44)
    height += ridges * rim * 0.25
    nrm = height_to_normal(height, strength=14.0, wrap=False)
    save_rgb(nrm, "coin_normal.png")
    # albedo: gold with dark recesses
    gold = np.array([0.95, 0.70, 0.25])
    dark = np.array([0.35, 0.22, 0.06])
    mask = np.clip(R * 1.1 + rim * 0.8 + inner_ring * 0.4, 0, 1)
    col = dark[None, None, :] * (1 - mask[..., None]) + gold[None, None, :] * mask[..., None]
    save_rgb(np.clip(col, 0, 1), "coin_albedo.png")
    rough = 0.30 + 0.25 * (1 - mask)
    save_gray(np.clip(rough, 0, 1), "coin_rough.png")


# ----------------------------------------------------------------------------
# FX SPRITES
# ----------------------------------------------------------------------------
def make_sprites():
    print("sprites...")
    S = 128
    y, x = np.mgrid[0:S, 0:S] / np.array([S, S])[:, None, None]
    d = np.sqrt((x - 0.5) ** 2 + (y - 0.5) ** 2) * 2
    glow = np.clip(1 - d, 0, 1) ** 2.2
    alpha = glow * 255
    img = np.zeros((S, S, 4), dtype=np.uint8)
    img[..., :3] = 255
    img[..., 3] = alpha.astype(np.uint8)
    Image.fromarray(img, "RGBA").save(os.path.join(OUT, "glow.png"))
    # soft smoke puff
    rng = np.random.default_rng(901)
    n = tile_fbm(S, S, 902, octaves=4, base_freq=3, gain=0.55)
    puff = np.clip((1 - d) * 1.25, 0, 1) ** 1.4 * (0.55 + 0.6 * n)
    img = np.zeros((S, S, 4), dtype=np.uint8)
    img[..., :3] = 255
    img[..., 3] = np.clip(puff * 255, 0, 255).astype(np.uint8)
    Image.fromarray(img, "RGBA").save(os.path.join(OUT, "puff.png"))
    # spark: 4 point star
    spark = np.clip(1 - np.abs(x - 0.5) * 2, 0, 1) ** 6 * np.clip(1 - np.abs(y - 0.5) * 2, 0, 1) ** 1.5
    spark += np.clip(1 - np.abs(y - 0.5) * 2, 0, 1) ** 6 * np.clip(1 - np.abs(x - 0.5) * 2, 0, 1) ** 1.5
    spark += np.clip(1 - d, 0, 1) ** 4 * 0.6
    img = np.zeros((S, S, 4), dtype=np.uint8)
    img[..., :3] = 255
    img[..., 3] = np.clip(spark * 255, 0, 255).astype(np.uint8)
    Image.fromarray(img, "RGBA").save(os.path.join(OUT, "spark.png"))


# ----------------------------------------------------------------------------
# FAVICON
# ----------------------------------------------------------------------------
def make_favicon():
    root = os.path.join(ROOT, "public")
    svg = '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffcc66"/><stop offset="1" stop-color="#ff6a00"/></linearGradient></defs>
<rect width="64" height="64" rx="14" fill="#0c0d12"/>
<circle cx="32" cy="32" r="24" fill="none" stroke="url(#g)" stroke-width="4"/>
<text x="32" y="45" font-family="Impact,Arial Black,sans-serif" font-size="38" text-anchor="middle" fill="url(#g)">R</text>
</svg>'''
    with open(os.path.join(root, "favicon.svg"), "w", encoding="utf-8") as f:
        f.write(svg)
    print("  wrote favicon.svg")


if __name__ == "__main__":
    print("Generating textures ->", OUT)
    make_road()
    make_sidewalk()
    make_brick()
    make_concrete()
    make_corrugated()
    make_rust()
    make_painted()
    make_misc_surfaces()
    make_foliage("foliage_green.png", [(56, 86, 40), (78, 108, 48), (104, 120, 46), (140, 128, 54), (180, 130, 52), (42, 66, 34)], 861)
    make_foliage("foliage_autumn.png", [(160, 92, 28), (196, 118, 32), (214, 150, 46), (128, 76, 26), (176, 64, 28), (92, 92, 38)], 862)
    make_signs()
    make_coin()
    make_sprites()
    make_favicon()
    print("done.")

"""Shark head: blue cranium with white underside, pointed snout, wide recessed
grin with interlocking teeth, heavy V-brow over half-lidded glossy bead eyes,
nostril slits, five gill slits per side and a tall falcate dorsal fin.
Head-only geometry; hood/cowl lives in geo_body."""
import math
import random
from mathutils import Vector
from rig import (Builder, super_ring, super_xy, smooth_table, sample_cols,
                 smoothstep, w_norm, head_w, newell_normal)

EF, EB = 2.06, 2.22
Z_BOT = 1.512
Z_TOP = 1.904
N_COL = 88

# z, rx (max half width), ym (y of widest point), yf (front-most y), yb (back-most y)
HEAD = [
    (1.512, 0.105, -0.010, 0.100, -0.118),
    (1.545, 0.155, 0.000, 0.142, -0.158),
    (1.580, 0.195, 0.010, 0.188, -0.188),
    (1.615, 0.222, 0.020, 0.238, -0.196),
    (1.650, 0.238, 0.028, 0.286, -0.204),
    (1.685, 0.247, 0.032, 0.335, -0.212),
    (1.720, 0.252, 0.034, 0.378, -0.220),
    (1.755, 0.250, 0.034, 0.404, -0.216),
    (1.780, 0.242, 0.034, 0.410, -0.204),
    (1.805, 0.231, 0.034, 0.380, -0.184),
    (1.830, 0.221, 0.034, 0.320, -0.152),
    (1.848, 0.210, 0.036, 0.268, -0.108),
    (1.864, 0.186, 0.038, 0.214, -0.060),
    (1.880, 0.156, 0.042, 0.166, -0.014),
    (1.891, 0.118, 0.046, 0.126, 0.022),
    (1.898, 0.076, 0.050, 0.094, 0.042),
    (1.902, 0.040, 0.052, 0.072, 0.050),
    (1.904, 0.015, 0.054, 0.060, 0.054),
]
T_RX = [(r[0], r[1]) for r in HEAD]
T_YM = [(r[0], r[2]) for r in HEAD]
T_YF = [(r[0], r[3]) for r in HEAD]
T_YB = [(r[0], r[4]) for r in HEAD]

# blue (top) -> white (underside) boundary height as a function of azimuth (deg, 0 = front).
# Blue wedge dips between the eyes, white rises under the eyes, blue cheeks wrap down at the sides.
ZB_TABLE = [(0, 1.794), (10, 1.786), (16, 1.772), (22, 1.760), (30, 1.750),
            (40, 1.742), (50, 1.740), (58, 1.748), (64, 1.746), (72, 1.712),
            (80, 1.668), (90, 1.640), (102, 1.615), (118, 1.588), (140, 1.566),
            (160, 1.556), (180, 1.552)]

MOUTH_AMAX = math.radians(53.0)


def head_sec(z):
    return (smooth_table(T_RX, z), smooth_table(T_YM, z),
            smooth_table(T_YF, z), smooth_table(T_YB, z))


def brow_disp(z, az):
    """V-shaped brow ridge relief pushed out of the shell."""
    a = abs(math.degrees(az))
    if a > 180.0:
        a = 360.0 - a
    if a < 2.0 or a > 94.0:
        return 0.0
    zb_ = 1.800 + 0.058 * smoothstep(6.0, 76.0, a)
    amp = 0.026 * smoothstep(2.0, 14.0, a) * (1.0 - smoothstep(78.0, 94.0, a))
    dz = (z - zb_) / 0.027
    if dz * dz > 9.0:
        return 0.0
    return amp * math.exp(-dz * dz)


def head_xy(z, az, off=0.0):
    """Surface point at height z, azimuth az (rad, 0 = front +Y, + toward +X)."""
    rx, ym, yf, yb = head_sec(z)
    c, f = math.sin(az), math.cos(az)
    if f >= 0.0:
        e = EF
        x = rx * math.copysign(abs(c) ** (2.0 / e), c)
        y = ym + (yf - ym) * (f ** (2.0 / e))
    else:
        e = EB
        x = rx * math.copysign(abs(c) ** (2.0 / e), c)
        y = ym - (ym - yb) * ((-f) ** (2.0 / e))
    d = Vector((x, y - ym, 0.0))
    if d.length > 1e-6:
        d.normalize()
        push = off + brow_disp(z, az)
        x += d.x * push
        y += d.y * push
    return Vector((x, y, z))


def head_n(z, az, eps=0.012):
    p = head_xy(z, az)
    ta = head_xy(z, az + eps) - head_xy(z, az - eps)
    tz = head_xy(min(z + eps, Z_TOP - 0.002), az) - head_xy(max(z - eps, Z_BOT + 0.002), az)
    n = ta.cross(tz)
    if n.length < 1e-9:
        return Vector((0, 0, 1))
    n.normalize()
    axis = Vector((0.0, smooth_table(T_YM, z), z))
    if n.dot(p - axis) < 0:
        n = -n
    return n


def head_geo_w(p, _=None):
    t = smoothstep(1.54, 1.66, p[2])
    return w_norm({"Neck": 1.0 - t + 1e-4, "Head": t + 1e-4})


def _axis_ref(c):
    return Vector((0.0, smooth_table(T_YM, min(max(c.z, Z_BOT), Z_TOP)) * 0.5, c.z))


def _zb(az):
    a = abs(math.degrees(az)) % 360.0
    if a > 180.0:
        a = 360.0 - a
    return smooth_table(ZB_TABLE, a)


# ============================================================================
# mouth curve helpers
# ============================================================================
def mouth_zm(az_abs):
    t = min(1.0, az_abs / MOUTH_AMAX)
    return 1.681 + 0.031 * (t ** 1.9)


def _m_shape(az_abs):
    t = min(1.0, az_abs / MOUTH_AMAX)
    return max(0.0, 1.0 - t ** 2.3) ** 0.62


def mouth_hp(az_abs):
    return 0.0225 * _m_shape(az_abs)


def mouth_hm(az_abs):
    return 0.0188 * _m_shape(az_abs)


def _in_mouth(z, az, margin=0.0):
    a = abs(az)
    if a > MOUTH_AMAX + math.radians(2.0):
        return False
    zm = mouth_zm(a)
    return (zm - mouth_hm(a) + 0.0010 - margin) < z < (zm + mouth_hp(a) - 0.0010 + margin)


# ============================================================================
# shell: blue upper patch + white lower patch meeting exactly on the boundary
# ============================================================================
def _grid_faces(b, rows, mat_fn, wfn, ref_fn, wrap=False):
    nr, nc = len(rows), len(rows[0])
    idx = [[b.v(rows[r][c], wfn(rows[r][c])) for c in range(nc)] for r in range(nr)]
    n_c = nc if wrap else nc - 1
    for r in range(nr - 1):
        for c in range(n_c):
            c2 = (c + 1) % nc
            name = mat_fn(r, c)
            if name is None:
                continue
            pts = [rows[r][c], rows[r + 1][c], rows[r + 1][c2], rows[r][c2]]
            ids = [idx[r][c], idx[r + 1][c], idx[r + 1][c2], idx[r][c2]]
            cen = sum(pts, Vector()) / 4.0
            if newell_normal(pts).dot(cen - ref_fn(cen)) < 0:
                ids.reverse()
            b.f(ids, name)
    return idx


def build_shell(b):
    hw = head_geo_w
    n = N_COL
    azs = [-math.pi + math.tau * j / n for j in range(n + 1)]   # seam column duplicated

    # ---------- white lower patch (bottom -> boundary) ----------
    kw = 24
    rows = []
    for r in range(kw + 1):
        s = r / kw
        row = []
        for az in azs:
            zb = _zb(az)
            z = Z_BOT + (zb - Z_BOT) * s
            row.append(head_xy(z, az))
        rows.append(row)

    def white_mat(r, c):
        r0, r1 = rows[r], rows[r + 1]
        for rr in (r0, r1):
            for cc in (c, c + 1):
                if _in_mouth(rr[cc].z, azs[cc], margin=0.0015):
                    return None
        return "SharkWhite"

    w_idx = _grid_faces(b, rows, white_mat, hw, _axis_ref)

    # bottom cap (hidden in the hood)
    cb = Vector((0.0, -0.012, Z_BOT))
    ci = b.v(cb, hw(cb))
    for c in range(n):
        ids = [ci, w_idx[0][c], w_idx[0][c + 1]]
        pts = [cb, rows[0][c], rows[0][c + 1]]
        if newell_normal(pts).dot(Vector((0, 0, -1))) < 0:
            ids.reverse()
        b.f(ids, "SharkWhite")

    # ---------- blue upper patch (boundary -> top) ----------
    kb = 22
    brows = []
    for r in range(kb + 1):
        s = r / kb
        row = []
        for az in azs:
            zb = _zb(az)
            z = zb + (Z_TOP - zb) * s
            row.append(head_xy(z, az))
        brows.append(row)
    b_idx = _grid_faces(b, brows, lambda r, c: "SharkBlue", head_w, _axis_ref)

    # top dome cap
    top = brows[-1]
    tc = Vector((0.0, 0.056, 1.909))
    ti = b.v(tc, head_w())
    mids = []
    for p in top:
        q = p.lerp(tc, 0.5)
        q.z = Z_TOP + 0.0032
        mids.append(b.v(q, head_w()))
    a = b_idx[-1]
    for c in range(n):
        c2 = c + 1
        pts = [top[c], top[c2], tc]
        nrm = newell_normal(pts)
        if nrm.z >= 0:
            b.f([a[c], a[c2], mids[c2], mids[c]], "SharkBlue")
            tri = [mids[c], mids[c2], ti]
        else:
            b.f([a[c], mids[c], mids[c2], a[c2]], "SharkBlue")
            tri = [mids[c2], mids[c], ti]
        tpts = [Vector(b.verts[i]) for i in tri]
        tids = list(tri)
        if newell_normal(tpts).z < 0:
            tids.reverse()
        b.f(tids, "SharkBlue")


# ============================================================================
# dorsal fin: tall falcate blade, thick root sweeping back over the crown
# ============================================================================
FIN = [
    # s, cx, cy, cz, half_chord, half_thick
    (-0.28, 0.000, -0.046, 1.838, 0.094, 0.068),
    (0.00, 0.000, -0.048, 1.895, 0.090, 0.048),
    (0.22, -0.010, -0.052, 1.930, 0.078, 0.035),
    (0.45, -0.024, -0.058, 1.962, 0.068, 0.026),
    (0.68, -0.042, -0.072, 1.990, 0.054, 0.017),
    (0.86, -0.060, -0.098, 2.008, 0.034, 0.010),
    (0.96, -0.074, -0.132, 2.014, 0.016, 0.005),
    (1.00, -0.082, -0.158, 2.010, 0.004, 0.002),
]
FIN_COLS = [[(q[0], q[k]) for q in FIN] for k in range(1, 6)]


def build_fin(b):
    n = 20
    ss = []
    for i in range(len(FIN) - 1):
        s0, s1 = FIN[i][0], FIN[i + 1][0]
        ss.append(s0)
        ss.append(s0 + (s1 - s0) * 0.5)
    ss.append(FIN[-1][0])
    rings = []
    for s in ss:
        cx, cy, cz, hc, ht = [smooth_table(t, s) for t in FIN_COLS]
        hc = max(0.003, hc)
        ht = max(0.0012, ht)
        ring = []
        for j in range(n):
            a = j / n * math.tau
            sxx, syy = super_xy(math.cos(a), math.sin(a), 2.0)
            ring.append(Vector((cx + sxx * ht, cy + syy * hc, cz)))
        rings.append(ring)
    b.add_loft(rings, "SharkBlue", head_w, cap_start=True, cap_end=True)


# ============================================================================
# eyes: glossy bead under a heavy, slanted blue lid, facing mostly forward
# ============================================================================
def _frame_ellipsoid(b, c, u, v, w, radii, mat, wfn, n=20, m=10, exp=2.0):
    c = Vector(c)
    rings = []
    for i in range(1, m):
        lat = -math.pi / 2 + i * math.pi / m
        cw, cr = math.sin(lat), math.cos(lat)
        ring = []
        for j in range(n):
            a = j / n * math.tau
            sxx, syy = super_xy(math.cos(a), math.sin(a), exp)
            ring.append(c + w * (cw * radii[2]) + u * (cr * sxx * radii[0]) + v * (cr * syy * radii[1]))
        rings.append(ring)
    b.add_loft(rings, mat, wfn, cap_start=True, cap_end=True)


def build_eye(b, s, az_deg=47.0, z=1.789):
    az = s * math.radians(az_deg)
    E = head_xy(z, az)
    # orient the eye more toward the front than the raw surface normal
    w = head_n(z, s * math.radians(az_deg * 0.58))
    up = Vector((0, 0, 1))
    v = up - w * up.dot(w)
    v.normalize()
    u = v.cross(w).normalized()
    uin = u * s            # toward the nose
    hw = head_w

    phi = math.radians(22.0)                 # angry slant: inner end low, outer end high
    L = (-uin) * math.cos(phi) + v * math.sin(phi)
    S = uin * math.sin(phi) + v * math.cos(phi)

    # recessed dark socket ring around the bead
    _frame_ellipsoid(b, E - w * 0.006, L, S, w, (0.043, 0.035, 0.016), "EyeRim", hw, n=26, m=10)
    # glossy black bead: domed, deliberately larger under the brow
    _frame_ellipsoid(b, E + w * 0.003, L, S, w, (0.0345, 0.0290, 0.0265), "EyeDark", hw, n=28, m=12)
    # small catchlights sitting on the bead surface
    _frame_ellipsoid(b, E + w * 0.0280 + S * 0.0065 + L * 0.0085, L, S, w,
                     (0.0044, 0.0040, 0.0021), "EyeGlint", hw, n=12, m=6)
    _frame_ellipsoid(b, E + w * 0.0278 - S * 0.0020 - L * 0.0115, L, S, w,
                     (0.0021, 0.0019, 0.0013), "EyeGlint", hw, n=10, m=5)
    # heavy hooded upper lid: wide slanted pad that merges into the brow ridge
    _frame_ellipsoid(b, E + w * 0.002 + S * 0.0270 - L * 0.004, L, S, w,
                     (0.082, 0.036, 0.034), "SharkBlue", hw, n=32, m=12)
    # slim lower lid pad, mostly flush with the cheek
    _frame_ellipsoid(b, E - w * 0.003 - S * 0.0340 + L * 0.002, L, S, w,
                     (0.042, 0.009, 0.013), "SharkBlue", hw, n=24, m=8)


# ============================================================================
# nostrils
# ============================================================================
def build_nostril(b, s, az_deg=10.6, z=1.760):
    az = s * math.radians(az_deg)
    p = head_xy(z, az, 0.0002)
    w = head_n(z, az)
    up = Vector((0, 0, 1))
    v = (up - w * up.dot(w)).normalized()
    u = v.cross(w).normalized()
    phi = math.radians(14.0 * s)
    uu = u * math.cos(phi) + v * math.sin(phi)
    vv = -u * math.sin(phi) + v * math.cos(phi)
    _frame_ellipsoid(b, p, uu, vv, w, (0.0038, 0.0096, 0.0030), "SharkDark", head_w, n=14, m=6)


# ============================================================================
# mouth: shallow recessed band with dark interior + interlocking teeth
# ============================================================================
def _band(b, rows, mats, wfn, ref_fn):
    nr, nc = len(rows), len(rows[0])
    idx = [[b.v(rows[r][c], wfn(rows[r][c], None)) for c in range(nc)] for r in range(nr)]
    for r in range(nr - 1):
        name = mats[r]
        if name is None:
            continue
        for c in range(nc - 1):
            pts = [rows[r][c], rows[r][c + 1], rows[r + 1][c + 1], rows[r + 1][c]]
            ids = [idx[r][c], idx[r][c + 1], idx[r + 1][c + 1], idx[r + 1][c]]
            cen = sum(pts, Vector()) / 4.0
            if newell_normal(pts).dot(cen - ref_fn(cen)) < 0:
                ids.reverse()
            b.f(ids, name)


def _mouth_profile(az):
    a = abs(az)
    zm = mouth_zm(a)
    hp, hm = mouth_hp(a), mouth_hm(a)
    prof = [
        (zm + hp + 0.032, 0.0006),    # flush with the snout, hides the shell opening edge
        (zm + hp + 0.0100, 0.0016),
        (zm + hp + 0.0025, 0.0026),   # upper lip roll
        (zm + hp - 0.0010, 0.0014),
        (zm + hp - 0.0040, -0.0090),  # inner upper wall
        (zm - hm + 0.0040, -0.0090),  # inner lower wall
        (zm - hm + 0.0010, 0.0014),
        (zm - hm - 0.0025, 0.0026),   # lower lip roll
        (zm - hm - 0.0100, 0.0016),
        (zm - hm - 0.032, 0.0006),    # flush with the chin
    ]
    return [head_xy(z, az, off) for (z, off) in prof]


def _mouth_ref(c):
    return Vector((0.0, smooth_table(T_YM, min(max(c.z, Z_BOT), Z_TOP)) * 0.4, c.z))


MOUTH_MATS = ["SharkWhite", "SharkWhite", "MouthDark", "MouthDark", "MouthDark",
              "MouthDark", "MouthDark", "SharkWhite", "SharkWhite"]


def build_mouth(b):
    hw = head_geo_w
    nseg = 64
    azs = [-MOUTH_AMAX + 2.0 * MOUTH_AMAX * i / nseg for i in range(nseg + 1)]
    cols = [_mouth_profile(az) for az in azs]
    rows = [[cols[i][k] for i in range(nseg + 1)] for k in range(10)]
    _band(b, rows, MOUTH_MATS, hw, _mouth_ref)

    def tooth(az_c, half_az, upper, length, widen=0.0):
        a = abs(az_c)
        zm = mouth_zm(a)
        hp, hm = mouth_hp(a), mouth_hm(a)
        zbase = zm + hp - 0.0022 if upper else zm - hm + 0.0022
        ztip = zbase - length if upper else zbase + length
        base_off, tip_off = -0.0046, -0.0020
        al, ar = az_c - half_az, az_c + half_az
        bl = head_xy(zbase, al, base_off)
        br = head_xy(zbase, ar, base_off)
        bc = head_xy(zbase, az_c, base_off - 0.003)
        tip = head_xy(ztip, az_c + widen * half_az, tip_off)
        zs = zbase + (ztip - zbase) * 0.30
        sh_l = head_xy(zs, al + (az_c - al) * 0.30, base_off + 0.001)
        sh_r = head_xy(zs, ar + (az_c - ar) * 0.30, base_off + 0.001)

        def face(pts, mat="Tooth"):
            cen = sum(pts, Vector()) / len(pts)
            ids = [b.v(p, hw(p, None)) for p in pts]
            if newell_normal(pts).dot(cen - _mouth_ref(cen)) < 0:
                ids.reverse()
            b.f(ids, mat)

        deep = 0.016

        def pin(p):
            az_p = math.atan2(p.x, p.y - smooth_table(T_YM, min(max(p.z, Z_BOT), Z_TOP)))
            return head_xy(p.z, az_p, -deep)

        ring = [bl, sh_l, tip, sh_r, br, bc]
        face(ring)
        inner = [pin(p) for p in ring]
        for i in range(len(ring)):
            j = (i + 1) % len(ring)
            face([ring[j], ring[i], inner[i], inner[j]])

    rnd = random.Random(11)
    nu = 12
    edges = [-0.95 + 1.90 * i / nu for i in range(nu + 1)]
    edges = [e * MOUTH_AMAX for e in edges]
    for k in range(1, len(edges) - 1):
        edges[k] += rnd.uniform(-0.10, 0.10) * (MOUTH_AMAX / nu)
    for k in range(len(edges) - 1):
        a0, a1 = edges[k], edges[k + 1]
        ac = 0.5 * (a0 + a1)
        half = 0.5 * (a1 - a0)
        g = mouth_hp(abs(ac)) + mouth_hm(abs(ac))
        if g < 0.008:
            continue
        length = g * rnd.uniform(0.52, 0.78) * (1.0 if abs(ac) < 0.55 else 0.86)
        tooth(ac, half * 0.86, True, length, rnd.uniform(-0.12, 0.12))

    ledges = [-0.88 * MOUTH_AMAX]
    for k in range(1, len(edges) - 1):
        ledges.append(0.5 * (edges[k] + edges[k - 1]) + rnd.uniform(-0.08, 0.08) * (MOUTH_AMAX / nu))
    ledges.append(0.88 * MOUTH_AMAX)
    for k in range(len(ledges) - 1):
        a0, a1 = ledges[k], ledges[k + 1]
        ac = 0.5 * (a0 + a1)
        half = 0.5 * (a1 - a0)
        g = mouth_hp(abs(ac)) + mouth_hm(abs(ac))
        if g < 0.008:
            continue
        length = g * rnd.uniform(0.50, 0.76) * (1.0 if abs(ac) < 0.55 else 0.84)
        tooth(ac, half * 0.86, False, length, rnd.uniform(-0.12, 0.12))


# ============================================================================
# gills: five curved slits per side on the blue cheek behind the jaw
# ============================================================================
def build_gills(b, s):
    hw = head_geo_w
    for k in range(5):
        az_c = math.radians(105.0 + k * 4.1) * s
        L = 0.080 - k * 0.006
        zc = 1.742 - k * 0.003
        nst = 14
        rows = [[], []]
        for i in range(nst + 1):
            t = -1.0 + 2.0 * i / nst
            bow = (1.0 - t * t)
            az = az_c + s * math.radians(5.0) * bow
            z = zc + L * t
            wid = math.radians(1.7) * (0.20 + 0.80 * math.sqrt(max(0.0, 1.0 - t * t)))
            rows[0].append(head_xy(z, az - s * wid, 0.0012))
            rows[1].append(head_xy(z, az + s * wid, 0.0012))
        _band(b, rows, ["SharkDark"], hw, _axis_ref)


# ============================================================================
# assemble
# ============================================================================
def build_head(pc):
    b = pc.b("Rompi_Head")
    build_shell(b)
    build_fin(b)
    for s in (1, -1):
        build_eye(b, s)
        build_nostril(b, s)
        build_gills(b, s)
    build_mouth(b)

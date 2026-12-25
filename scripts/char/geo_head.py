"""Shark head: blue cranium with white underside, wedge snout, heavy slanted
brow over fitted hooded eyes (glossy bead + iris + catchlights), recessed
interlocking fangs seated in gums, carved gill slits, nostril slits, battle
scars and a tall falcate dorsal fin. Head-only geometry; hood/cowl lives in
geo_body."""
import math
import random
from mathutils import Vector
from rig import (Builder, super_ring, super_xy, smooth_table, sample_cols,
                 smoothstep, w_norm, head_w, newell_normal, catmull,
                 trough_grid, frame_ring, sines)

EF, EB = 2.08, 2.24
Z_BOT = 1.512
Z_TOP = 1.904
N_COL = 256

# z, rx (max half width), ym (y of widest point), yf (front-most y), yb (back-most y)
HEAD = [
    (1.512, 0.105, -0.010, 0.105, -0.112),
    (1.530, 0.132, -0.006, 0.124, -0.136),
    (1.552, 0.166, 0.000, 0.148, -0.160),
    (1.578, 0.196, 0.008, 0.184, -0.184),
    (1.606, 0.220, 0.016, 0.228, -0.198),
    (1.636, 0.237, 0.024, 0.272, -0.208),
    (1.664, 0.248, 0.029, 0.318, -0.216),
    (1.692, 0.256, 0.032, 0.362, -0.222),
    (1.720, 0.262, 0.034, 0.402, -0.226),
    (1.746, 0.263, 0.035, 0.430, -0.223),
    (1.768, 0.258, 0.035, 0.442, -0.214),
    (1.790, 0.250, 0.035, 0.430, -0.200),
    (1.812, 0.240, 0.035, 0.398, -0.178),
    (1.834, 0.226, 0.035, 0.352, -0.154),
    (1.852, 0.208, 0.036, 0.300, -0.118),
    (1.868, 0.180, 0.038, 0.244, -0.074),
    (1.882, 0.146, 0.042, 0.192, -0.026),
    (1.893, 0.108, 0.046, 0.146, 0.014),
    (1.900, 0.070, 0.050, 0.108, 0.040),
    (1.903, 0.038, 0.052, 0.080, 0.054),
    (1.904, 0.016, 0.054, 0.066, 0.060),
]
T_RX = [(r[0], r[1]) for r in HEAD]
T_YM = [(r[0], r[2]) for r in HEAD]
T_YF = [(r[0], r[3]) for r in HEAD]
T_YB = [(r[0], r[4]) for r in HEAD]

# blue (top) -> white (underside) boundary height as a function of azimuth (deg, 0 = front).
ZB_TABLE = [(0, 1.778), (8, 1.777), (14, 1.771), (22, 1.759), (30, 1.744),
            (40, 1.728), (50, 1.716), (58, 1.712), (64, 1.704), (72, 1.682),
            (80, 1.660), (90, 1.642), (102, 1.616), (118, 1.588), (140, 1.566),
            (160, 1.556), (180, 1.552)]

MOUTH_AMAX = math.radians(52.0)
EYE_AZ = 42.0
EYE_Z = 1.790


def head_sec(z):
    return (smooth_table(T_RX, z), smooth_table(T_YM, z),
            smooth_table(T_YF, z), smooth_table(T_YB, z))


def _adeg(az):
    a = abs(math.degrees(az)) % 360.0
    return 360.0 - a if a > 180.0 else a


def _zb(az):
    return smooth_table(ZB_TABLE, _adeg(az))


def brow_z(a):
    return 1.797 + 0.058 * smoothstep(5.0, 50.0, a) - 0.010 * smoothstep(62.0, 86.0, a)


def head_relief(z, az):
    """Sculpted relief pushed out of the smooth head envelope (radial, xy)."""
    a = _adeg(az)
    d = 0.0
    # heavy brow ridge: crisp underside over the eye, soft blend up the forehead
    if 2.0 < a < 92.0:
        zb = brow_z(a)
        amp = 0.027 * smoothstep(14.0, 32.0, a) * (1.0 - smoothstep(66.0, 88.0, a))
        dz = z - zb
        w = 0.030 if dz >= 0.0 else 0.015
        d += amp * math.exp(-(dz / w) ** 2)
    # eye socket seat
    da = (a - EYE_AZ) / 15.0
    dz = (z - (EYE_Z - 0.004)) / 0.026
    d -= 0.010 * math.exp(-(da * da + dz * dz))
    # cheek / masseter mass
    da = (a - 70.0) / 24.0
    dz = (z - 1.668) / 0.055
    d += 0.010 * math.exp(-(da * da + dz * dz))
    # jaw-line crease from the mouth corner back toward the gills
    if 40.0 < a < 124.0:
        zj = 1.645 + 0.014 * smoothstep(52.0, 96.0, a)
        m = smoothstep(40.0, 54.0, a) * (1.0 - smoothstep(98.0, 124.0, a))
        d -= 0.0070 * m * math.exp(-((z - zj) / 0.011) ** 2)
        d += 0.0035 * m * math.exp(-((z - zj - 0.018) / 0.016) ** 2)
    # snout dorsal crest
    da = a / 24.0
    crest = math.exp(-(da * da)) * smoothstep(1.79, 1.83, z) * (1.0 - smoothstep(1.870, 1.898, z))
    d += 0.0055 * crest
    # upper jaw / premaxilla bulge
    da = a / 36.0
    prem = math.exp(-(da * da)) * smoothstep(1.698, 1.734, z) * (1.0 - smoothstep(1.800, 1.846, z))
    d += 0.010 * prem
    # lower jaw / chin mass
    da = a / 42.0
    dz = (z - 1.622) / 0.040
    d += 0.0060 * math.exp(-(da * da + dz * dz))
    # temple hollow behind the brow, above the cheek
    da = (a - 96.0) / 16.0
    dz = (z - 1.760) / 0.032
    d -= 0.0055 * math.exp(-(da * da + dz * dz))
    # throat taper under the jaw
    dz = (z - 1.560) / 0.045
    d -= 0.0060 * math.exp(-((a - 70.0) / 45.0) ** 2 - dz * dz)
    # nostril flare mound and soft cheek hollow under the eye
    da = (a - 13.5) / 6.5
    dz = (z - 1.806) / 0.013
    d += 0.0026 * math.exp(-(da * da + dz * dz))
    da = (a - 55.0) / 16.0
    dz = (z - 1.742) / 0.024
    d -= 0.0032 * math.exp(-(da * da + dz * dz))
    # fine organic dermal ripple
    d += 0.0011 * sines(z * 170.0, math.radians(a) * 0.9, 1.7)
    return d


def head_base(z, az):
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
    return Vector((x, y, z))


NOST_AZ = 13.0           # nostril centre azimuth (deg, mirrored on both sides)
NOST_ZC = 1.806
NOST_QL = 0.027          # half length in azimuth (rad) -> ~20 mm opening
NOST_QH = 0.0034         # half height (m) -> ~7 mm tall
NOST_TILT = 0.0042       # z rise across the nostril length
NOST_CELLS = (133, 141)  # blue shell cell columns replaced on the +az side
NOST_ROWS = (11, 41)     # blue shell cell rows replaced


def _nostril_cell(s):
    c0, c1 = NOST_CELLS
    r0, r1 = NOST_ROWS
    if s < 0:
        c0, c1 = N_COL - c1, N_COL - c0
    return c0, c1, r0, r1


def _blue_row_z(r, az):
    zb = _zb(az)
    return zb + (Z_TOP - zb) * (r / 96.0)


def _nostril_rho(z, az, s):
    dap = s * az - math.radians(NOST_AZ)
    ql = dap / NOST_QL
    qw = (z - NOST_ZC - ql * NOST_TILT) / NOST_QH
    return math.hypot(ql, qw)


def _nostril_off(z, az, s):
    """Radial sculpture of the nostril: flare mound, raised rim, deep oval cavity."""
    rho = _nostril_rho(z, az, s)
    off = 0.0006
    off += 0.0028 * math.exp(-(rho / 1.9) ** 2)
    off += 0.0016 * math.exp(-((rho - 1.24) / 0.24) ** 2)
    off -= 0.0135 * smoothstep(1.10, 0.55, rho)
    return off


def _gill_w(z, az, s, k):
    """(w, t) coordinates across gill slit k (t along the arc, w across the width)."""
    L = 0.082 - k * 0.005
    zc = 1.744 - k * 0.0025
    t = (z - zc) / L
    if abs(t) >= 1.0:
        return None
    az_c = s * math.radians(103.5 + 4.7 * k)
    az_m = az_c + s * math.radians(5.0) * (1.0 - t * t)
    wid = math.radians(1.95) * (0.16 + 0.84 * math.sqrt(max(0.0, 1.0 - t * t)))
    return s * (az - az_m) / wid, t


def slit_carve(z, az):
    """Negative relief carved into the shell so gill troughs read as open slits."""
    a = _adeg(az)
    if a > 140.0:
        return 0.0
    s = 1.0 if az >= 0.0 else -1.0
    d = 0.0
    if 95.0 < a < 128.0 and 1.64 < z < 1.85:
        for k in range(5):
            r = _gill_w(z, az, s, k)
            if r is not None:
                w, t = r
                if abs(w) < 0.86:
                    d -= 0.0095 * (1.0 - (w / 0.86) ** 2) * smoothstep(1.0, 0.74, abs(t))
    return d


def slit_dark(z, az):
    """True for shell faces inside a gill footprint (coloured dark so no blue peeks through)."""
    a = _adeg(az)
    if a > 140.0:
        return False
    s = 1.0 if az >= 0.0 else -1.0
    if 95.0 < a < 128.0 and 1.64 < z < 1.85:
        for k in range(5):
            r = _gill_w(z, az, s, k)
            if r is not None and abs(r[0]) < 0.98 and abs(r[1]) < 0.985:
                return True
    return False


def head_xy(z, az, off=0.0, carve=True):
    """Point on the sculpted head surface at height z, azimuth az (rad)."""
    p = head_base(z, az)
    _, ym, _, _ = head_sec(z)
    dx, dy = p.x, p.y - ym
    L = math.hypot(dx, dy)
    if L < 1e-7:
        return p
    push = head_relief(z, az) + off + (slit_carve(z, az) if carve else 0.0)
    return Vector((p.x + dx / L * push, p.y + dy / L * push, p.z))


def head_n(z, az, eps=0.010):
    p = head_xy(z, az)
    ta = head_xy(z, az + eps) - head_xy(z, az - eps)
    tz = head_xy(min(z + eps, Z_TOP - 0.002), az) - head_xy(max(z - eps, Z_BOT + 0.002), az)
    n = ta.cross(tz)
    if n.length < 1e-9:
        return Vector((0, 0, 1))
    n.normalize()
    axis = Vector((0.0, smooth_table(T_YM, z), z))
    if n.dot(p - axis) < 0.0:
        n = -n
    return n


def head_geo_w(p, _=None):
    t = smoothstep(1.54, 1.66, p[2])
    return w_norm({"Neck": 1.0 - t + 1e-4, "Head": t + 1e-4})


def _axis_ref(c):
    return Vector((0.0, smooth_table(T_YM, min(max(c.z, Z_BOT), Z_TOP)) * 0.5, c.z))


# ============================================================================
# mouth curve helpers
# ============================================================================
def mouth_zm(az_abs):
    t = min(1.0, az_abs / MOUTH_AMAX)
    return 1.682 + 0.030 * (t ** 1.9)


def _m_shape(az_abs):
    t = min(1.0, az_abs / MOUTH_AMAX)
    return max(0.0, 1.0 - t ** 2.4) ** 0.60


def mouth_hp(az_abs):
    return 0.0230 * _m_shape(az_abs)


def mouth_hm(az_abs):
    return 0.0195 * _m_shape(az_abs)


def _in_mouth(z, az, margin=0.0):
    a = abs(az)
    if a > MOUTH_AMAX + math.radians(2.0):
        return False
    zm = mouth_zm(a)
    return (zm - mouth_hm(a) + 0.0010 - margin) < z < (zm + mouth_hp(a) - 0.0010 + margin)


# ============================================================================
# shell: blue upper patch + white lower patch meeting exactly on the boundary
# ============================================================================
def _grid_faces(b, rows, mat_fn, wfn, ref_fn, wrap=False, uv_fn=None):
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
            uv = uv_fn(r, c, c2) if uv_fn is not None else None
            cen = sum(pts, Vector()) / 4.0
            if newell_normal(pts).dot(cen - ref_fn(cen)) < 0:
                ids.reverse()
                if uv is not None:
                    uv = list(reversed(uv))
            if uv is not None:
                b.f(ids, name, uvs=uv)
            else:
                b.f(ids, name)
    return idx


def _shell_uv(rows, azs, ruv=0.456, zuv=1.9):
    """Continuous cylindrical UVs for the head skin (no triplanar projection seams)."""
    def fn(r, c, c2):
        return [(azs[c] * ruv, rows[r][c].z * zuv),
                (azs[c] * ruv, rows[r + 1][c].z * zuv),
                (azs[c2] * ruv, rows[r + 1][c2].z * zuv),
                (azs[c2] * ruv, rows[r][c2].z * zuv)]
    return fn


def build_shell(b):
    hw = head_geo_w
    n = N_COL
    azs = [-math.pi + math.tau * j / n for j in range(n + 1)]   # seam column duplicated

    # ---------- white lower patch (bottom -> boundary) ----------
    kw = 84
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

    w_idx = _grid_faces(b, rows, white_mat, hw, _axis_ref, uv_fn=_shell_uv(rows, azs))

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
    kb = 96
    brows = []
    for r in range(kb + 1):
        s = r / kb
        row = []
        for az in azs:
            zb = _zb(az)
            z = zb + (Z_TOP - zb) * s
            row.append(head_xy(z, az))
        brows.append(row)
    _holes = [_nostril_cell(1.0), _nostril_cell(-1.0)]

    def blue_mat(r, c):
        for ca, cb, ra, rb in _holes:
            if ra <= r < rb and ca <= c < cb:
                return None
        zc = 0.25 * (brows[r][c].z + brows[r][c + 1].z + brows[r + 1][c].z + brows[r + 1][c + 1].z)
        ac = 0.5 * (azs[c] + azs[c + 1])
        return "SharkDark" if slit_dark(zc, ac) else "SharkBlue"

    b_idx = _grid_faces(b, brows, blue_mat, head_w, _axis_ref, uv_fn=_shell_uv(brows, azs))

    # top dome cap
    top = brows[-1]
    tc = Vector((0.0, 0.060, 1.906))
    ti = b.v(tc, head_w())
    mids = []
    for p in top:
        q = p.lerp(tc, 0.5)
        q.z = Z_TOP + 0.0030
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
# dorsal fin: tall falcate blade with lens airfoil section, fin rays and a
# battle notch on the trailing edge
# ============================================================================
FIN_LE = [(0.125, 1.855), (0.118, 1.895), (0.096, 1.942), (0.062, 1.990),
          (0.022, 2.034), (-0.020, 2.068), (-0.062, 2.088), (-0.094, 2.094)]
FIN_TE = [(-0.190, 1.786), (-0.180, 1.838), (-0.160, 1.878), (-0.132, 1.915),
          (-0.102, 1.950), (-0.078, 1.986), (-0.066, 2.022), (-0.068, 2.052),
          (-0.082, 2.078), (-0.096, 2.092)]
FIN_T = [(0.0, 0.056), (0.10, 0.040), (0.22, 0.028), (0.40, 0.019),
         (0.58, 0.013), (0.74, 0.0085), (0.88, 0.0042), (1.0, 0.0006)]


def _curve_at(dense, s):
    f = max(0.0, min(1.0, s)) * (len(dense) - 1)
    k = min(len(dense) - 2, int(f))
    return dense[k].lerp(dense[k + 1], f - k)


def _prof(u):
    u = max(0.0, min(1.0, u))
    return (u ** 0.5) * ((1.0 - u) ** 1.0) / 0.385


def build_fin(b):
    le = catmull([Vector((0.0, y, z)) for y, z in FIN_LE], 8)
    te = catmull([Vector((0.0, y, z)) for y, z in FIN_TE], 8)
    cols = 64
    stations = 104
    rings = []
    for i in range(stations):
        s = i / (stations - 1)
        pl = _curve_at(le, s)
        pt = _curve_at(te, s)
        # battle notch on the trailing edge
        notch = 0.020 * math.exp(-((s - 0.72) / 0.030) ** 2)
        pt = Vector((0.0, pt.y + notch, pt.z))
        T = max(0.0004, smooth_table(FIN_T, s))
        if s < 0.08:
            T *= 0.88 + 0.12 * smoothstep(0.0, 0.08, s)
        ring = []
        for j in range(cols):
            a = j / cols * math.tau
            u = 0.5 * (1.0 - math.cos(a))
            ray = 1.0 + 0.105 * math.cos(u * math.tau * 5.0 + 0.7) * smoothstep(0.03, 0.20, s) \
                * smoothstep(0.0, 0.12, u) * (1.0 - 0.55 * smoothstep(0.86, 1.0, u))
            x = -T * _prof(u) * math.sin(a) * ray
            p = pl.lerp(pt, u)
            p.x = x
            ridge = 0.0018 * (1.0 - 0.75 * s) * math.sin(a) * math.sqrt(max(0.0, math.sin(math.pi * u)))
            p.z += ridge + 0.0022 * math.sin(a) * math.sin(math.pi * u)
            ring.append(p)
        rings.append(ring)
    b.add_loft(rings, "SharkBlue", head_w, cap_start=True, cap_end=True)


# ============================================================================
# eyes: glossy bead with iris, pupil, catchlights and fitted hooded lids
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


def _build_lid(b, C, L_ax, S_ax, W_ax, RL, RS, RW, upper):
    """Fitted eyelid: a puffed ellipsoid patch whose rim hugs the eyeball
    and whose cut edge is slanted for a hooded, determined scowl. The lid
    wraps around the eyeball equator so its outer edge tucks into the head."""
    hw = head_w
    J = 88
    K = 28
    rows = []
    for k in range(K + 1):
        t = k / K
        row = []
        for j in range(J + 1):
            l = -1.0 + 2.0 * j / J
            limb = math.sqrt(max(0.0, 1.0 - l * l))
            endb = abs(l) ** 7
            if upper:
                line = 0.34 - 0.34 * l
                y_cut = (1.0 - endb) * line * limb ** 0.30
                y_end = 0.985 * limb
                y = y_cut + (y_end - y_cut) * (1.0 - (1.0 - t) ** 1.35)
                # roll out over the lid, then dive through the eyeball/head so the rim never z-fights
                bulge = (1.0 - smoothstep(0.0, 0.42, t)) * (0.45 + 0.55 * limb)
                lift = 0.0012 + 0.0050 * bulge - 0.0085 * smoothstep(0.45, 0.84, t)
                lift -= 0.0015 * math.exp(-((t - 0.33) / 0.085) ** 2) * (0.40 + 0.60 * limb)
            else:
                line = -(0.52 + 0.07 * l)
                y_cut = (1.0 - endb) * line * limb ** 0.30
                y_end = -0.985 * limb
                y = y_cut + (y_end - y_cut) * (1.0 - (1.0 - t) ** 1.35)
                bulge = (1.0 - smoothstep(0.0, 0.40, t)) * (0.45 + 0.55 * limb)
                lift = 0.0008 + 0.0022 * bulge - 0.0062 * smoothstep(0.42, 0.80, t)
            q = max(0.0, 1.0 - l * l - y * y)
            zf = math.sqrt(q)
            row.append(C + L_ax * ((RL + lift) * l) + S_ax * ((RS + lift) * y)
                       + W_ax * ((RW + lift) * zf))
        rows.append(row)
    ix = [[b.v(p, hw(p)) for p in row] for row in rows]
    for r in range(K):
        for c in range(J):
            pts = [rows[r][c], rows[r][c + 1], rows[r + 1][c + 1], rows[r + 1][c]]
            ids = [ix[r][c], ix[r][c + 1], ix[r + 1][c + 1], ix[r + 1][c]]
            cen = sum(pts, Vector()) / 4.0
            if newell_normal(pts).dot(cen - C) < 0:
                ids.reverse()
            b.f(ids, "SharkBlue")


def build_eye(b, s, az_deg=EYE_AZ, z=EYE_Z):
    hw = head_w
    az = s * math.radians(az_deg)
    E0 = head_xy(z, az, 0.0)
    nsurf = head_n(z, az)
    w = (nsurf + Vector((s * 0.06, 0.92, 0.02))).normalized()
    up = Vector((0, 0, 1))
    v = (up - w * up.dot(w)).normalized()
    u = v.cross(w).normalized()
    L_ax = u * s          # toward the nose
    S_ax = v              # up
    W_ax = w              # gaze direction

    RL, RS, RW = 0.0365, 0.0285, 0.0215
    C = E0 + w * 0.0020
    # glossy bead
    _frame_ellipsoid(b, C, L_ax, S_ax, W_ax, (RL, RS, RW), "EyeDark", hw, n=72, m=40)
    # iris + pupil (slightly proud of the bead, like a cornea bulge)
    _frame_ellipsoid(b, C + W_ax * 0.0125, L_ax, S_ax, W_ax, (0.0152, 0.0144, 0.0096),
                     "EyeIris", hw, n=56, m=26)
    _frame_ellipsoid(b, C + W_ax * 0.0160, L_ax, S_ax, W_ax, (0.0080, 0.0074, 0.0076),
                     "EyeDark", hw, n=44, m=20)
    # catchlights sitting on the cornea
    g1 = C + L_ax * (RL * 0.30) + S_ax * (RS * 0.36) + W_ax * (RW + 0.0026)
    _frame_ellipsoid(b, g1, L_ax, S_ax, W_ax, (0.0046, 0.0040, 0.0021),
                     "EyeGlint", hw, n=28, m=14)
    g2 = C + L_ax * (RL * -0.28) + S_ax * (RS * -0.24) + W_ax * (RW + 0.0022)
    _frame_ellipsoid(b, g2, L_ax, S_ax, W_ax, (0.0022, 0.0019, 0.0012),
                     "EyeGlint", hw, n=22, m=10)
    # fitted hooded lids
    _build_lid(b, C, L_ax, S_ax, W_ax, RL, RS, RW, upper=True)
    _build_lid(b, C, L_ax, S_ax, W_ax, RL, RS, RW, upper=False)


# ============================================================================
# nostrils: slanted recessed slits with raised rims
# ============================================================================
def build_nostril(b, s):
    """High-resolution nostril patch replacing a block of coarse shell faces:
    flare mound, raised rim, deep dark slanted oval cavity, continuous shell UVs."""
    c0, c1, r0, r1 = _nostril_cell(s)
    az_lo = -math.pi + math.tau * (c0 - 1) / N_COL
    az_hi = -math.pi + math.tau * (c1 + 1) / N_COL
    zs = []
    for j in (c0 - 1, (c0 + c1) // 2, c1 + 1):
        azj = -math.pi + math.tau * j / N_COL
        zs.append(_blue_row_z(r0, azj))
        zs.append(_blue_row_z(r1, azj))
    z_lo = min(zs) - 0.0022
    z_hi = max(zs) + 0.0022
    nu, nv = 65, 37
    azs = [az_lo + (az_hi - az_lo) * (i / (nu - 1.0)) for i in range(nu)]
    rows = []
    for iv in range(nv):
        z = z_lo + (z_hi - z_lo) * (iv / (nv - 1.0))
        rows.append([head_xy(z, az, _nostril_off(z, az, s)) for az in azs])

    def mat_fn(r, c):
        zc = 0.25 * (rows[r][c].z + rows[r + 1][c].z + rows[r + 1][c + 1].z + rows[r][c + 1].z)
        ac = 0.5 * (azs[c] + azs[c + 1])
        return "SharkDark" if _nostril_rho(zc, ac, s) < 0.92 else "SharkBlue"

    _grid_faces(b, rows, mat_fn, head_geo_w, _axis_ref, uv_fn=_shell_uv(rows, azs))


# ============================================================================
# mouth: lip rolls, dark cavity, gums, tongue and interlocking fangs
# ============================================================================
def _mouth_profile(az):
    a = abs(az)
    zm = mouth_zm(a)
    hp, hm = mouth_hp(a), mouth_hm(a)
    gt = min(0.0085, hp * 0.55)
    gb = min(0.0085, hm * 0.55)
    ms = _m_shape(a)
    k = ms ** 0.55               # cavity depth pinches to zero at the mouth corners
    lip = 0.22 + 0.78 * ms ** 0.75    # outer lip rolls flatten into the face at the corners
    bulge = 0.25 + 0.75 * ms ** 0.60
    prof = [
        (hp + 0.032 * lip, 0.0003 * bulge + 0.0002),
        (hp + 0.019 * lip, 0.0014 * bulge),
        (hp + 0.010 * lip, 0.0038 * bulge),
        (hp + 0.002, 0.0024 * bulge),
        (hp - 0.001, -0.0060 * k),
        (hp - 0.002, -0.0185 * k),
        (hp - gt, -0.0245 * k),
        (-hm + gb, -0.0245 * k),
        (-hm + 0.002, -0.0185 * k),
        (-hm - 0.001, -0.0060 * k),
        (-hm - 0.002, 0.0024 * bulge),
        (-hm - 0.010 * lip, 0.0036 * bulge),
        (-hm - 0.019 * lip, 0.0013 * bulge),
        (-hm - 0.032 * lip, 0.0003 * bulge + 0.0002),
    ]
    return [head_xy(zm + dz, az, off) for (dz, off) in prof]


MOUTH_BANDS = ["SharkWhite", "SharkWhite", "SharkWhite", "SharkWhite",
               "MouthDark", "Gum", "MouthDark", "Gum", "MouthDark",
               "SharkWhite", "SharkWhite", "SharkWhite", "SharkWhite"]


def _build_tooth(b, root, axis, u_dir, length, half_w, curve, wfn):
    """Curved fang from root to tip; ring CCW around axis (root -> tip)."""
    axis = axis.normalized()
    v_dir = axis.cross(u_dir).normalized()
    u_dir = v_dir.cross(axis).normalized()
    # ensure u x v = axis
    if u_dir.cross(v_dir).dot(axis) < 0:
        v_dir = -v_dir
    steps = [0.0, 0.10, 0.22, 0.36, 0.50, 0.64, 0.76, 0.86, 0.93, 0.975, 1.0]
    taper = [1.00, 0.99, 0.95, 0.87, 0.76, 0.63, 0.50, 0.37, 0.24, 0.11, 0.0]
    n = 16
    rings = []
    for k, t in enumerate(steps):
        c = root + axis * (length * t) + curve * (math.sin(math.pi * t) ** 1.0)
        w = half_w * taper[k]
        if k == len(steps) - 1:
            w = max(0.0004, half_w * 0.04)
        ring = []
        for j in range(n):
            a = j / n * math.tau
            ring.append(c + u_dir * (math.cos(a) * w * 0.62) + v_dir * (math.sin(a) * w))
        rings.append(ring)
    b.add_loft(rings, "Tooth", wfn, cap_start=True, cap_end=True)


def build_mouth(b):
    hw = head_geo_w
    nseg = 152
    azs = [-MOUTH_AMAX + 2.0 * MOUTH_AMAX * (0.5 - 0.5 * math.cos(math.pi * i / nseg))
           for i in range(nseg + 1)]
    cols = [_mouth_profile(az) for az in azs]
    rows = [[cols[i][k] for i in range(nseg + 1)] for k in range(14)]
    trough_grid(b, rows, lambda r, c: MOUTH_BANDS[r], hw, _axis_ref)

    # ---- fangs -------------------------------------------------------------
    rnd = random.Random(23)

    def upper_root(az_c):
        a = abs(az_c)
        zm = mouth_zm(a)
        hp = mouth_hp(a)
        z = zm + hp - min(0.0085, hp * 0.55) * 0.62
        return head_xy(z, az_c, -0.0215), z

    def lower_root(az_c):
        a = abs(az_c)
        zm = mouth_zm(a)
        hm = mouth_hm(a)
        z = zm - hm + min(0.0085, hm * 0.55) * 0.62
        return head_xy(z, az_c, -0.0255), z

    def add_row(upper, fracs, seed_side):
        roots = []
        for s in (1.0, -1.0):
            for f in fracs:
                az_c = s * f * MOUTH_AMAX
                a = abs(az_c)
                if mouth_hp(a) + mouth_hm(a) < 0.009:
                    continue
                root, zr = upper_root(az_c) if upper else lower_root(az_c)
                roots.append((az_c, root))
        # spacing between neighbours along the mouth line
        roots.sort(key=lambda t: t[0])
        ws = []
        for i, (az_c, rt) in enumerate(roots):
            prev = roots[i - 1][1] if i > 0 else None
            nxt = roots[i + 1][1] if i + 1 < len(roots) else None
            ds = []
            if prev is not None:
                ds.append((rt - prev).length)
            if nxt is not None:
                ds.append((nxt - rt).length)
            spacing = min(ds) if ds else 0.02
            ws.append(max(0.006, min(0.018, 0.44 * spacing)))
        for (az_c, rt), half_w in zip(roots, ws):
            t = abs(az_c) / MOUTH_AMAX
            big = 0.74 + 0.36 * math.exp(-(t / 0.42) ** 2)
            base_len = (0.031 if upper else 0.026) * big
            length = base_len * rnd.uniform(0.86, 1.10)
            a = abs(az_c)
            # keep corner fangs short enough to stay inside the shrinking mouth opening
            length = min(length, (mouth_hp(a) + mouth_hm(a)) * (0.70 if upper else 0.64))
            zm = mouth_zm(a)
            out = Vector((rt.x, rt.y - smooth_table(T_YM, zm), 0.0))
            out = out.normalized() if out.length > 1e-6 else Vector((0, 1, 0))
            if upper:
                axis = Vector((0.0, 0.0, -1.0)) - out * 0.10
                curve = out * 0.0035 + Vector((0, 0, 0.0020))
            else:
                axis = Vector((0.0, 0.0, 1.0)) - out * 0.08
                curve = out * 0.0030 - Vector((0, 0, 0.0015))
            _build_tooth(b, rt, axis, out, length, half_w, curve, hw)

    add_row(True, [0.05, 0.17, 0.29, 0.41, 0.53, 0.65, 0.77, 0.885], 0)
    add_row(False, [0.11, 0.23, 0.35, 0.47, 0.59, 0.71, 0.83, 0.94], 1)

    # ---- tongue: superellipse pad with a median groove ---------------------
    cx, cy, cz = 0.0, 0.212, 1.660
    rx, ry, rz = 0.080, 0.074, 0.0125
    n, m = 56, 26
    rings = []
    for i in range(1, m):
        lat = -math.pi / 2 + i * math.pi / m
        cw, cr = math.sin(lat), math.cos(lat)
        ring = []
        for j in range(n):
            a = j / n * math.tau
            sx, sy = super_xy(math.cos(a), math.sin(a), 2.05)
            x = cx + cr * sx * rx
            y = cy + cr * sy * ry
            z = cz + cw * rz
            top = max(0.0, cw)
            gro = math.exp(-(x / 0.013) ** 2) * smoothstep(0.0, 0.30, top) * (0.40 + 0.60 * smoothstep(-0.4, 0.6, sy))
            z -= 0.0044 * gro
            z += 0.0011 * math.exp(-((abs(x) - 0.040) / 0.014) ** 2) * smoothstep(0.1, 0.5, top) \
                * max(0.0, 1.0 - abs(y - cy) / (ry * 0.9))
            ring.append(Vector((x, y, z)))
        rings.append(ring)
    b.add_loft(rings, "Gum", hw, cap_start=True, cap_end=True)


# ============================================================================
# gills: carved curved slits with raised lips on the blue cheek
# ============================================================================
def build_gills(b, s):
    hw = head_geo_w
    wvals = [-1.0, -0.88, -0.70, -0.48, -0.24, 0.0, 0.24, 0.48, 0.70, 0.88, 1.0]
    offs = [0.0026, 0.0016, 0.0000, -0.0044, -0.0090, -0.0112, -0.0090, -0.0044, 0.0000, 0.0016, 0.0026]
    mats = ["SharkBlue", "SharkBlue", "SharkDark", "SharkDark", "SharkDark",
            "SharkDark", "SharkDark", "SharkDark", "SharkBlue", "SharkBlue"]
    for k in range(5):
        az_c = math.radians(103.5 + k * 4.7) * s
        L = 0.082 - k * 0.005
        zc = 1.744 - k * 0.0025
        nst = 40
        rows = [[] for _ in range(11)]
        for i in range(nst + 1):
            t = -1.0 + 2.0 * i / nst
            bow = 1.0 - t * t
            tap = max(0.0, 1.0 - t * t) ** 0.35
            az_m = az_c + s * math.radians(5.0) * bow
            z_m = zc + L * t
            wid = math.radians(1.95) * (0.16 + 0.84 * max(0.0, 1.0 - t * t) ** 0.5)
            for r, w in enumerate(wvals):
                az = az_m + s * w * wid
                rows[r].append(head_xy(z_m + 0.0025 * w * tap, az, offs[r] * (0.20 + 0.80 * tap), carve=False))
        trough_grid(b, rows, lambda r, c: mats[r], hw, _axis_ref)


# ============================================================================
# battle scars: thin raised slashes across the right cheek / snout side
# ============================================================================
def build_scars(b):
    hw = head_geo_w
    paths = [
        [(1.724, 62.0), (1.717, 68.0), (1.709, 74.0)],
        [(1.706, 65.0), (1.699, 71.0), (1.691, 77.0)],
        [(1.689, 68.0), (1.682, 74.0), (1.674, 80.0)],
        [(1.737, 60.5), (1.733, 63.5), (1.729, 66.5)],
        [(1.671, 77.5), (1.668, 80.5), (1.664, 83.5)],
    ]
    for k, pts in enumerate(paths):
        guide = [Vector((z, math.radians(a), 0.0)) for z, a in pts]
        dense = catmull(guide, 6)
        ncol = 32
        nrow = 7
        roffs = (0.0002, 0.0008, 0.0013, 0.0015, 0.0013, 0.0008, 0.0002)
        rows = [[] for _ in range(nrow)]
        for i in range(ncol):
            f = i / (ncol - 1) * (len(dense) - 1)
            q = min(len(dense) - 2, int(f))
            p = dense[q].lerp(dense[q + 1], f - q)
            z, az = p.x, p.y
            taper = max(0.0, math.sin(math.pi * i / (ncol - 1))) ** 0.55
            wdt = 0.0034 * (0.12 + 0.88 * taper)
            for r in range(nrow):
                dr = -1.0 + 2.0 * r / (nrow - 1)
                rows[r].append(head_xy(z + dr * wdt, az, roffs[r] * taper))
        trough_grid(b, rows, "Scar", hw, _axis_ref)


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
    build_scars(b)

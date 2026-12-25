"""Streetwear shark body: oversized black hoodie with hood-down cowl, drawstrings,
kangaroo pocket, crown-R chest + back prints, blue shark mitt hands, baggy washed
cargo pants with cargo + back pockets, and giant chunky low-top sneakers."""
import math
from mathutils import Vector, Matrix, Euler
from rig import (Builder, super_ring, super_xy, loft_along, catmull, smooth_table, sample_cols,
                 w_norm, smoothstep, add_rows, torso_w, hood_w, sleeve_w, hand_w,
                 pants_w, chest_w, head_w)


class PartCollector:
    def __init__(self, mat_names):
        self.mat_names = mat_names
        self.builders = {}

    def b(self, name):
        if name not in self.builders:
            self.builders[name] = Builder(name, self.mat_names)
        return self.builders[name]


# ============================================================================
# torso / hoodie
# ============================================================================
TORSO_EXP = 2.35
TORSO = [
    # z, rx, ry, cy
    (0.900, 0.258, 0.178, 0.000),
    (0.914, 0.267, 0.184, 0.000),
    (0.935, 0.275, 0.190, 0.002),
    (0.965, 0.282, 0.196, 0.004),
    (1.000, 0.288, 0.200, 0.006),
    (1.040, 0.294, 0.204, 0.007),
    (1.085, 0.299, 0.207, 0.008),
    (1.130, 0.303, 0.207, 0.009),
    (1.175, 0.306, 0.206, 0.010),
    (1.220, 0.305, 0.204, 0.010),
    (1.262, 0.299, 0.200, 0.010),
    (1.300, 0.289, 0.195, 0.009),
    (1.338, 0.276, 0.189, 0.008),
    (1.375, 0.258, 0.182, 0.006),
    (1.410, 0.236, 0.172, 0.003),
    (1.442, 0.208, 0.160, 0.001),
    (1.470, 0.180, 0.146, 0.000),
    (1.495, 0.150, 0.128, 0.000),
    (1.515, 0.118, 0.108, 0.000),
    (1.528, 0.100, 0.094, 0.000),
]


def torso_at(z):
    rx, ry, cy = sample_cols(TORSO, z)
    return max(0.02, rx), max(0.02, ry), cy


def torso_front_y(x, z):
    rx, ry, cy = torso_at(z)
    q = min(0.999, abs(x) / rx)
    return cy + ry * (1.0 - q ** TORSO_EXP) ** (1.0 / TORSO_EXP)


def torso_back_y(x, z):
    rx, ry, cy = torso_at(z)
    q = min(0.999, abs(x) / rx)
    return cy - ry * (1.0 - q ** TORSO_EXP) ** (1.0 / TORSO_EXP)


# hood-down cowl draped behind the neck and over the upper back
COWL_EXP = 2.30
COWL = [
    # z, rx, ry, cy
    (1.372, 0.030, 0.048, -0.092),
    (1.386, 0.078, 0.092, -0.082),
    (1.406, 0.155, 0.142, -0.068),
    (1.434, 0.238, 0.186, -0.054),
    (1.470, 0.290, 0.206, -0.060),
    (1.510, 0.314, 0.212, -0.076),
    (1.556, 0.318, 0.206, -0.092),
    (1.588, 0.302, 0.192, -0.100),
    (1.610, 0.284, 0.176, -0.110),
    (1.622, 0.240, 0.150, -0.108),
    (1.624, 0.165, 0.108, -0.096),
]

# rolled hood rim flowing around the neck: low across the collar bones, high behind the head
RIM_R = [(0, 0.190), (30, 0.212), (60, 0.258), (90, 0.294), (120, 0.290), (150, 0.268), (180, 0.252)]
RIM_Y = [(0, 0.132), (30, 0.122), (60, 0.068), (90, -0.045), (120, -0.166), (150, -0.238), (180, -0.262)]
RIM_Z = [(0, 1.455), (20, 1.478), (40, 1.535), (60, 1.586), (80, 1.602), (100, 1.608), (120, 1.608), (150, 1.600), (180, 1.596)]
RIM_T = [(0, 0.040), (45, 0.044), (90, 0.048), (135, 0.045), (180, 0.040)]


def _add_emblem(b, front, xc, zc, w, h, off, nu=14, nv=14):
    rows, uvs = [], []
    for iv in range(nv + 1):
        v = iv / nv
        z = zc - h / 2 + h * v
        row, urow = [], []
        for iu in range(nu + 1):
            u = iu / nu
            if front:
                x = xc + w / 2 - w * u          # u=0 at viewer's left (+X)
                y = torso_front_y(x, z) + off
            else:
                x = xc - w / 2 + w * u          # u=0 at viewer's left behind the figure (-X)
                y = torso_back_y(x, z) - off
            row.append(Vector((x, y, z)))
            urow.append((u, v))
        rows.append(row)
        uvs.append(urow)
    idx = [[b.v(rows[iv][iu], torso_w(rows[iv][iu])) for iu in range(nu + 1)] for iv in range(nv + 1)]
    want = 1.0 if front else -1.0
    for iv in range(nv):
        for iu in range(nu):
            p00, p10, p01 = rows[iv][iu], rows[iv][iu + 1], rows[iv + 1][iu]
            n = (p10 - p00).cross(p01 - p00)
            if n.y * want >= 0:
                ids = [idx[iv][iu], idx[iv][iu + 1], idx[iv + 1][iu + 1], idx[iv + 1][iu]]
                uv = [uvs[iv][iu], uvs[iv][iu + 1], uvs[iv + 1][iu + 1], uvs[iv + 1][iu]]
            else:
                ids = [idx[iv][iu], idx[iv + 1][iu], idx[iv + 1][iu + 1], idx[iv][iu + 1]]
                uv = [uvs[iv][iu], uvs[iv + 1][iu], uvs[iv + 1][iu + 1], uvs[iv][iu + 1]]
            b.f(ids, "Emblem", uvs=uv)


def build_torso(pc):
    b = pc.b("Rompi_Body")
    n = 44

    # ---- hoodie shell
    rings = [super_ring((0, cy, z), rx, ry, n, TORSO_EXP) for z, rx, ry, cy in TORSO]
    b.add_loft(rings, "Hoodie", torso_w, cap_start=True, cap_end=True)

    # ---- ribbed hem band
    hem = [
        (0.886, 0.250, 0.172, 0.000),
        (0.891, 0.266, 0.184, 0.000),
        (0.903, 0.275, 0.190, 0.000),
        (0.922, 0.280, 0.194, 0.001),
        (0.946, 0.280, 0.194, 0.002),
        (0.966, 0.270, 0.186, 0.003),
    ]
    rings = [super_ring((0, cy, z), rx, ry, n, TORSO_EXP) for z, rx, ry, cy in hem]
    b.add_loft(rings, "HoodieRib", torso_w, cap_start=True, cap_end=True)

    # ---- kangaroo pocket (pillow patch with slanted side openings)
    pz = [0.900, 0.916, 0.938, 0.966, 0.994, 1.020, 1.034]
    pw = [(0.900, 0.208), (0.916, 0.207), (0.938, 0.200), (0.966, 0.182),
          (0.994, 0.152), (1.020, 0.124), (1.034, 0.112)]
    poff = [(0.900, 0.004), (0.916, 0.022), (0.938, 0.028), (0.966, 0.028),
            (0.994, 0.024), (1.020, 0.014), (1.034, 0.003)]
    cols = 25
    rows = []
    for z in pz:
        w = smooth_table(pw, z)
        o0 = smooth_table(poff, z)
        row = []
        for j in range(cols):
            u = -1.0 + 2.0 * j / (cols - 1)
            x = u * w
            edge = max(0.0, 1.0 - abs(u) ** 3.0) ** 0.42 if abs(u) < 0.999 else 0.0
            off = 0.002 + (o0 - 0.002) * edge
            row.append(Vector((x, torso_front_y(x, z) + off, z)))
        rows.append(row)
    add_rows(b, rows, "Hoodie", torso_w, inside=lambda c: Vector((0, 0, c.z)))

    # ---- drawstrings + aglets
    for sx in (-1.0, 1.0):
        pts = []
        for z in (1.498, 1.478, 1.448, 1.410, 1.368, 1.322, 1.276, 1.232, 1.192, 1.168):
            xx = sx * (0.092 - 0.008 * (1.498 - z) / 0.33)
            zz = min(z, 1.500)
            pts.append(Vector((xx, torso_front_y(xx, zz) + 0.024, z)))
        path = catmull(pts, 5)
        rad = [0.0105] * len(path)
        rings = loft_along(path, rad, rad, n=10, exp=2.0)
        b.add_loft(rings, "Cord", torso_w, cap_start=True, cap_end=True)
        end = pts[-1]
        apts = [Vector((end.x, end.y, 1.186)), Vector((end.x, end.y, 1.156)),
                Vector((end.x, end.y, 1.136)), Vector((end.x, end.y, 1.126))]
        ar = [0.0125, 0.0138, 0.0134, 0.0105]
        rings = loft_along(apts, ar, ar, n=10, exp=2.0)
        b.add_loft(rings, "Aglet", torso_w, cap_start=True, cap_end=True)
        # little knot where the cord leaves the eyelet
        b.add_ellipsoid((end.x, end.y + 0.001, 1.190), (0.0135, 0.0135, 0.010), "Cord", torso_w, n=10, m=6)

    # ---- crown-R prints
    _add_emblem(b, True, -0.180, 1.252, 0.158, 0.190, 0.012)
    _add_emblem(b, False, 0.0, 1.252, 0.300, 0.345, 0.012, nu=18, nv=18)

    # ---- hood cowl (draped pouch behind neck, V point on the upper back)
    rings = [super_ring((0, cy, z), rx, ry, n, COWL_EXP) for z, rx, ry, cy in COWL]
    b.add_loft(rings, "Hoodie", hood_w, cap_start=True, cap_end=True)

    # ---- draped hood point: puffy V-shaped tail hanging down the upper back
    hz_rows = [(1.548, 0.150), (1.528, 0.146), (1.508, 0.134), (1.488, 0.114),
               (1.470, 0.090), (1.456, 0.062), (1.446, 0.034), (1.440, 0.006)]
    hn = 25
    hrows = []
    for z, hwid in hz_rows:
        tz = (1.548 - z) / (1.548 - 1.440)
        rx_c, ry_c, cy_c = sample_cols(COWL, z)
        row = []
        for j in range(hn):
            u = -1.0 + 2.0 * j / (hn - 1)
            x = u * hwid
            q = min(0.999, abs(x) / rx_c)
            ybase = cy_c - ry_c * (1.0 - q ** COWL_EXP) ** (1.0 / COWL_EXP)
            edge = (max(0.0, 1.0 - abs(u) ** 2.4)) ** 0.55
            bulge = 0.006 + 0.022 * edge * (0.35 + 0.65 * tz)
            row.append(Vector((x, ybase - bulge, z)))
        hrows.append(row)
    add_rows(b, hrows, "Hoodie", hood_w, inside=lambda c: Vector((0, -0.05, c.z)))

    # ---- rolled hood rim
    ns, m = 52, 10
    centers = []
    for i in range(ns):
        ph = i / ns * math.tau
        pe = ph if ph <= math.pi else math.tau - ph
        deg = math.degrees(pe)
        rr = smooth_table(RIM_R, deg)
        centers.append(Vector((rr * math.sin(ph), smooth_table(RIM_Y, deg), smooth_table(RIM_Z, deg))))
    rings = []
    for i in range(ns):
        c = centers[i]
        t = (centers[(i + 1) % ns] - centers[(i - 1) % ns]).normalized()
        u = Vector((c.x, c.y + 0.045, 0.0))
        u = u.normalized() if u.length > 1e-5 else Vector((0, 1, 0))
        v = t.cross(u).normalized()
        ph = i / ns * math.tau
        pe = ph if ph <= math.pi else math.tau - ph
        r = smooth_table(RIM_T, math.degrees(pe))
        ring = []
        for j in range(m):
            a = j / m * math.tau
            ring.append(c + u * (r * math.cos(a)) + v * (r * 0.86 * math.sin(a)))
        rings.append(ring)
    add_rows(b, rings, "Hoodie", hood_w, wrap_cols=True, wrap_rows=True,
             inside=lambda p: Vector((0, -0.045, p.z)))


# ============================================================================
# arms: oversized hoodie sleeves, ribbed cuffs, blue shark mitt hands
# ============================================================================
ARM = [
    # t, x, y, z, rx, ry
    (-0.10, 0.222, 0.004, 1.436, 0.078, 0.086),
    (0.00, 0.269, 0.004, 1.375, 0.105, 0.114),
    (0.12, 0.300, 0.008, 1.310, 0.108, 0.115),
    (0.26, 0.326, 0.012, 1.240, 0.110, 0.115),
    (0.40, 0.352, 0.016, 1.160, 0.113, 0.117),
    (0.54, 0.374, 0.020, 1.090, 0.112, 0.115),
    (0.68, 0.392, 0.024, 1.030, 0.105, 0.107),
    (0.80, 0.406, 0.027, 0.985, 0.097, 0.096),
    (0.89, 0.412, 0.028, 0.955, 0.078, 0.080),
    (0.95, 0.413, 0.028, 0.936, 0.062, 0.064),
    (1.00, 0.413, 0.027, 0.922, 0.054, 0.058),
]
CUFF = [
    (0.946, 0.415, 0.028, 0.060, 0.063),
    (0.936, 0.416, 0.028, 0.066, 0.069),
    (0.905, 0.415, 0.027, 0.067, 0.070),
    (0.884, 0.414, 0.026, 0.062, 0.065),
    (0.874, 0.414, 0.026, 0.052, 0.055),
]
HAND_T = [
    # z, x, y, rx, ry
    (0.902, 0.415, 0.027, 0.046, 0.050),
    (0.880, 0.414, 0.028, 0.048, 0.052),
    (0.852, 0.410, 0.030, 0.048, 0.050),
    (0.822, 0.404, 0.032, 0.045, 0.046),
    (0.792, 0.398, 0.032, 0.040, 0.040),
    (0.764, 0.395, 0.030, 0.033, 0.032),
    (0.740, 0.392, 0.027, 0.023, 0.022),
    (0.722, 0.391, 0.024, 0.013, 0.012),
    (0.710, 0.390, 0.022, 0.005, 0.005),
]


def _arm_ts():
    ts = []
    for i in range(len(ARM) - 1):
        t0, t1 = ARM[i][0], ARM[i + 1][0]
        for k in range(2):
            ts.append(t0 + (t1 - t0) * k / 2.0)
    ts.append(ARM[-1][0])
    return ts


_ARM_TZ = sorted([(r[3], r[0]) for r in ARM])


def arm_t(z):
    return smooth_table(_ARM_TZ, z)


def sleeve_pose_w(suf):
    base = sleeve_w(suf)
    return lambda p, _=None: base(p, arm_t(p[2]))


def build_arm(pc, s, suf):
    b = pc.b("Rompi_Body")
    n = 26
    rows = []
    for t in _arm_ts():
        x, y, z, rx, ry = sample_cols(ARM, t)
        # soft fabric folds creeping along the forearm
        fold = 1.0 + 0.028 * math.sin((t - 0.30) * 44.0) * smoothstep(0.28, 0.45, t) * (1.0 - smoothstep(0.86, 0.97, t))
        rows.append(super_ring((s * x, y, z), rx * fold, ry * fold, n, 2.15))
    add_rows(b, rows, "Hoodie", sleeve_pose_w(suf), wrap_cols=True, inside=lambda p: Vector((0.0, 0.0, p.z)))

    rings = [super_ring((s * x, y, z), rx, ry, n, 2.15) for (z, x, y, rx, ry) in CUFF]
    b.add_loft(rings, "HoodieRib", sleeve_w(suf), ring_params=[0.95, 0.965, 0.99, 1.01, 1.03],
               cap_start=True, cap_end=True)

    # blue shark-skin mitt hand
    rings = [super_ring((s * x, y, z), rx, ry, 18, 2.05) for (z, x, y, rx, ry) in HAND_T]
    b.add_loft(rings, "SharkBlue", hand_w(suf), cap_start=True, cap_end=True)
    # thumb lobe on the inner-front edge
    b.add_ellipsoid((s * 0.370, 0.058, 0.812), (0.021, 0.026, 0.050), "SharkBlue", hand_w(suf),
                    rot=(0.14, s * 0.24, 0.0), n=14, m=8)


# ============================================================================
# pants: pelvis + baggy cargo legs + pockets
# ============================================================================
PELVIS_EXP = 2.30
PELVIS = [
    # z, rx, ry, cy
    (0.562, 0.110, 0.086, 0.000),
    (0.590, 0.166, 0.118, 0.002),
    (0.625, 0.204, 0.140, 0.004),
    (0.665, 0.228, 0.156, 0.006),
    (0.710, 0.244, 0.168, 0.008),
    (0.755, 0.254, 0.176, 0.008),
    (0.800, 0.258, 0.178, 0.006),
    (0.845, 0.258, 0.178, 0.004),
    (0.890, 0.256, 0.178, 0.002),
    (0.935, 0.250, 0.174, 0.000),
    (0.975, 0.244, 0.170, 0.000),
]
LEG = [
    # z, cx, cy, rx, ry
    (0.286, 0.189, 0.002, 0.112, 0.122),
    (0.292, 0.189, 0.002, 0.130, 0.142),
    (0.302, 0.189, 0.002, 0.144, 0.156),
    (0.322, 0.187, 0.004, 0.151, 0.164),
    (0.355, 0.184, 0.006, 0.152, 0.166),
    (0.395, 0.180, 0.010, 0.148, 0.164),
    (0.440, 0.176, 0.012, 0.142, 0.160),
    (0.490, 0.172, 0.012, 0.136, 0.155),
    (0.545, 0.168, 0.010, 0.130, 0.150),
    (0.600, 0.164, 0.008, 0.124, 0.146),
    (0.660, 0.160, 0.006, 0.122, 0.146),
    (0.720, 0.156, 0.005, 0.126, 0.150),
    (0.780, 0.152, 0.004, 0.130, 0.154),
    (0.840, 0.146, 0.004, 0.128, 0.152),
    (0.885, 0.140, 0.004, 0.122, 0.146),
]


def leg_at(z):
    cx, cy, rx, ry = sample_cols(LEG, z)
    return cx, cy, max(0.02, rx), max(0.02, ry)


def pelvis_at(z):
    rx, ry, cy = sample_cols(PELVIS, z)
    return max(0.02, rx), max(0.02, ry), cy


def pelvis_w(p, _=None):
    x, z = p[0], p[2]
    hip = smoothstep(0.52, 0.80, z)
    r = smoothstep(-0.07, 0.07, x)
    le = 1.0 - hip
    return w_norm({"Hips": hip + 1e-4, "Thigh.R": le * r, "Thigh.L": le * (1.0 - r)})


def leg_weight(suf):
    base = pants_w(suf)

    def f(p, _=None):
        t = max(0.0, min(1.0, (0.86 - p[2]) / 0.71))
        return base(p, t)
    return f


def _leg_surface(s, suf, z, a, off=0.0):
    cx, cy, rx, ry = leg_at(z)
    sx_, sy_ = super_xy(math.cos(a), math.sin(a), 2.3)
    return Vector((s * (cx + (rx + off) * sx_), cy + (ry + off) * sy_, z))


def _build_cargo_pocket(b, s, suf):
    wfn = leg_weight(suf)
    a0 = 0.06

    def inside(c):
        cx, cy, _, _ = leg_at(c.z)
        return Vector((s * cx, cy, c.z))

    # pocket body
    zrows = [0.428, 0.436, 0.452, 0.496, 0.548, 0.600, 0.640, 0.650]
    aws = [0.470, 0.520, 0.548, 0.560, 0.560, 0.560, 0.560, 0.560]
    offs = [0.002, 0.014, 0.024, 0.030, 0.031, 0.029, 0.022, 0.002]
    cols = 15
    rows = []
    for z, aw, o0 in zip(zrows, aws, offs):
        row = []
        for j in range(cols):
            u = -1.0 + 2.0 * j / (cols - 1)
            edge = max(0.0, 1.0 - abs(u) ** 3.2) ** 0.45 if abs(u) < 0.999 else 0.0
            row.append(_leg_surface(s, suf, z, a0 + u * aw, o0 * edge))
        rows.append(row)
    add_rows(b, rows, "Denim", wfn, inside=inside)

    # flap overhanging the top
    fz = [0.592, 0.596, 0.602, 0.616, 0.636, 0.658, 0.670]
    faw = [0.530, 0.572, 0.588, 0.592, 0.592, 0.590, 0.560]
    foff = [0.010, 0.032, 0.042, 0.044, 0.042, 0.034, 0.004]
    rows = []
    for z, aw, o0 in zip(fz, faw, foff):
        row = []
        for j in range(cols):
            u = -1.0 + 2.0 * j / (cols - 1)
            edge = max(0.0, 1.0 - abs(u) ** 3.2) ** 0.42 if abs(u) < 0.999 else 0.0
            row.append(_leg_surface(s, suf, z, a0 + u * aw, o0 * (0.25 + 0.75 * edge)))
        rows.append(row)
    add_rows(b, rows, "Denim", wfn, inside=inside)
    # snap button on the flap
    pb = _leg_surface(s, suf, 0.622, a0, 0.052)
    b.add_ellipsoid((pb.x, pb.y, pb.z), (0.011, 0.011, 0.011), "DenimDark", wfn, n=10, m=6)


def _build_back_pocket(b, s):
    wfn = pelvis_w
    ac = -1.08

    def inside(c):
        _, _, cy = pelvis_at(c.z)
        return Vector((0.0, cy, c.z))

    zrows = [0.690, 0.700, 0.722, 0.750, 0.778, 0.798, 0.806]
    aws = [0.300, 0.360, 0.410, 0.430, 0.430, 0.420, 0.390]
    offs = [0.002, 0.008, 0.011, 0.012, 0.012, 0.009, 0.002]
    cols = 13
    rows = []
    for z, aw, o0 in zip(zrows, aws, offs):
        rx, ry, cy = pelvis_at(z)
        row = []
        for j in range(cols):
            u = -1.0 + 2.0 * j / (cols - 1)
            a = ac + u * aw - 0.06      # tilt the patch pocket slightly
            edge = max(0.0, 1.0 - abs(u) ** 3.0) ** 0.42 if abs(u) < 0.999 else 0.0
            sx_, sy_ = super_xy(math.cos(a), math.sin(a), PELVIS_EXP)
            row.append(Vector((s * (rx + o0 * edge) * sx_, cy + (ry + o0 * edge) * sy_, z)))
        rows.append(row)
    add_rows(b, rows, "Denim", wfn, inside=inside)

    # stitched pocket top hem
    hem_rows = []
    for z, off in ((0.800, 0.010), (0.806, 0.016), (0.812, 0.012), (0.815, 0.004)):
        rx, ry, cy = pelvis_at(z)
        row = []
        for j in range(cols):
            u = -1.0 + 2.0 * j / (cols - 1)
            a = ac + u * 0.415 - 0.06
            sx_, sy_ = super_xy(math.cos(a), math.sin(a), PELVIS_EXP)
            row.append(Vector((s * (rx + off) * sx_, cy + (ry + off) * sy_, z)))
        hem_rows.append(row)
    add_rows(b, hem_rows, "Denim", wfn, inside=inside)


def build_pelvis_and_legs(pc):
    b = pc.b("Rompi_Body")
    n = 40
    rings = [super_ring((0, cy, z), rx, ry, n, PELVIS_EXP) for z, rx, ry, cy in PELVIS]
    b.add_loft(rings, "Denim", pelvis_w, cap_start=True, cap_end=True)

    for s, suf in ((1, "R"), (-1, "L")):
        wfn = leg_weight(suf)
        zs = [z for (z, *_r) in LEG]
        # dense rows with stacking ripples toward the ankle
        rows = []
        z = 0.288
        while z < 0.884:
            cx, cy, rx, ry = leg_at(z)
            ripple = smoothstep(0.50, 0.36, z)
            fold = 1.0 + 0.040 * ripple * math.sin((z - 0.292) / 0.052 * math.tau + 0.6)
            fold2 = 1.0 + 0.026 * ripple * math.sin((z - 0.292) / 0.071 * math.tau + 2.1)
            oy = 0.010 * ripple * math.sin((z - 0.292) / 0.061 * math.tau + 1.2)
            rows.append(super_ring((s * cx, cy + oy, z), rx * fold, ry * fold2, 30, 2.25))
            z += 0.020
        add_rows(b, rows, "Denim", wfn, wrap_cols=True,
                 inside=lambda p, ss=s: Vector((ss * 0.17, 0.0, p.z)))

        _build_cargo_pocket(b, s, suf)
        _build_back_pocket(b, s)


# ============================================================================
# sneakers: giant chunky low-tops
# ============================================================================
SHOE_EXP = 2.55
SHOE_BOT = 0.086
SOLE_W = [
    (-0.172, 0.000), (-0.150, 0.082), (-0.115, 0.124), (-0.055, 0.144),
    (0.010, 0.156), (0.080, 0.165), (0.150, 0.170), (0.215, 0.163),
    (0.262, 0.140), (0.290, 0.102), (0.304, 0.052), (0.308, 0.000),
]
UPPER = [
    # y, w, ztop
    (-0.162, 0.030, 0.140),
    (-0.156, 0.074, 0.172),
    (-0.138, 0.106, 0.198),
    (-0.108, 0.126, 0.214),
    (-0.068, 0.139, 0.223),
    (-0.028, 0.149, 0.220),
    (0.020, 0.156, 0.208),
    (0.070, 0.161, 0.190),
    (0.120, 0.163, 0.168),
    (0.170, 0.161, 0.148),
    (0.205, 0.155, 0.137),
    (0.245, 0.141, 0.126),
    (0.280, 0.116, 0.115),
    (0.300, 0.082, 0.106),
    (0.312, 0.046, 0.098),
    (0.317, 0.012, 0.092),
]
SWOOSH = [
    # y, v, half-height in v
    (0.150, 0.365, 0.018),
    (0.118, 0.365, 0.052),
    (0.076, 0.400, 0.082),
    (0.028, 0.470, 0.106),
    (-0.024, 0.552, 0.122),
    (-0.072, 0.620, 0.116),
    (-0.108, 0.650, 0.092),
    (-0.136, 0.622, 0.060),
    (-0.150, 0.560, 0.026),
]


def upper_at(y):
    w, zt = sample_cols(UPPER, y)
    return w, zt


def _run(x, a):
    return math.copysign(abs(x) ** a, x) if x != 0.0 else 0.0


def upper_surf(y, a, zbot=SHOE_BOT, off=0.0):
    """Point on the sneaker upper: y station, ring angle a (0 = top ridge, + toward +x)."""
    w, zt = upper_at(y)
    zc = (zt + zbot) / 2.0
    hz = (zt - zbot) / 2.0
    sxx, syy = super_xy(math.sin(a), math.cos(a), SHOE_EXP)
    return Vector(((w + off) * sxx, y, zc + (hz + off * 0.55) * syy))


def upper_side(y, v, side, off=0.0, zbot=SHOE_BOT):
    """Point at fraction v up the upper on the +x (side=+1) or -x (side=-1) flank."""
    w, zt = upper_at(y)
    w = max(w, 0.02)
    zc = (zt + zbot) / 2.0
    hz = max((zt - zbot) / 2.0, 1e-4)
    z = zbot + (zt - zbot) * v
    syy = max(-1.0, min(1.0, (z - zc) / hz))
    ca = math.copysign(abs(syy) ** (SHOE_EXP / 2.0), syy)
    sa = math.sqrt(max(0.0, 1.0 - ca * ca))
    sxx = abs(sa) ** (2.0 / SHOE_EXP)
    return Vector((side * (w * sxx + off), y, z))


def _upper_zone_mat(y, z, sxn=1.0):
    _, zt = upper_at(y)
    v = (z - SHOE_BOT) / max(1e-4, zt - SHOE_BOT)
    if y > 0.288:
        return "ShoeGrey" if v < 0.20 else "ShoeWhite"      # low toe bumper strip
    if y > 0.205:
        if sxn > 0.40 and v < 0.46:
            return "ShoeGrey"                              # mudguard wraps the flanks only
        return "ShoeWhite"
    if y > 0.160:
        return "ShoeGrey" if v < 0.28 else "ShoeWhite"
    if y < -0.070:
        return "ShoeGrey" if v < 0.92 else "ShoeWhite"      # heel counter
    if y < -0.036:
        return "ShoeGrey" if v < 0.34 else "ShoeWhite"
    return "ShoeGrey" if v < 0.24 else "ShoeWhite"


def build_sneaker(pc, s, suf):
    b = pc.b("Rompi_Body")
    th = -s * math.radians(8.5)
    cs, sn = math.cos(th), math.sin(th)
    ox, oy = s * 0.200, 0.006

    def T(p):
        return Vector((ox + p[0] * cs - p[1] * sn, oy + p[0] * sn + p[1] * cs, p[2]))

    def inv(p):
        dx, dy = p[0] - ox, p[1] - oy
        return Vector((dx * cs + dy * sn, -dx * sn + dy * cs, p[2]))

    sn_b, ft_b, toe_b = f"Shin.{suf}", f"Foot.{suf}", f"Toe.{suf}"

    def W(p, _=None):
        q = inv(p)
        xl, yl, zl = q.x, q.y, q.z
        shin = smoothstep(0.150, 0.238, zl) * 0.70 * (1.0 - smoothstep(0.015, 0.110, yl))
        toe_w = smoothstep(0.105, 0.215, yl) * 0.92 * (1.0 - shin)
        return w_norm({sn_b: shin + 1e-4, ft_b: (1.0 - shin) * (1.0 - toe_w) + 1e-4, toe_b: (1.0 - shin) * toe_w})

    def Wr(p, _=None):
        return W(p, None)

    # ---- sole outlines
    def sole_ring(z, scale, n=40):
        pts = []
        for i in range(n):
            a = i / n * math.tau
            y = 0.068 + 0.240 * math.sin(a)
            w = smooth_table(SOLE_W, y) * scale
            x = w * _run(math.cos(a), 0.72)
            pts.append(T(Vector((x, y, z))))
        return pts

    outsole = [(0.000, 0.930), (0.006, 0.980), (0.016, 1.000), (0.034, 1.000), (0.041, 0.972)]
    b.add_loft([sole_ring(z, sc) for z, sc in outsole], "Rubber", W, cap_start=True, cap_end=True)
    midsole = [(0.038, 1.010), (0.050, 1.036), (0.064, 1.040), (0.078, 1.028), (0.088, 0.998), (0.094, 0.955)]
    b.add_loft([sole_ring(z, sc) for z, sc in midsole], "Midsole", W, cap_start=True, cap_end=True)

    # ---- upper (per-face zone materials)
    n = 40
    rows = []
    for (y, w, zt) in UPPER:
        zc = (zt + SHOE_BOT) / 2.0
        hz = (zt - SHOE_BOT) / 2.0
        ring = []
        for i in range(n):
            a = i / n * math.tau
            sxx, syy = super_xy(math.sin(a), math.cos(a), SHOE_EXP)
            ring.append(T(Vector((w * sxx, y, zc + hz * syy))))
        rows.append(ring)
    idx = [[b.v(rows[r][c], W(rows[r][c])) for c in range(n)] for r in range(len(rows))]

    def mat_for(r, c):
        yc = (UPPER[r][0] + UPPER[r + 1][0]) / 2.0
        a1, a2 = (c + 0.5) / n * math.tau, (c + 1.5) / n * math.tau
        p1 = upper_surf(UPPER[r][0], a1)
        p2 = upper_surf(UPPER[r][0], a2)
        zc = 0.5 * (p1.z + p2.z)
        sxn = (abs(p1.x) + abs(p2.x)) / (2.0 * max(0.02, UPPER[r][1]))
        return _upper_zone_mat(yc, zc, sxn)

    for r in range(len(rows) - 1):
        r2 = r + 1
        for c in range(n):
            c2 = (c + 1) % n
            name = mat_for(r, c)
            b.f([idx[r][c], idx[r][c2], idx[r2][c2], idx[r2][c]], name)
    # heel + toe end caps
    for r, flipc in ((0, True), (len(rows) - 1, False)):
        cen = sum(rows[r], Vector()) / n
        ci = b.v(cen, W(cen))
        for c in range(n):
            c2 = (c + 1) % n
            ids = [ci, idx[r][c2], idx[r][c]] if flipc else [ci, idx[r][c], idx[r][c2]]
            if not flipc:
                ids = [ci, idx[r][c], idx[r][c2]]
            # orientation fixed below by newell check
            pts = [rows[r][c] if i == 0 else None for i in range(0)]
            b.f(ids, "ShoeGrey")
    # (cap faces may be inward on one end; fix by explicit centroid ordering)
    # -> handled by re-winding pass in finish? no: rebuild proper caps
    # remove the last appended cap faces and redo cleanly
    extra = 2 * n
    # NOTE: caps were appended at the end; re-orient using stored face list
    for fi in range(len(b.faces) - extra, len(b.faces)):
        ids = b.faces[fi]
        p0, p1, p2 = b.verts[ids[0]], b.verts[ids[1]], b.verts[ids[2]]
        nrm = (Vector(p1) - Vector(p0)).cross(Vector(p2) - Vector(p0))
        cen = (Vector(p0) + Vector(p1) + Vector(p2)) / 3.0
        end_y = -0.170 if fi < len(b.faces) - n else 0.320
        outward = Vector((cen.x - (ox + (0 if True else 0)), cen.y - (oy + 0), 0.0))
        # compare against local Y direction of the cap plane (heel = -y_local, toe = +y_local)
        dir_local = Vector((sn, cs, 0.0))  # local +Y in world
        sign = -1.0 if fi < len(b.faces) - n else 1.0
        if nrm.dot(dir_local) * sign < 0:
            b.faces[fi] = tuple(reversed(ids))

    # ---- grey toe bumper + heel wrap already handled by zone colours.
    # ---- black swoosh ribbons on both flanks
    ns = 18
    for side in (1.0, -1.0):
        srows = []
        for i in range(ns + 1):
            u = i / ns
            key = u * (len(SWOOSH) - 1)
            yl = smooth_table([(k, r[0]) for k, r in enumerate(SWOOSH)], key)
            vv = smooth_table([(k, r[1]) for k, r in enumerate(SWOOSH)], key)
            hw = smooth_table([(k, r[2]) for k, r in enumerate(SWOOSH)], key)
            lo = T(upper_side(yl, vv - hw, side, 0.0050))
            midp = T(upper_side(yl, vv, side, 0.0085))
            hi = T(upper_side(yl, vv + hw, side, 0.0050))
            srows.append([lo, midp, hi])
        add_rows(b, srows, "ShoeDark", W, flip=(side < 0))

        # thin mudguard rim strip around the toe (grey overlay)
    # ---- tongue pad
    trows = []
    for k in range(11):
        y = 0.048 + (0.190 - 0.048) * k / 10.0
        row = []
        for j in range(9):
            a = -0.34 + 0.68 * j / 8.0
            off = 0.004 + 0.006 * max(0.0, 1.0 - abs(a) / 0.36) ** 0.7
            row.append(T(upper_surf(y, a, off=off)))
        trows.append(row)
    add_rows(b, trows, "ShoeWhite", W, flip=False)

    # ---- laces: four flat straps lying across the tongue
    for k, ys in enumerate((0.082, 0.110, 0.138, 0.166)):
        slope = 0.012 if k % 2 == 0 else -0.012
        pts = []
        for j in range(7):
            a = -0.46 + 0.92 * j / 6.0
            y = ys + slope * (a / 0.46)
            off = 0.0115 + 0.0030 * math.cos(a / 0.46 * math.pi / 2.0)
            pts.append(T(upper_surf(y, a, off=off)))
        rings = loft_along(pts, [0.0042] * len(pts), [0.0105] * len(pts), n=8, exp=2.2)
        b.add_loft(rings, "Lace", W, cap_start=True, cap_end=True)

    # ---- padded collar ring
    cpts = []
    for i in range(28):
        a = i / 28 * math.tau
        x = 0.086 * math.cos(a)
        y = -0.058 + 0.096 * math.sin(a)
        z = 0.212 + 0.010 * math.sin(a)
        cpts.append(T(Vector((x, y, z))))
    cr = [0.013] * len(cpts)
    rings = loft_along(cpts + [cpts[0]], cr + [cr[0]], cr + [cr[0]], n=8, exp=2.0)
    # closed loop: drop the duplicated last ring
    add_rows(b, rings[:-1], "ShoeGrey", W, wrap_rows=True, wrap_cols=True,
             inside=lambda p: T(Vector((0.0, -0.058, 0.20))))

    # ---- dark ankle plug (fills the collar opening under the pants cuff)
    plug = [
        (0.130, 0.064, 0.076, -0.050),
        (0.190, 0.066, 0.079, -0.052),
        (0.228, 0.074, 0.086, -0.054),
        (0.268, 0.080, 0.092, -0.056),
    ]
    rings = [super_ring((0, cy, z), rx, ry, 22, 2.1) for (z, rx, ry, cy) in plug]
    rings = [[T(p) for p in ring] for ring in rings]
    add_rows(b, rings, "HoodieDark", W, wrap_cols=True, inside=lambda p: T(Vector((0.0, -0.054, p.z))))

    # ---- heel tab
    hp = T(Vector((0.0, -0.158, 0.200)))
    b.add_ellipsoid((hp.x, hp.y, hp.z), (0.028, 0.014, 0.032), "ShoeDark", Wr, rot=(0.0, 0.0, th), n=14, m=8)


def build_shoes(pc):
    for s, suf in ((1, "R"), (-1, "L")):
        build_sneaker(pc, s, suf)

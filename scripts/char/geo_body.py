"""Streetwear shark body: oversized black hoodie with ribbed hem and cuffs,
draped hood cowl, braided drawstrings with metal eyelets, crown-R prints,
blue shark hands with fingers, baggy washed cargo pants with bellows pockets,
and giant chunky low-top sneakers (tread lugs, layered panels, eyelets,
criss-cross laces, tongue label, padded collar)."""
import math
from mathutils import Vector, Matrix, Euler
from rig import (Builder, super_ring, super_xy, loft_along, catmull, smooth_table, sample_cols,
                 w_norm, smoothstep, add_rows, torso_w, hood_w, sleeve_w, hand_w,
                 pants_w, chest_w, head_w, sines, frame_ring, trough_grid, path_frames)


class PartCollector:
    def __init__(self, mat_names):
        self.mat_names = mat_names
        self.builders = {}

    def b(self, name):
        if name not in self.builders:
            self.builders[name] = Builder(name, self.mat_names)
        return self.builders[name]


# ============================================================================
# shared geometry helpers
# ============================================================================
def _cap_rows(b, rows, mat, wfn, top=True):
    """Close an open ring row with a triangle fan (oriented up/down)."""
    ring = rows[-1] if top else rows[0]
    n = len(ring)
    c = sum(ring, Vector()) / n
    ci = b.v(c, wfn(c, None))
    base = b.v(ring[0], wfn(ring[0], None))
    ids = [base]
    for i in range(1, n):
        ids.append(b.v(ring[i], wfn(ring[i], None)))
    for i in range(n):
        j = (i + 1) % n
        tri = [ci, ids[i], ids[j]] if top else [ci, ids[j], ids[i]]
        pts = [c, Vector(b.verts[tri[1]]), Vector(b.verts[tri[2]])]
        if (newell_normal(pts).z > 0) != top:
            tri = [tri[0], tri[2], tri[1]]
        b.f(tri, mat)


def newell_normal(pts):
    n = Vector((0.0, 0.0, 0.0))
    for i in range(len(pts)):
        p, q = pts[i], pts[(i + 1) % len(pts)]
        n += Vector(((p.y - q.y) * (p.z + q.z), (p.z - q.z) * (p.x + q.x), (p.x - q.x) * (p.y + q.y)))
    return n


def _basis(axis):
    w = Vector(axis).normalized()
    up = Vector((0, 0, 1))
    u = up.cross(w)
    if u.length < 1e-5:
        u = Vector((1, 0, 0))
    u.normalize()
    v = w.cross(u).normalized()
    return u, v, w


def add_oriented_ellipsoid(b, center, normal, radius_xy, radius_h, mat, wfn, n=14, m=7, exp=2.0):
    """Ellipsoid squashed along `normal` (dome/button/dot)."""
    c = Vector(center)
    u, v, w = _basis(normal)
    rings = []
    for i in range(1, m):
        lat = -math.pi / 2 + i * math.pi / m
        cw, cr = math.sin(lat), math.cos(lat)
        ring = []
        for j in range(n):
            a = j / n * math.tau
            sxx, syy = super_xy(math.cos(a), math.sin(a), exp)
            ring.append(c + w * (cw * radius_h) + u * (cr * sxx * radius_xy) + v * (cr * syy * radius_xy))
        rings.append(ring)
    b.add_loft(rings, mat, wfn, cap_start=True, cap_end=True)


def add_torus_oriented(b, center, normal, R_major, r_minor, mat, wfn, n=24, m=8):
    c = Vector(center)
    u, v, w = _basis(normal)
    idx = []
    for i in range(n):
        a = i / n * math.tau
        d = u * math.cos(a) + v * math.sin(a)
        col = []
        for j in range(m):
            bb = j / m * math.tau
            p = c + d * (R_major + r_minor * math.cos(bb)) + w * (r_minor * math.sin(bb))
            col.append(b.v(p, wfn(p, None)))
        idx.append(col)
    for i in range(n):
        i2 = (i + 1) % n
        for j in range(m):
            j2 = (j + 1) % m
            b.f([idx[i][j], idx[i2][j], idx[i2][j2], idx[i][j2]], mat)


def _run(x, a):
    return math.copysign(abs(x) ** a, x) if x != 0.0 else 0.0


def _fold(x):
    """Asymmetric crease wave: round ridges with tighter valleys."""
    return math.sin(x) + 0.26 * math.sin(2.0 * x + 0.55)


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


def torso_disp(z, az):
    a = abs(az)
    adeg = math.degrees(a)
    d = 0.0
    d += 0.0046 * sines(az * 2.3 + 0.4, z * 12.0, 3.1)
    # vertical drape flutes toward the waist
    env = smoothstep(1.36, 1.00, z) * (1.0 - 0.15 * smoothstep(0.90, 0.93, z))
    d += 0.0098 * env * _fold(az * 7.0 + 1.35 * math.sin(z * 8.0 + 0.4))
    d += 0.0034 * env * _fold(az * 13.0 + z * 9.0 + 1.1)
    # diagonal chest pull folds from the armpits toward the sternum
    d += 0.0078 * _fold((az * 1.3 + z * 8.4) * 2.0 + 0.6) * math.exp(-((z - 1.25) / 0.105) ** 2) * (0.30 + 0.70 * math.cos(az) ** 2)
    d += 0.0046 * _fold((az * 1.9 - z * 6.5) * 2.0 + 1.9) * math.exp(-((z - 1.13) / 0.085) ** 2) * (0.25 + 0.75 * math.cos(az) ** 2)
    # armpit bunching
    da = (adeg - 68.0) / 20.0
    d += 0.0115 * _fold(z * 62.0 + az * 2.6) * math.exp(-((z - 1.36) / 0.058) ** 2 - da * da)
    # waist bunching above the ribbed hem
    wb = smoothstep(0.885, 0.905, z) * (1.0 - smoothstep(1.005, 1.075, z))
    d += 0.0086 * wb * _fold(z * 92.0 + 0.75 * math.sin(az * 3.0 + 0.4) + 0.3 * math.sin(az * 5.0))
    # big soft drape folds across the back
    backm = smoothstep(1.2, 2.1, a)
    d += 0.0086 * backm * _fold(z * 26.0 + 1.1 * math.sin(az * 1.5 + 0.3)) * smoothstep(0.93, 1.02, z) * (1.0 - smoothstep(1.42, 1.52, z))
    # chest centre hollow
    d -= 0.0042 * math.exp(-(az / 0.30) ** 2) * smoothstep(1.02, 1.12, z) * (1.0 - smoothstep(1.34, 1.44, z))
    # spine groove + shoulder blades on the back (groove fades out behind the back print)
    pmask = smoothstep(1.045, 1.095, z) * (1.0 - smoothstep(1.405, 1.465, z))
    d -= 0.0068 * math.exp(-((math.pi - a) / 0.15) ** 2) * smoothstep(0.92, 1.02, z) * (1.0 - smoothstep(1.46, 1.58, z)) * (1.0 - pmask)
    da = (math.degrees(math.pi - a)) / 26.0
    d += 0.0072 * math.exp(-(da * da)) * math.exp(-((z - 1.37) / 0.10) ** 2)
    d += 0.0026 * sines(az * 1.4 + 1.0, z * 5.0 + 2.0, 7.7)
    # raglan sleeve seams from the collar down to the armpits, with topstitch
    if 1.30 < z < 1.518:
        tt = (1.518 - z) / (1.518 - 1.30)
        a0 = 0.48 + 1.08 * (0.5 - 0.5 * math.cos(math.pi * min(1.0, tt)))
        for tgt in (a0, math.pi - a0):
            dd = (a - tgt) / 0.030
            if abs(dd) < 2.4:
                d += 0.0030 * math.exp(-dd * dd)
                d += 0.0007 * math.sin(z * 250.0 + az * 3.0) * math.exp(-(dd / 0.5) ** 2)
    # side seams under the arms
    if z < 1.335:
        dd = (a - math.pi * 0.5) / 0.030
        d += 0.0018 * math.exp(-dd * dd) * (1.0 - smoothstep(1.25, 1.335, z))
    return d


def torso_pt(z, az, off=0.0):
    rx, ry, cy = torso_at(z)
    sx, sy = super_xy(math.sin(az), math.cos(az), TORSO_EXP)
    bx, by = rx * sx, cy + ry * sy
    dx, dy = bx, by - cy
    L = math.hypot(dx, dy)
    if L < 1e-7:
        return Vector((bx, by, z))
    push = torso_disp(z, az) + off
    return Vector((bx + dx / L * push, by + dy / L * push, z))


def _torso_az_from_x(x, z, front=True):
    rx, _, _ = torso_at(z)
    q = max(-0.9995, min(0.9995, x / rx))
    s = math.copysign(abs(q) ** (TORSO_EXP / 2.0), q)
    a = math.asin(s)
    return a if front else math.pi - a


def torso_front_pt(x, z, off=0.0):
    return torso_pt(z, _torso_az_from_x(x, z, True), off)


def torso_back_pt(x, z, off=0.0):
    return torso_pt(z, _torso_az_from_x(x, z, False), off)


def torso_front_y(x, z):
    return torso_front_pt(x, z, 0.0).y


def torso_back_y(x, z):
    return torso_back_pt(x, z, 0.0).y


def _torso_ref(p):
    _, _, cy = torso_at(min(max(p.z, 0.90), 1.52))
    return Vector((0.0, cy, p.z))


def _add_emblem(b, front, xc, zc, w, h, off, nu=22, nv=22):
    rows, uvs = [], []
    for iv in range(nv + 1):
        v = iv / nv
        z = zc - h / 2 + h * v
        row, urow = [], []
        for iu in range(nu + 1):
            u = iu / nu
            if front:
                x = xc + w / 2 - w * u
                p = torso_front_pt(x, z, off)
            else:
                x = xc - w / 2 + w * u
                p = torso_back_pt(x, z, off)
            row.append(p)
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


def _tube(b, pts, radii, mat, wfn, n=12, exp=2.1, ref_v=Vector((0, 1, 0)), cap=True):
    rings = loft_along(pts, radii, radii, n=n, exp=exp, ref_v=ref_v)
    b.add_loft(rings, mat, wfn, cap_start=cap, cap_end=cap)


def _ribband(b, zrows, table, az_fn, rib_k, rib_amp, mat, wfn, ref_fn, ncols=264, fade=0.006):
    """Ribbed band: superellipse rings from table rows plus vertical rib ridges."""
    z0, z1 = zrows[0], zrows[-1]
    rows = []
    for z in zrows:
        fadek = smoothstep(z0, z0 + fade, z) * (1.0 - smoothstep(z1 - fade, z1, z))
        row = []
        for j in range(ncols):
            az = -math.pi + j / ncols * math.tau
            row.append(az_fn(z, az, rib_k, rib_amp * fadek))
        rows.append(row)
    trough_grid(b, rows, mat, wfn, ref_fn, wrap=True)


def build_torso(pc):
    b = pc.b("Rompi_Body")
    n = 256
    # ---- hoodie shell (dense, sculpted cloth)
    zs = [0.900 + (1.528 - 0.900) * i / 141 for i in range(142)]
    rows = []
    for z in zs:
        rows.append([torso_pt(z, -math.pi + j / n * math.tau) for j in range(n)])
    trough_grid(b, rows, "Hoodie", torso_w, _torso_ref, wrap=True)
    _cap_rows(b, rows, "Hoodie", torso_w, top=False)
    _cap_rows(b, rows, "Hoodie", torso_w, top=True)

    # ---- ribbed hem band
    HEM = [
        (0.884, 0.246, 0.170), (0.886, 0.258, 0.178), (0.890, 0.268, 0.185),
        (0.898, 0.276, 0.191), (0.912, 0.281, 0.195), (0.932, 0.283, 0.196),
        (0.950, 0.281, 0.195), (0.960, 0.275, 0.190), (0.968, 0.267, 0.183),
    ]

    def hem_pt(z, az, rk, ra):
        rx, ry = smooth_table([(r[0], r[1]) for r in HEM], z), smooth_table([(r[0], r[2]) for r in HEM], z)
        sx, sy = super_xy(math.sin(az), math.cos(az), TORSO_EXP)
        bx, by = rx * sx, ry * sy
        L = math.hypot(bx, by)
        if L < 1e-7:
            return Vector((0, 0, z))
        push = ra * math.cos(az * rk)
        return Vector((bx + bx / L * push, by + by / L * push, z))

    hem_zs = [0.884, 0.885, 0.8865, 0.8885, 0.891, 0.894, 0.898, 0.9025, 0.908, 0.914,
              0.920, 0.926, 0.932, 0.938, 0.944, 0.950, 0.955, 0.959, 0.963, 0.966, 0.968, 0.9688]
    hem_rows = [[hem_pt(z, -math.pi + j / 600 * math.tau, 48, 0.0024) for j in range(600)]
                for z in hem_zs]
    trough_grid(b, hem_rows, "HoodieRib", torso_w, _torso_ref, wrap=True)

    # ---- kangaroo pocket (pillow patch, cosine-clustered edges)
    pz = [0.900, 0.916, 0.938, 0.966, 0.994, 1.020, 1.034, 1.044]
    pw = [(0.900, 0.210), (0.916, 0.208), (0.938, 0.200), (0.966, 0.182),
          (0.994, 0.152), (1.020, 0.124), (1.034, 0.112), (1.044, 0.098)]
    poff = [(0.900, 0.004), (0.916, 0.023), (0.938, 0.029), (0.966, 0.029),
            (0.994, 0.025), (1.020, 0.015), (1.034, 0.006), (1.044, 0.003)]
    cols = 92
    pzs = []
    for i in range(39):
        f = i / 38.0
        pzs.append(0.898 + (1.044 - 0.898) * (0.5 - 0.5 * math.cos(math.pi * f)))
    prows = []
    for z in pzs:
        w = smooth_table(pw, z)
        o0 = smooth_table(poff, z)
        row = []
        for j in range(cols):
            v = -1.0 + 2.0 * j / (cols - 1)
            u = math.sin(math.pi / 2 * v)
            x = u * w
            edge = max(0.0, 1.0 - abs(v) ** 5.0) ** 0.62
            bulge = 0.0018 * edge * math.sin(x * 46.0 + z * 26.0 + 0.8) \
                + 0.0009 * edge * math.sin(x * 88.0 - z * 54.0 + 1.3)
            off = 0.0015 + (o0 - 0.0015) * edge + bulge
            row.append(torso_front_pt(x, z, off))
        prows.append(row)
    trough_grid(b, prows, "Hoodie", torso_w, lambda c: Vector((0.0, torso_at(c.z)[2] - 0.2, c.z)))

    # slanted pocket welt openings
    for sx in (-1.0, 1.0):
        pts = []
        for i in range(30):
            t = i / 29.0
            z = 0.912 + (1.036 - 0.912) * t
            x = sx * (0.205 + (0.122 - 0.205) * t + 0.004 * math.sin(t * math.pi))
            pts.append(torso_front_pt(x, z, 0.0072))
        rr = [0.0062 + 0.0012 * math.sin(i / 29.0 * math.pi) for i in range(30)]
        wp = catmull(pts, 5)
        _tube(b, wp, [rr[min(29, int(i / (len(wp) - 1) * 29))] for i in range(len(wp))],
              "Hoodie", torso_w, n=18, exp=2.2)
    # pocket top hem strip
    zrows = [(1.024, 0.003), (1.028, 0.0075), (1.036, 0.0090), (1.046, 0.0065), (1.050, 0.003)]
    hrows = []
    for z, off in zrows:
        row = []
        for j in range(57):
            v = -1.0 + 2.0 * j / 56
            x = math.sin(math.pi / 2 * v) * 0.112
            row.append(torso_front_pt(x, z, off * max(0.05, 1.0 - abs(v) ** 4.0) ** 0.35))
        hrows.append(row)
    trough_grid(b, hrows, "Hoodie", torso_w, lambda c: Vector((0.0, torso_at(c.z)[2] - 0.2, c.z)))

    # ---- drawstrings (braided 3-strand twist) + crimped aglets + eyelets
    for sx in (-1.0, 1.0):
        guides = []
        for z in (1.470, 1.440, 1.404, 1.364, 1.320, 1.276, 1.234, 1.196, 1.170):
            x = sx * (0.086 + 0.010 * math.sin((1.470 - z) * 12.0) + 0.008 * (1.470 - z) / 0.30)
            off = 0.020 + 0.024 * smoothstep(1.468, 1.372, z)
            guides.append(torso_front_pt(x, z, off))
        path = catmull(guides, 7)
        # arc-length resample
        acc = [0.0]
        for i in range(1, len(path)):
            acc.append(acc[-1] + (path[i] - path[i - 1]).length)
        total = acc[-1]
        nst = 140
        stations = []
        k = 0
        for i in range(nst):
            tgt = total * i / (nst - 1)
            while k < len(acc) - 2 and acc[k + 1] < tgt:
                k += 1
            f = (tgt - acc[k]) / max(1e-9, acc[k + 1] - acc[k])
            stations.append(path[k].lerp(path[k + 1], min(1.0, max(0.0, f))))
        rings = []
        rope_r = 0.0108
        for i, c in enumerate(stations):
            if i == 0:
                tan = (stations[1] - stations[0]).normalized()
            elif i == nst - 1:
                tan = (stations[-1] - stations[-2]).normalized()
            else:
                tan = (stations[i + 1] - stations[i - 1]).normalized()
            u, v, w = _basis(tan)
            phase = (acc[min(k, len(acc) - 1)] / max(total, 1e-6)) * 0.0 + (i / (nst - 1)) * total * math.tau / 0.036
            ring = []
            for j in range(20):
                ang = j / 20 * math.tau
                rr = rope_r * (1.0 + 0.19 * math.cos(3.0 * (ang - phase)) + 0.055 * math.cos(6.0 * (ang - phase) + 0.4))
                ring.append(c + u * (math.cos(ang) * rr) + v * (math.sin(ang) * rr))
            rings.append(ring)
        b.add_loft(rings, "Cord", torso_w, cap_start=True, cap_end=True)
        # knot at the top + crimped aglet at the bottom
        top = stations[0]
        b.add_ellipsoid((top.x, top.y, top.z), (0.0135, 0.0135, 0.0115), "Cord", torso_w, n=24, m=12)
        end = stations[-1]
        ag = [(1.196, 0.0118), (1.190, 0.0142), (1.184, 0.0132), (1.177, 0.0140),
              (1.171, 0.0132), (1.164, 0.0140), (1.158, 0.0132), (1.150, 0.0140),
              (1.143, 0.0134), (1.135, 0.0124), (1.128, 0.0080), (1.124, 0.0032)]
        arings = []
        for z, r in ag:
            arings.append(frame_ring(Vector((end.x, end.y, z)), Vector((0, 0, -1)), Vector((0, 1, 0)), r, r, 24))
        b.add_loft(arings, "Aglet", torso_w, cap_start=True, cap_end=True)
        # metal grommet where the cord leaves the chest
        gp = torso_front_pt(sx * 0.092, 1.428, 0.018)
        gn = Vector((gp.x, gp.y - torso_at(1.428)[2], 0.0)).normalized()
        add_torus_oriented(b, gp + gn * 0.002, gn, 0.0170, 0.0048, "Aglet", torso_w, n=40, m=14)
        add_torus_oriented(b, gp - gn * 0.001, gn, 0.0135, 0.0034, "HoodieDark", torso_w, n=34, m=12)

    # ---- crown-R prints
    _add_emblem(b, True, -0.180, 1.252, 0.158, 0.190, 0.0038, nu=34, nv=34)
    _add_emblem(b, False, 0.0, 1.252, 0.300, 0.345, 0.0038, nu=42, nv=42)

    # ---- hood cowl (draped pouch behind neck) with cloth folds
    COWL_EXP = 2.30
    COWL = [
        (1.372, 0.030, 0.048, -0.090), (1.386, 0.078, 0.090, -0.078),
        (1.406, 0.152, 0.130, -0.060), (1.434, 0.230, 0.164, -0.044),
        (1.470, 0.276, 0.180, -0.046), (1.510, 0.298, 0.184, -0.056),
        (1.556, 0.300, 0.176, -0.068), (1.588, 0.284, 0.162, -0.076),
        (1.610, 0.264, 0.146, -0.084), (1.622, 0.222, 0.122, -0.082),
        (1.624, 0.150, 0.086, -0.072),
    ]

    def cowl_pt(z, az, off=0.0):
        rx, ry, cy = sample_cols(COWL, z)
        sx, sy = super_xy(math.sin(az), math.cos(az), COWL_EXP)
        bx, by = rx * sx, cy + ry * sy
        dx, dy = bx, by - cy
        L = math.hypot(dx, dy)
        a = abs(az)
        back = smoothstep(1.3, 2.2, a)
        d = 0.0068 * math.sin(az * 8.0 + z * 22.0) * (0.45 + 0.55 * back)
        d += 0.0030 * math.sin(az * 17.0 - z * 34.0 + 0.9) * (0.35 + 0.65 * back)
        d += 0.0050 * math.sin(z * 46.0 + 0.8 * math.sin(az * 3.0)) * smoothstep(1.40, 1.46, z) * (1.0 - smoothstep(1.58, 1.62, z))
        d += 0.0038 * sines(az * 2.6, z * 15.0, 5.5)
        d += 0.0030 * sines(az * 5.2 + 0.6, z * 26.0, 6.8)
        d -= 0.0070 * math.exp(-((math.pi - a) / 0.22) ** 2) * smoothstep(1.44, 1.52, z)
        if L < 1e-7:
            return Vector((bx, by, z))
        push = d + off
        return Vector((bx + dx / L * push, by + dy / L * push, z))

    cowl_ref = lambda c: Vector((0.0, smooth_table([(r[0], r[3]) for r in COWL], min(max(c.z, 1.372), 1.624)), c.z))
    crows = []
    for i in range(41):
        f = i / 40.0
        z = 1.372 + (1.624 - 1.372) * (0.5 - 0.5 * math.cos(math.pi * f))
        crows.append([cowl_pt(z, -math.pi + j / 200 * math.tau) for j in range(200)])
    trough_grid(b, crows, "Hoodie", hood_w, cowl_ref, wrap=True)

    # draped hood point: puffy V-shaped tail hanging down the upper back
    hz_src = [(1.440, 0.005), (1.446, 0.022), (1.452, 0.044), (1.462, 0.068), (1.474, 0.090),
              (1.488, 0.110), (1.502, 0.126), (1.518, 0.140), (1.534, 0.148), (1.548, 0.150)]
    hn = 72
    hrow_list = []
    n_hz = 15
    for i in range(n_hz):
        f = i / (n_hz - 1.0)
        z = 1.548 - (1.548 - 1.440) * f
        hwid = smooth_table(hz_src, z)
        tz = (1.548 - z) / (1.548 - 1.440)
        rx_c, ry_c, cy_c = sample_cols(COWL, z)
        row = []
        for j in range(hn):
            v = -1.0 + 2.0 * j / (hn - 1)
            u = math.sin(math.pi / 2 * v)
            x = u * hwid
            q = min(0.999, abs(x) / rx_c)
            ybase = cy_c - ry_c * (1.0 - q ** COWL_EXP) ** (1.0 / COWL_EXP)
            edge = (max(0.0, 1.0 - abs(u) ** 2.6)) ** 0.58
            fold = 0.0028 * math.sin(u * 9.0 + tz * 11.0) * edge + 0.0014 * math.sin(u * 19.0 - tz * 17.0 + 0.7) * edge
            bulge = 0.006 + 0.024 * edge * (0.35 + 0.65 * tz) + fold
            row.append(Vector((x, ybase - bulge, z)))
        hrow_list.append(row)
    trough_grid(b, hrow_list, "Hoodie", hood_w, lambda c: Vector((0.0, -0.05, c.z)))

    # ---- rolled hood rim
    RIM_R = [(0, 0.186), (30, 0.206), (60, 0.246), (90, 0.278), (120, 0.272), (150, 0.250), (180, 0.234)]
    RIM_Y = [(0, 0.128), (30, 0.114), (60, 0.056), (90, -0.052), (120, -0.160), (150, -0.216), (180, -0.234)]
    RIM_Z = [(0, 1.452), (20, 1.474), (40, 1.530), (60, 1.580), (80, 1.596), (100, 1.602), (120, 1.602), (150, 1.592), (180, 1.588)]
    RIM_T = [(0, 0.036), (45, 0.040), (90, 0.043), (135, 0.039), (180, 0.034)]
    ns, m = 200, 22
    centers = []
    for i in range(ns):
        ph = i / ns * math.tau
        pe = ph if ph <= math.pi else math.tau - ph
        deg = math.degrees(pe)
        rr = smooth_table(RIM_R, deg)
        centers.append(Vector((rr * math.sin(ph), smooth_table(RIM_Y, deg), smooth_table(RIM_Z, deg))))
    rim_rows = []
    for i in range(ns):
        c = centers[i]
        t = (centers[(i + 1) % ns] - centers[(i - 1) % ns]).normalized()
        u = Vector((c.x, c.y + 0.045, 0.0))
        u = u.normalized() if u.length > 1e-5 else Vector((0, 1, 0))
        v = t.cross(u).normalized()
        ph = i / ns * math.tau
        pe = ph if ph <= math.pi else math.tau - ph
        r = smooth_table(RIM_T, math.degrees(pe))
        r *= 1.0 + 0.085 * math.sin(ph * 6.0 + 0.7) + 0.045 * math.sin(ph * 11.0 + 2.0)
        ring = []
        for j in range(m):
            a = j / m * math.tau
            fold = 1.0 + 0.06 * math.sin(ph * 9.0 + a * 2.0 + 0.3)
            ring.append(c + u * (r * math.cos(a) * fold) + v * (r * 0.86 * math.sin(a) * fold))
        rim_rows.append(ring)
    rim_rows.append(rim_rows[0])
    trough_grid(b, rim_rows, "Hoodie", hood_w, lambda p: Vector((0.0, -0.045, p.z)))

    # ---- inner collar funnel (dark lining between rim and neck)
    frows = []
    for k in range(4):
        row = []
        for i in range(ns):
            c = centers[i]
            t = (centers[(i + 1) % ns] - centers[(i - 1) % ns]).normalized()
            u = Vector((c.x, c.y + 0.045, 0.0))
            u = u.normalized() if u.length > 1e-5 else Vector((0, 1, 0))
            ph = i / ns * math.tau
            pe = ph if ph <= math.pi else math.tau - ph
            r = smooth_table(RIM_T, math.degrees(pe))
            if k == 0:
                p = c - u * (r * 0.55) + Vector((0, 0, 0.004))
            elif k == 1:
                p = c - u * (r * 0.30) + Vector((0, 0, -0.018))
            elif k == 2:
                p = Vector((0.75 * c.x, 0.62 * c.y - 0.01, min(c.z - 0.045, 1.545) + 0.012 * math.sin(ph)))
            else:
                p = Vector((0.30 * c.x, 0.30 * c.y - 0.004, min(c.z - 0.070, 1.520)))
            row.append(p)
        frows.append(row)
    trough_grid(b, frows, "HoodieDark", hood_w, lambda p: Vector((0.0, -0.02, p.z + 0.2)), wrap=True)


# ============================================================================
# arms: oversized hoodie sleeves, ribbed cuffs, blue shark hands with fingers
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
    (0.948, 0.415, 0.028, 0.060, 0.063),
    (0.936, 0.416, 0.028, 0.066, 0.069),
    (0.905, 0.415, 0.027, 0.067, 0.070),
    (0.884, 0.414, 0.026, 0.062, 0.065),
    (0.870, 0.413, 0.026, 0.048, 0.051),
]
_ARM_TZ = sorted([(r[3], r[0]) for r in ARM])


def arm_t(z):
    return smooth_table(_ARM_TZ, z)


def arm_center(s, z):
    x, y, _z, _rx, _ry = sample_cols(ARM, arm_t(z))
    return Vector((s * x, y, z))


def sleeve_pose_w(suf):
    base = sleeve_w(suf)
    return lambda p, _=None: base(p, arm_t(p[2]))


def sleeve_disp(t, a, s):
    inner = 0.5 - 0.5 * s * math.cos(a)
    d = 0.0
    d += 0.0046 * sines(a * 2.1 + 0.7, t * 16.0, 2.9)
    d += 0.0022 * sines(a * 4.3 - 0.4, t * 31.0, 5.3)
    # gathered sleeve head at the shoulder
    sh = smoothstep(-0.08, 0.00, t) * (1.0 - smoothstep(0.06, 0.17, t))
    d += 0.028 * sh * (_fold(a * 6.5 + 2.25 * t + 0.4) + 0.42 * _fold(a * 10.5 - 3.0 * t + 0.85))
    # elbow crease bunching (stronger on the inner elbow)
    el = math.exp(-((t - 0.52) / 0.10) ** 2)
    d += 0.080 * el * (0.42 + 0.58 * inner) * _fold((t - 0.40) * 26.0 + 0.68 * math.sin(a + 0.4))
    d += 0.030 * el * _fold((t - 0.44) * 44.0 + 1.1 * math.sin(a - 0.6))
    d += 0.0075 * el * math.sin((t - 0.41) * 108.0 + 2.6 * math.sin(a * 1.5))
    # forearm drape: diagonal twists
    fa = smoothstep(0.58, 0.70, t) * (1.0 - smoothstep(0.90, 0.97, t))
    d += 0.023 * fa * _fold(a * 1.5 + t * 11.0 + 0.4) + 0.010 * fa * _fold(a * 2.5 - t * 15.0 + 1.0)
    d += 0.0046 * fa * math.sin(a * 7.0 + t * 42.0 + 0.3)
    # stacked folds above the ribbed cuff
    cf = math.exp(-((t - 0.915) / 0.045) ** 2)
    d += 0.084 * cf * _fold((t - 0.88) * 44.0 + 0.45 * math.sin(a * 2.0 + 0.6))
    d += 0.024 * math.exp(-((t - 0.90) / 0.020) ** 2) * math.sin((t - 0.88) * 150.0 + 1.4 * math.sin(a * 3.0 + 0.2))
    return d


def build_arm(pc, s, suf):
    b = pc.b("Rompi_Body")
    n = 112
    # ---- sleeve shell
    rows = []
    ts = [-0.10 + 1.10 * i / 126 for i in range(127)]
    for t in ts:
        x, y, z, rx, ry = sample_cols(ARM, t)
        ring = []
        for j in range(n):
            a = j / n * math.tau
            sx, sy = super_xy(math.cos(a), math.sin(a), 2.15)
            f = 1.0 + sleeve_disp(t, a, s)
            ring.append(Vector((s * x + sx * rx * f, y + sy * ry * f, z)))
        rows.append(ring)
    trough_grid(b, rows, "Hoodie", sleeve_pose_w(suf),
                lambda p, ss=s: arm_center(ss, p.z), wrap=True)
    # sleeve end rims are hidden inside cuff; start cap hidden in torso

    # ---- ribbed cuff
    ncols = 336
    cz = [0.948, 0.9455, 0.942, 0.937, 0.931, 0.924, 0.916, 0.907, 0.898,
          0.889, 0.881, 0.875, 0.871, 0.868]
    crows = []
    for z in cz:
        x, y, rx, ry = [smooth_table([(r[0], r[k]) for r in CUFF], z) for k in range(1, 5)]
        fadek = smoothstep(0.868, 0.878, z) * (1.0 - smoothstep(0.938, 0.948, z))
        row = []
        for j in range(ncols):
            a = j / ncols * math.tau
            sx, sy = super_xy(math.cos(a), math.sin(a), 2.1)
            push = 0.0027 * fadek * (math.cos(a * 28.0) + 0.18 * math.cos(a * 56.0 + 0.4))
            rad = math.hypot(sx * rx, sy * ry)
            k = 1.0 + (push / max(rad, 1e-6))
            row.append(Vector((s * x + sx * rx * k, y + sy * ry * k, z)))
        crows.append(row)
    trough_grid(b, crows, "HoodieRib", sleeve_pose_w(suf),
                lambda p, ss=s: arm_center(ss, p.z), wrap=True)

    # ---- shark-skin hand: sculpted palm, four articulated clawed fingers + thumb
    hw = hand_w(suf)
    PALM = [
        (0.918, 0.413, 0.028, 0.036, 0.045),
        (0.898, 0.414, 0.028, 0.041, 0.050),
        (0.872, 0.413, 0.030, 0.044, 0.053),
        (0.846, 0.411, 0.031, 0.044, 0.054),
        (0.822, 0.408, 0.032, 0.042, 0.053),
        (0.802, 0.405, 0.032, 0.037, 0.049),
        (0.788, 0.403, 0.032, 0.028, 0.042),
    ]
    prows = []
    pzs = [0.918 - (0.918 - 0.7865) * (i / 17.0) for i in range(18)]
    for z in pzs:
        x, y, rx, ry = [smooth_table([(r[0], r[k]) for r in PALM], z) for k in range(1, 5)]
        ring = []
        for j in range(52):
            a = j / 52 * math.tau
            sx, sy = super_xy(math.cos(a), math.sin(a), 2.55)
            # knuckle row on the back of the hand + palmar cup + tendon grooves
            back = max(0.0, math.cos(a))
            palm_side = max(0.0, -math.cos(a))
            knuck = 0.0028 * math.exp(-((z - 0.8065) / 0.0115) ** 2) * (back ** 1.6) * (0.62 + 0.38 * math.cos(sy * 9.5))
            cup = -0.0026 * (palm_side ** 1.7) * math.exp(-((z - 0.848) / 0.032) ** 2)
            tendon = 0.0009 * math.sin(sy * 13.0 + 0.5) * back * smoothstep(0.815, 0.850, z) * (1.0 - smoothstep(0.895, 0.918, z))
            f = 1.0 + (knuck + cup + tendon) / max(0.8 * min(rx, ry), 1e-4) * 0.55
            ring.append(Vector((s * x + sx * rx * f, y + sy * ry * f, z)))
        prows.append(ring)
    trough_grid(b, prows, "SharkBlue", hw, lambda p, ss=s: Vector((ss * 0.410, 0.031, p.z)))

    def finger(base, pts, r_tab, n_path=9, claw_len=0.0125):
        path = catmull([base] + pts, n_path)
        m = len(path)
        rings = []
        for i, p in enumerate(path):
            f = i / (m - 1)
            r = smooth_table(r_tab, f)
            if i == 0:
                tan = (path[1] - path[0]).normalized()
            elif i == m - 1:
                tan = (path[-1] - path[-2]).normalized()
            else:
                tan = (path[i + 1] - path[i - 1]).normalized()
            # soft knuckle skin wrinkles around the joints
            jw = 0.0
            for jf in (0.15, 0.46, 0.74):
                jw += math.exp(-((f - jf) / 0.045) ** 2)
            u, v, _w = _basis(tan)
            ring = []
            for j in range(22):
                a = j / 22 * math.tau
                rr = r * (1.0 + 0.030 * math.cos(2.0 * a - 0.5) + 0.018 * math.cos(4.0 * a + 1.1)
                          + 0.030 * jw * math.cos(a * 2.0 + 0.6))
                sx, sy = super_xy(math.cos(a), math.sin(a), 2.05)
                ring.append(p + u * (sx * rr) + v * (sy * rr * 0.95))
            rings.append(ring)
        b.add_loft(rings, "SharkBlue", hw, cap_start=True, cap_end=True)
        # curved dark claw continuing past the fingertip
        tip = path[-1]
        tdir = (path[-1] - path[-2]).normalized()
        cr0 = r_tab[-1][1] * 1.16
        hook = Vector((-s * 0.050, 0.014, -0.010)) * (claw_len / 0.0125)
        cpts = [tip - tdir * 0.0055,
                tip + tdir * (claw_len * 0.42),
                tip + tdir * (claw_len * 0.80) + hook * 0.55,
                tip + tdir * claw_len + hook]
        cp = catmull(cpts, 4)
        frames = path_frames(cp, Vector((0, 1, 0)))
        crings = []
        for i, (c, t, u, v) in enumerate(frames):
            f = i / (len(frames) - 1)
            rr = 0.0003 + cr0 * (1.0 - f) ** 0.80
            crings.append([c + u * (math.cos(j / 16 * math.tau) * rr)
                           + v * (math.sin(j / 16 * math.tau) * rr * 0.82) for j in range(16)])
        b.add_loft(crings, "SharkDark", hw, cap_start=False, cap_end=True)

    finger_rad = [(0.0, 0.0128), (0.09, 0.0144), (0.16, 0.0150), (0.27, 0.0135),
                  (0.38, 0.0143), (0.46, 0.0147), (0.55, 0.0130), (0.65, 0.0137),
                  (0.74, 0.0138), (0.84, 0.0119), (0.92, 0.0095), (0.97, 0.0068), (1.0, 0.0048)]
    specs = [
        (0.038, 0.081, 0.008, 0.003),
        (0.013, 0.095, 0.002, 0.000),
        (-0.012, 0.090, -0.004, -0.002),
        (-0.037, 0.074, -0.010, 0.002),
    ]
    for yoff, length, splay, lift in specs:
        bx, by, bz = s * 0.406, 0.031 + yoff, 0.800
        pts = [
            Vector((bx + s * 0.001, by + splay * 0.15, bz - length * 0.30)),
            Vector((bx - s * 0.004, by + splay * 0.45, bz - length * 0.62)),
            Vector((bx - s * 0.011, by + splay * 0.70, bz - length * 0.88 + lift)),
            Vector((bx - s * 0.015, by + splay * 0.85, bz - length)),
        ]
        finger(Vector((bx, by, bz)), pts, finger_rad, claw_len=0.0115 if length < 0.08 else 0.0135)

    # thumb
    tbase = Vector((s * 0.398, 0.052, 0.858))
    tpts = [
        Vector((s * 0.386, 0.070, 0.838)),
        Vector((s * 0.375, 0.079, 0.814)),
        Vector((s * 0.369, 0.080, 0.792)),
        Vector((s * 0.366, 0.078, 0.778)),
    ]
    trad = [(0.0, 0.0150), (0.14, 0.0160), (0.28, 0.0150), (0.42, 0.0158),
            (0.58, 0.0142), (0.74, 0.0138), (0.88, 0.0108), (0.96, 0.0076), (1.0, 0.0052)]
    finger(tbase, tpts, trad, claw_len=0.0130)


# ============================================================================
# pants: pelvis + baggy cargo legs + pockets
# ============================================================================
PELVIS_EXP = 2.30
PELVIS = [
    # z, rx, ry, cy
    (0.586, 0.122, 0.092, 0.000),
    (0.604, 0.168, 0.120, 0.002),
    (0.632, 0.204, 0.140, 0.004),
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


def _wrap(a):
    return (a + math.pi) % math.tau - math.pi


def pelvis_at(z):
    rx, ry, cy = sample_cols(PELVIS, z)
    return max(0.02, rx), max(0.02, ry), cy


def pelvis_disp(z, A):
    """Seat shaping, centre cleft, fly ridge and denim pull folds."""
    d = 0.0
    back = -math.pi * 0.5
    front = math.pi * 0.5
    for sgn in (-1.0, 1.0):
        da = _wrap(A - (back + sgn * 0.50)) / 0.42
        dz = (z - 0.700) / 0.090
        d += 0.0150 * math.exp(-(da * da + dz * dz))
    d -= 0.0190 * math.exp(-(_wrap(A - back) / 0.085) ** 2) * smoothstep(0.596, 0.642, z) * (1.0 - smoothstep(0.762, 0.835, z))
    # front fly ridge
    d += 0.0048 * math.exp(-(_wrap(A - front) / 0.050) ** 2) * smoothstep(0.612, 0.660, z) * (1.0 - smoothstep(0.815, 0.875, z))
    # hip crease whiskers radiating from the fly toward the hips
    for sgn in (-1.0, 1.0):
        a0 = front + sgn * 0.55
        da = _wrap(A - a0) / 0.50
        dz = (z - 0.700) / 0.050
        wave = math.sin((z - 0.67) * 150.0 + sgn * 0.5)
        d += 0.0032 * wave * math.exp(-(da * da + dz * dz))
    # back yoke
    dz = (z - 0.818) / 0.014
    d -= 0.0026 * math.exp(-dz * dz) * smoothstep(-0.35, 0.15, -math.sin(A))
    # seat wrinkle under the buttocks
    seat = smoothstep(-0.15, 0.45, -math.sin(A))
    d += 0.0028 * seat * math.sin(A * 7.0 + 0.6 * math.sin(z * 30.0)) * smoothstep(0.60, 0.65, z) * (1.0 - smoothstep(0.70, 0.76, z))
    # crotch pull lines
    for sgn in (-1.0, 1.0):
        da = _wrap(A - (front + sgn * 1.05)) / 0.35
        dz = (z - 0.610) / 0.045
        d += 0.0035 * math.cos((z - 0.60) * 170.0) * math.exp(-(da * da + dz * dz))
    # finer whisker echoes toward the hips and twill micro-relief
    for sgn in (-1.0, 1.0):
        da = _wrap(A - (front + sgn * 0.80)) / 0.32
        dz = (z - 0.742) / 0.030
        d += 0.0019 * math.sin((z - 0.70) * 230.0 + sgn) * math.exp(-(da * da + dz * dz))
    d += 0.0008 * math.sin(A * 11.0 + z * 190.0) * smoothstep(0.60, 0.63, z)
    d += 0.0016 * sines(z * 44.0 + 0.9, A * 2.4, 4.4)
    return d


def pelvis_pt(z, A, off=0.0):
    rx, ry, cy = pelvis_at(z)
    sx, sy = super_xy(math.cos(A), math.sin(A), PELVIS_EXP)
    bx = rx * sx
    by = cy + ry * sy
    push = pelvis_disp(z, A) + off
    return Vector((bx + math.cos(A) * push, by + math.sin(A) * push, z))


def leg_at(z):
    cx, cy, rx, ry = sample_cols(LEG, z)
    return cx, cy, max(0.02, rx), max(0.02, ry)


def leg_disp(s, z, a):
    """Baggy denim: ankle stacking, knee crease, thigh drape, outseam ridge."""
    aw = _wrap(a)
    d = 0.0
    # ankle stacking: irregular diagonal folds, heavier around the back/outer side
    env = smoothstep(0.515, 0.385, z) * smoothstep(0.290, 0.300, z)
    bk = 0.55 + 0.45 * math.cos(a - math.pi * 0.45)
    ph = 2.4 * math.sin(a + 0.35) + 1.1 * math.sin(2.0 * a - 0.8)
    wr = _fold(z * 41.0 + 0.5 * ph + 0.25 * math.sin(z * 140.0))
    wr2 = _fold(z * 65.5 + 0.85 * math.cos(a - 0.9) + 1.1)
    wr3 = _fold(z * 23.5 + 0.9 * a + 0.3) * (0.4 + 0.6 * bk)
    wr4 = math.sin(z * 178.0 + 2.3 * math.sin(a * 2.0 + 0.7))
    d += env * (0.0150 * wr + 0.0075 * wr2 * bk + 0.0090 * wr3 + 0.0026 * wr4 * bk)
    # knee bagging / creases
    ke = math.exp(-((z - 0.492) / 0.060) ** 2)
    d += 0.0120 * ke * _fold(z * 52.0 + 0.75 * math.sin(a + 2.2)) * (0.55 - 0.45 * math.sin(a))
    d += 0.0034 * ke * math.sin(z * 132.0 + 1.9 * math.sin(a - 0.4)) * (0.5 - 0.5 * math.sin(a))
    d -= 0.0085 * ke * math.exp(-((_wrap(a + math.pi * 0.5)) / 0.75) ** 2)
    # kneecap pad swell on the front
    d += 0.0036 * ke * math.exp(-((_wrap(a - math.pi * 0.5)) / 0.85) ** 2)
    # thigh drape flutes
    td = smoothstep(0.52, 0.66, z) * (1.0 - smoothstep(0.84, 0.884, z))
    d += 0.0115 * td * _fold(2.5 * a + 0.7 * math.sin(z * 16.0 + 0.4) + 0.3)
    d += 0.0055 * td * _fold(4.5 * a + z * 12.0 + 0.55)
    d += 0.0028 * td * math.sin(7.0 * a - z * 26.0 + 0.9)
    # outseam: flat-felled double ridge with a stitched channel between
    seam_env = smoothstep(0.30, 0.345, z)
    d += 0.0046 * math.exp(-(aw / 0.050) ** 2) * seam_env
    d -= 0.0024 * math.exp(-((abs(aw) - 0.052) / 0.020) ** 2) * seam_env
    d += 0.0009 * math.sin(z * 520.0) * math.exp(-(aw / 0.016) ** 2) * seam_env
    # inner thigh pull
    d += 0.0040 * math.sin(z * 58.0 + 0.8) * math.exp(-((_wrap(a) + math.pi) / 0.9) ** 2)
    # calm down under the cargo pocket so the patch seats cleanly
    calm = math.exp(-((_wrap(a - 0.06) / 0.66) ** 4)) * smoothstep(0.415, 0.445, z) * (1.0 - smoothstep(0.655, 0.685, z))
    d *= (1.0 - 0.72 * calm)
    d += 0.0026 * sines(z * 40.0 + 1.3, a * 1.6, 2.6) * (1.0 - 0.7 * calm)
    # fine denim twill ripple
    d += 0.0009 * math.sin(a * 9.0 + z * 210.0) * (1.0 - 0.8 * calm) * smoothstep(0.30, 0.33, z)
    return d


def _leg_surf(s, z, a, off=0.0):
    cx, cy, rx, ry = leg_at(z)
    sx, sy = super_xy(math.cos(a), math.sin(a), 2.3)
    push = leg_disp(s, z, a) + off
    return Vector((s * (cx + rx * sx) + s * math.cos(a) * push,
                   cy + ry * sy + math.sin(a) * push, z))


def _leg_ref(s):
    return lambda p: Vector((s * leg_at(min(max(p.z, 0.29), 0.885))[0],
                             leg_at(min(max(p.z, 0.29), 0.885))[1], p.z))


def _pelvis_ref(p):
    _, _, cy = pelvis_at(min(max(p.z, 0.562), 0.975))
    return Vector((0.0, cy, p.z))


def _stitch_tube(b, pts, r, mat, wfn, n=8):
    if len(pts) < 2:
        return
    rings = loft_along(pts, [r] * len(pts), [r] * len(pts), n=n, exp=2.0)
    b.add_loft(rings, mat, wfn, cap_start=True, cap_end=True)


def _build_cargo_pocket(b, s, suf):
    wfn = leg_weight(suf)
    a0 = 0.06
    inside = _leg_ref(s)
    # ---- bellows pocket body
    _ctab = [(0.424, 0.430, 0.0012), (0.428, 0.500, 0.0080), (0.437, 0.560, 0.0175),
             (0.455, 0.596, 0.0245), (0.492, 0.620, 0.0275), (0.535, 0.628, 0.0288),
             (0.575, 0.630, 0.0288), (0.612, 0.630, 0.0278), (0.642, 0.622, 0.0230),
             (0.662, 0.590, 0.0140), (0.670, 0.520, 0.0020)]
    _czt = [(r[0], r[1]) for r in _ctab]
    _cot = [(r[0], r[2]) for r in _ctab]
    cols = 46
    rows = []
    for i in range(21):
        z = 0.424 + (0.670 - 0.424) * (i / 20.0)
        aw = smooth_table(_czt, z)
        o0 = smooth_table(_cot, z)
        row = []
        for j in range(cols):
            u = -1.0 + 2.0 * j / (cols - 1)
            edge = max(0.0, 1.0 - abs(u) ** 3.6) ** 0.42
            pleat = 0.0095 * math.exp(-(u / 0.15) ** 2) - 0.0064 * math.exp(-((abs(u) - 0.285) / 0.065) ** 2)
            pleat *= edge * smoothstep(0.430, 0.462, z) * (1.0 - smoothstep(0.645, 0.668, z))
            wr = 0.0022 * math.sin(z * 128.0 + 3.0 * u) * edge * smoothstep(0.455, 0.492, z) * (1.0 - smoothstep(0.600, 0.640, z))
            wr += 0.0009 * math.sin(z * 252.0 + 6.0 * u + 0.7) * edge * smoothstep(0.455, 0.492, z) * (1.0 - smoothstep(0.610, 0.650, z))
            row.append(_leg_surf(s, z, a0 + u * aw, o0 * edge + pleat + wr))
        rows.append(row)
    trough_grid(b, rows, "Denim", wfn, inside)

    # ---- flap overhanging the top
    fz = [0.584, 0.588, 0.595, 0.606, 0.626, 0.648, 0.668, 0.680, 0.687]
    faw = [0.560, 0.640, 0.672, 0.686, 0.690, 0.690, 0.684, 0.664, 0.590]
    foff = [0.0285, 0.0405, 0.0445, 0.0455, 0.0455, 0.0450, 0.0425, 0.0335, 0.0085]
    _fzt = list(zip(fz, foff))
    _fawt = list(zip(fz, faw))

    def flap_off(z, u, k):
        o0 = smooth_table(_fzt, z)
        edge = max(0.0, 1.0 - abs(u) ** 5.0) ** 0.45
        return o0 * (0.58 + 0.42 * edge) + 0.0014 * math.sin(u * 11.0 + k * 1.3) * edge \
            + 0.0030 * edge * math.exp(-((z - 0.640) / 0.024) ** 2)

    frows = []
    fn = 17
    for k in range(fn):
        z = fz[0] + (fz[-1] - fz[0]) * (k / (fn - 1.0))
        aw = smooth_table(_fawt, z)
        row = []
        for j in range(cols):
            u = -1.0 + 2.0 * j / (cols - 1)
            zz = z
            if k <= 7:
                zz = z - 0.0065 * math.exp(-(u / 0.42) ** 2) * (1.0 - k / 8.0)
            row.append(_leg_surf(s, zz, a0 + u * aw, flap_off(zz, u, k)))
        frows.append(row)
    trough_grid(b, frows, "Denim", wfn, inside)

    # ---- flap hem stitching (hugs the flap surface)
    for sz in (0.592, 0.5975):
        pts = []
        for j in range(39):
            u = -0.86 + 1.72 * j / 38.0
            zz = sz - 0.0065 * math.exp(-(u / 0.42) ** 2) * 0.78
            off = flap_off(zz, u, 1) + 0.0017
            pts.append(_leg_surf(s, zz, a0 + u * 0.672, off))
        _stitch_tube(b, pts, 0.0014, "Thread", wfn)

    # ---- snap button on the flap
    p = _leg_surf(s, 0.634, a0, 0.0475)
    nrm = Vector((s * math.cos(a0), math.sin(a0), 0.0)).normalized()
    add_oriented_ellipsoid(b, p + nrm * 0.0018, nrm, 0.0120, 0.0044, "Aglet", wfn, n=20, m=8)
    add_oriented_ellipsoid(b, p + nrm * 0.0042, nrm, 0.0060, 0.0020, "ShoeDark", wfn, n=14, m=6)

    # ---- side seam stitch alongside the pocket
    pts = []
    for i in range(40):
        z = 0.320 + (0.860 - 0.320) * i / 39.0
        pts.append(_leg_surf(s, z, 0.185, 0.0022))
    _stitch_tube(b, pts, 0.0013, "Thread", wfn)


def _build_back_pocket(b, s):
    wfn = pelvis_w
    Ac = -math.pi * 0.5 + (1.06 if s > 0 else -1.06)
    _btab = [(0.676, 0.250, 0.0015), (0.684, 0.340, 0.0065), (0.700, 0.385, 0.0098),
             (0.724, 0.405, 0.0112), (0.750, 0.415, 0.0116), (0.776, 0.420, 0.0112),
             (0.796, 0.422, 0.0092), (0.807, 0.414, 0.0022)]
    _bzt = [(r[0], r[1]) for r in _btab]
    _bot = [(r[0], r[2]) for r in _btab]
    cols = 40
    rows = []
    for i in range(14):
        z = 0.676 + (0.807 - 0.676) * (i / 13.0)
        aw = smooth_table(_bzt, z)
        o0 = smooth_table(_bot, z)
        row = []
        for j in range(cols):
            u = -1.0 + 2.0 * j / (cols - 1)
            edge = max(0.0, 1.0 - abs(u) ** 3.2) ** 0.45
            wr = 0.0016 * math.sin(z * 150.0 + u * 4.0) * edge \
                + 0.0007 * math.sin(z * 290.0 - u * 7.0 + 0.4) * edge
            A = Ac + u * aw * s
            row.append(pelvis_pt(z, A, o0 * edge + wr))
        rows.append(row)
    trough_grid(b, rows, "Denim", wfn, _pelvis_ref)

    # hem band across the pocket mouth
    hrows = []
    for z, off in ((0.796, 0.0118), (0.799, 0.0140), (0.802, 0.0158), (0.8065, 0.0153), (0.811, 0.0142),
                   (0.814, 0.0112), (0.817, 0.0075), (0.819, 0.0020)):
        row = []
        for j in range(cols):
            u = -1.0 + 2.0 * j / (cols - 1)
            A = Ac + u * 0.426 * s
            row.append(pelvis_pt(z, A, off * (0.55 + 0.45 * max(0.0, 1.0 - abs(u) ** 5.0) ** 0.5)))
        hrows.append(row)
    trough_grid(b, hrows, "Denim", wfn, _pelvis_ref)

    # top hem stitching
    for zz in (0.8035, 0.8080):
        pts = []
        for j in range(35):
            u = -0.92 + 1.84 * j / 34.0
            pts.append(pelvis_pt(zz, Ac + u * 0.420 * s, 0.0168))
        _stitch_tube(b, pts, 0.0013, "Thread", wfn)

    # copper rivets at the upper corners
    for u in (-1.0, 1.0):
        A = Ac + u * 0.372 * s
        p = pelvis_pt(0.7975, A, 0.0168)
        nrm = Vector((math.cos(A), math.sin(A), 0.0)).normalized()
        add_oriented_ellipsoid(b, p, nrm, 0.0062, 0.0040, "Aglet", wfn, n=14, m=6)


def build_pelvis_and_legs(pc):
    b = pc.b("Rompi_Body")
    # ---- pelvis / seat shell
    n = 208
    rows = []
    npel = 80
    for i in range(npel + 1):
        f = i / npel
        z = 0.586 + (0.975 - 0.586) * f
        rows.append([pelvis_pt(z, math.tau * j / n) for j in range(n)])
    trough_grid(b, rows, "Denim", pelvis_w, _pelvis_ref, wrap=True)
    _cap_rows(b, rows, "DenimDark", pelvis_w, top=False)
    _cap_rows(b, rows, "DenimDark", pelvis_w, top=True)

    # fly J-stitch on the front
    front_a = math.pi * 0.5
    pts = []
    for i in range(46):
        t = i / 45.0
        if t < 0.78:
            z = 0.862 - (0.862 - 0.642) * (t / 0.78)
            A = front_a - 0.055 - 0.012 * math.sin((t / 0.78) * math.pi)
        else:
            k = (t - 0.78) / 0.22
            ang = k * math.pi * 0.5
            z = 0.642 - 0.026 * math.sin(ang)
            A = front_a - 0.055 - 0.070 * (1.0 - math.cos(ang))
        pts.append(pelvis_pt(z, A, 0.0060))
    _stitch_tube(b, pts, 0.0015, "Thread", pelvis_w)

    # back yoke seam stitch
    for zz in (0.8125, 0.8195):
        pts = []
        for i in range(56):
            A = (-math.pi * 0.5 - 1.25) + 2.50 * i / 55.0
            pts.append(pelvis_pt(zz, A, 0.0045))
        _stitch_tube(b, pts, 0.0013, "Thread", pelvis_w)

    for s, suf in ((1, "R"), (-1, "L")):
        wfn = leg_weight(suf)
        ncol = 168
        rows = []
        zs = [0.2975 + (0.884 - 0.2975) * i / 111.0 for i in range(112)]
        for z in zs:
            rows.append([_leg_surf(s, z, -math.pi + math.tau * j / ncol) for j in range(ncol)])
        trough_grid(b, rows, "Denim", wfn, _leg_ref(s), wrap=True)
        _cap_rows(b, rows, "DenimDark", wfn, top=True)
        # inner cuff lip: rolled hem over the shoe collar
        lip = []
        for z, off in ((0.2945, -0.0065), (0.2928, -0.0130), (0.2920, -0.0200), (0.2935, -0.0290),
                       (0.2975, -0.0315), (0.3050, -0.0295), (0.3140, -0.0250)):
            lip.append([_leg_surf(s, z, -math.pi + math.tau * j / ncol, off) for j in range(ncol)])
        trough_grid(b, lip, "DenimDark", wfn, _leg_ref(s), wrap=True)

        # outseam double stitch
        for da in (-0.085, 0.085):
            pts = [_leg_surf(s, 0.302 + (0.878 - 0.302) * i / 90.0, da, 0.0020) for i in range(91)]
            _stitch_tube(b, pts, 0.0013, "Thread", wfn, n=6)

        _build_cargo_pocket(b, s, suf)
        _build_back_pocket(b, s)


# ============================================================================
# sneakers: giant chunky low-tops
# ============================================================================
SHOE_EXP = 2.55
UBOT = 0.094
SOLE_W = [
    (-0.1762, 0.006), (-0.1730, 0.034), (-0.1680, 0.058), (-0.1580, 0.091),
    (-0.1480, 0.111), (-0.1340, 0.127), (-0.1150, 0.139), (-0.0900, 0.148),
    (-0.0600, 0.154), (-0.0150, 0.160), (0.0300, 0.165), (0.0750, 0.169),
    (0.1150, 0.171), (0.1550, 0.172), (0.1950, 0.171), (0.2320, 0.168),
    (0.2640, 0.160), (0.2900, 0.143), (0.3080, 0.113), (0.3190, 0.071),
    (0.3230, 0.037), (0.3260, 0.014), (0.3270, 0.005),
]
UPPER = [
    # y, w, ztop (local z, spring added in upper_surf)
    (-0.1762, 0.0015, 0.132),
    (-0.1750, 0.0120, 0.148),
    (-0.1730, 0.0250, 0.162),
    (-0.1695, 0.0400, 0.174),
    (-0.1650, 0.0600, 0.190),
    (-0.1580, 0.0840, 0.206),
    (-0.1480, 0.1040, 0.220),
    (-0.1340, 0.1200, 0.230),
    (-0.1150, 0.1320, 0.237),
    (-0.0900, 0.1400, 0.240),
    (-0.0600, 0.1450, 0.240),
    (-0.0150, 0.1500, 0.240),
    (0.0300, 0.1550, 0.234),
    (0.0750, 0.1590, 0.223),
    (0.1150, 0.1620, 0.210),
    (0.1550, 0.1640, 0.194),
    (0.1950, 0.1630, 0.176),
    (0.2320, 0.1600, 0.158),
    (0.2640, 0.1520, 0.142),
    (0.2900, 0.1340, 0.130),
    (0.3080, 0.1020, 0.122),
    (0.3190, 0.0600, 0.118),
    (0.3230, 0.0240, 0.115),
    (0.3255, 0.0090, 0.114),
    (0.3270, 0.0015, 0.113),
]
Y_HEEL, Y_TOE = -0.1762, 0.3270


def _spring(y):
    return 0.011 * smoothstep(0.205, 0.327, y) ** 2 + 0.006 * smoothstep(-0.115, -0.176, y) ** 2


def upper_at(y):
    return sample_cols(UPPER, y)


def upper_surf(y, a, off=0.0):
    """Point on the sneaker upper: y station, ring angle a (0 = top ridge, + toward +x)."""
    w, zt = upper_at(y)
    zc = (zt + UBOT) * 0.5
    hz = max(0.0025, (zt - UBOT) * 0.5)
    sxx, syy = super_xy(math.sin(a), math.cos(a), SHOE_EXP)
    return Vector(((w + off) * sxx, y, zc + (hz + off * 0.55) * syy + _spring(y)))


def flank_pt(y, side, v, off=0.0):
    v = max(0.0, min(1.0, v))
    return upper_surf(y, side * math.pi * (1.0 - v), off)


def _upper_zone_mat(y, a):
    am = _wrap(a)
    syy = super_xy(0.0, math.cos(am), SHOE_EXP)[1]
    v = 0.5 * (1.0 + syy)
    if y > 0.252:
        return "ShoeGrey"
    # grey mudguard sweeping up toward the toe box
    mud = 0.22 + 0.16 * smoothstep(0.185, 0.262, y) + 0.075 * smoothstep(-0.070, -0.166, y)
    if v < mud:
        return "ShoeGrey"
    # heel counter band wrapping over the back: boundaries follow full rings / columns
    if y < -0.060 and v > 0.895:
        return "ShoeGrey"
    return "ShoeWhite"


def _upper_normal(y, a):
    p = upper_surf(y, a)
    dy = upper_surf(y + 0.004, a) - upper_surf(y - 0.004, a)
    da = upper_surf(y, a + 0.03) - upper_surf(y, a - 0.03)
    n = dy.cross(da)
    if n.length < 1e-9:
        return Vector((0.0, 0.0, 1.0))
    n.normalize()
    w, zt = upper_at(y)
    c = Vector((0.0, y, 0.5 * (zt + UBOT) + _spring(y)))
    if n.dot(p - c) < 0.0:
        n = -n
    return n


def _wrap_grid(b, rows, mat_fn, wfn, ref_fn):
    nr, nc = len(rows), len(rows[0])
    idx = [[b.v(rows[r][c], wfn(rows[r][c], None)) for c in range(nc)] for r in range(nr)]
    for r in range(nr - 1):
        for c in range(nc):
            c2 = (c + 1) % nc
            name = mat_fn(r, c) if callable(mat_fn) else mat_fn
            if name is None:
                continue
            pts = [rows[r][c], rows[r + 1][c], rows[r + 1][c2], rows[r][c2]]
            ids = [idx[r][c], idx[r + 1][c], idx[r + 1][c2], idx[r][c2]]
            cen = sum(pts, Vector()) / 4.0
            if newell_normal(pts).dot(cen - ref_fn(cen)) < 0:
                ids.reverse()
            b.f(ids, name)
    return idx


def _cap_ring(b, ring, mat, wfn, out_dir):
    c = sum(ring, Vector()) / len(ring)
    ci = b.v(c, wfn(c, None))
    ids = [b.v(p, wfn(p, None)) for p in ring]
    n = len(ring)
    for i in range(n):
        j = (i + 1) % n
        pts = [c, ring[i], ring[j]]
        tri = [ci, ids[i], ids[j]]
        if newell_normal(pts).dot(out_dir) < 0:
            tri.reverse()
        b.f(tri, mat)


def _tube_path(b, pts, radius, mat, wfn, n=8, closed=False, caps=True, ru=None, rv=None):
    """Tube swept along a polyline with parallel-transport frames (no twist flips)."""
    C = [Vector(p) for p in pts]
    m = len(C)
    tangents = []
    for i in range(m):
        if closed:
            t = C[(i + 1) % m] - C[i - 1]
        elif i == 0:
            t = C[1] - C[0]
        elif i == m - 1:
            t = C[-1] - C[-2]
        else:
            t = C[i + 1] - C[i - 1]
        tangents.append(t.normalized() if t.length > 1e-9 else Vector((0, 0, 1)))
    up = Vector((0, 0, 1))
    t0 = tangents[0]
    u = up.cross(t0)
    if u.length < 1e-4:
        u = Vector((1, 0, 0)).cross(t0)
    u.normalize()
    rings = []
    for i in range(m):
        ti = tangents[i]
        if i > 0:
            tp = tangents[i - 1]
            ax = tp.cross(ti)
            if ax.length > 1e-8:
                u = Matrix.Rotation(tp.angle(ti), 3, ax.normalized()) @ u
            u = u - ti * u.dot(ti)
            if u.length < 1e-6:
                u = ti.cross(up) if abs(ti.z) < 0.9 else ti.cross(Vector((1, 0, 0)))
            u.normalize()
        v = ti.cross(u).normalized()
        a_r = radius if ru is None else ru
        b_r = radius if rv is None else rv
        ring = []
        for j in range(n):
            a = j / n * math.tau
            ring.append(C[i] + u * (math.cos(a) * a_r) + v * (math.sin(a) * b_r))
        rings.append(ring)
    if closed:
        rings.append(rings[0])
    b.add_loft(rings, mat, wfn, cap_start=caps and not closed, cap_end=caps and not closed)


def _add_label_patch(b, pt_fn, nu, nv, mat, wfn, ref_fn, half_a=0.215, y0=0.160, y1=0.198):
    rows, uvs = [], []
    for iv in range(nv + 1):
        v = iv / nv
        y = y0 + (y1 - y0) * v
        row, urow = [], []
        for iu in range(nu + 1):
            u = iu / nu
            a = half_a - 2.0 * half_a * u
            row.append(pt_fn(y, a))
            urow.append((u, v))
        rows.append(row)
        uvs.append(urow)
    idx = [[b.v(rows[iv][iu], wfn(rows[iv][iu], None)) for iu in range(nu + 1)] for iv in range(nv + 1)]
    for iv in range(nv):
        for iu in range(nu):
            pts = [rows[iv][iu], rows[iv][iu + 1], rows[iv + 1][iu + 1], rows[iv + 1][iu]]
            ids = [idx[iv][iu], idx[iv][iu + 1], idx[iv + 1][iu + 1], idx[iv + 1][iu]]
            uv = [uvs[iv][iu], uvs[iv][iu + 1], uvs[iv + 1][iu + 1], uvs[iv + 1][iu]]
            cen = sum(pts, Vector()) / 4.0
            if newell_normal(pts).dot(cen - ref_fn(cen)) < 0:
                ids.reverse()
                uv.reverse()
            b.f(ids, mat, uvs=uv)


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

    # ---- soles: lugged outsole + sculpted midsole with pinstripe groove and toe spring
    def sole_ring(z, scale, n=112):
        pts = []
        for i in range(n):
            phi = -math.pi * 0.5 + i / n * math.tau
            sy = _run(math.sin(phi), 0.72)
            cy = math.cos(phi)
            y = 0.0754 + 0.2516 * sy
            w = smooth_table(SOLE_W, min(0.327, max(-0.1762, y))) * scale
            x = w * _run(cy, 0.72)
            pts.append(T(Vector((x, y, z + _spring(y)))))
        return pts

    outsole = [(0.000, 0.930), (0.002, 0.970), (0.005, 0.996), (0.010, 1.009), (0.016, 1.015),
               (0.024, 1.019), (0.032, 1.021), (0.039, 1.022), (0.045, 1.012), (0.049, 0.990)]
    b.add_loft([sole_ring(z, sc) for z, sc in outsole], "Rubber", W, cap_start=True, cap_end=True)
    midsole = [(0.046, 0.998), (0.049, 1.018), (0.054, 1.033), (0.060, 1.044), (0.065, 1.052),
               (0.069, 1.056), (0.072, 1.040), (0.075, 1.056), (0.080, 1.058), (0.086, 1.058),
               (0.092, 1.055), (0.099, 1.047), (0.105, 1.038), (0.110, 1.026), (0.114, 1.008),
               (0.117, 0.970)]
    b.add_loft([sole_ring(z, sc) for z, sc in midsole], "Midsole", W, cap_start=True, cap_end=True)

    # perimeter tread lugs on the outsole edge
    for k in range(24):
        phi = k / 24.0 * math.tau + 0.10
        sy = _run(math.sin(phi), 0.72)
        cy = math.cos(phi)
        if abs(sy) > 0.92:
            continue
        y = 0.0754 + 0.2516 * sy
        w = smooth_table(SOLE_W, min(0.327, max(-0.1762, y)))
        lx = (w * 1.006 + 0.002) * _run(cy, 0.72)
        c = T(Vector((lx, y, 0.0065 + _spring(y))))
        b.add_box((c.x, c.y, c.z), (0.020, 0.030, 0.013), "Rubber", W, rot=(0.0, 0.0, th + phi))

    # underfoot tread bars across the bottom of the outsole
    for i in range(9):
        yb = -0.120 + 0.400 * i / 8.0
        w = smooth_table(SOLE_W, min(0.327, max(-0.1762, yb))) * 0.86
        for sx in (-0.50, 0.50):
            c = T(Vector((sx * w, yb, 0.0005 + _spring(yb))))
            b.add_box((c.x, c.y, c.z), (0.50 * w, 0.020, 0.009), "Rubber", W, rot=(0.0, 0.0, th))

    # ---- upper shell
    n = 104
    ys = [Y_HEEL + (Y_TOE - Y_HEEL) * i / 124.0 for i in range(125)]
    rows = []
    for y in ys:
        rows.append([upper_surf(y, math.tau * j / n) for j in range(n)])

    def upper_mat(r, c):
        yc = 0.5 * (ys[r] + ys[r + 1])
        am = (c + 0.5) / n * math.tau
        return _upper_zone_mat(yc, am)

    ref_u = lambda p: Vector((0.0, p.y, 0.5 * (upper_at(p.y)[1] + UBOT) + _spring(p.y)))
    urows = [[T(q) for q in row] for row in rows]
    _wrap_grid(b, urows, upper_mat, W, lambda c: T(ref_u(inv(c))))
    _cap_ring(b, urows[0], "ShoeGrey", W, T(Vector((0.0, -0.176, 0.145))))
    _cap_ring(b, urows[-1], "ShoeGrey", W, T(Vector((0.0, 0.326, 0.114))))

    # ---- raised shell toe cap wrapping the whole toe box
    def toe_rows(ny=20, ncol=96):
        out = []
        for i in range(ny + 1):
            f = i / ny
            y = 0.246 + (0.318 - 0.246) * f
            off = 0.0016 + 0.0050 * smoothstep(0.0, 0.16, f) * (1.0 - 0.40 * smoothstep(0.72, 1.0, f))
            row = []
            for j in range(ncol):
                a = math.tau * j / ncol
                row.append(T(upper_surf(y, a, off)))
            out.append(row)
        return out

    trows = toe_rows()
    _wrap_grid(b, trows, "ShoeGrey", W,
               lambda c: T(Vector((0.0, inv(c).y, 0.5 * (upper_at(inv(c).y)[1] + UBOT) + _spring(inv(c).y)))))
    # seam stitching around the rear edge of the toe cap
    seal_pts = [upper_surf(0.2485, math.tau * j / 104.0, 0.0044) for j in range(104)]
    _tube_path(b, [T(p) for p in seal_pts], 0.0017, "ShoeDark", W, n=7, closed=True, caps=False)

    # ---- heel pull tab loop arching over the collar
    def hpt(y, z):
        return Vector((0.0, y, z))
    h0 = upper_surf(-0.128, 0.0, 0.004)
    h1 = upper_surf(-0.156, 0.0, 0.004)
    tab_pts = [h0, hpt(-0.164, h0.z + 0.016), hpt(-0.178, h0.z + 0.038),
               hpt(-0.184, 0.262), hpt(-0.176, 0.280), hpt(-0.160, 0.286),
               hpt(-0.146, 0.278), hpt(-0.140, 0.262), h1]
    _tube_path(b, [T(p) for p in catmull(tab_pts, 7)], 0.0034, "ShoeDark", W, n=12, ru=0.0105, rv=0.0034)

    # ---- side stripes on both flanks
    for side in (1.0, -1.0):
        for k in (-1, 1):
            srows = []
            nst, nwd = 32, 9
            for i in range(nst + 1):
                t = i / nst
                et = max(0.0, math.sin(math.pi * t)) ** 0.35
                row = []
                for j in range(nwd):
                    wj = -1.0 + 2.0 * j / (nwd - 1)
                    y = 0.120 - 0.212 * t + k * 0.034 + wj * 0.0165
                    v = 0.345 + 0.445 * t + 0.035 * (k * -1) * abs(wj) ** 2
                    ew = max(0.0, 1.0 - abs(wj) ** 2.2) ** 0.5
                    if j == 0 or j == nwd - 1:
                        off = 0.0012
                    else:
                        off = 0.0012 + 0.0038 * ew * et
                    row.append(T(flank_pt(y, side, v, off)))
                srows.append(row)
            trough_grid(b, srows, "ShoeDark", W,
                        lambda c: T(flank_pt(inv(c).y, side, 0.5, -0.05)))

    # ---- eyestay panels
    est_ys = [0.012 + (0.196 - 0.012) * i / 27.0 for i in range(28)]
    for side in (1.0, -1.0):
        erows = []
        for i, y in enumerate(est_ys):
            t = i / (len(est_ys) - 1)
            et = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.92, 1.0, t))
            hw_a = 0.175 + 0.045 * et
            row = []
            for j in range(11):
                wj = -1.0 + 2.0 * j / 10.0
                a = side * (0.61 + wj * hw_a)
                ew = max(0.0, 1.0 - abs(wj) ** 2.2) ** 0.5
                off = 0.0052 * (0.30 + 0.70 * ew) * (0.18 + 0.82 * et) if 0 < j < 10 else 0.0008
                row.append(T(upper_surf(y, a, off)))
            erows.append(row)
        trough_grid(b, erows, "ShoeDark", W,
                    lambda c: T(Vector((0.0, inv(c).y, 0.5 * (upper_at(inv(c).y)[1] + UBOT) + _spring(inv(c).y)))))

    # ---- eyelets
    lace_ys = [0.040, 0.070, 0.100, 0.130, 0.160]
    eye_a = 0.61
    for side in (1.0, -1.0):
        for y in lace_ys:
            p = T(upper_surf(y, side * eye_a, 0.0085))
            nrm = T(_upper_normal(y, side * eye_a)) - T(Vector((0, 0, 0)))
            add_torus_oriented(b, p + nrm * 0.0012, nrm, 0.0084, 0.0029, "Aglet", W, n=26, m=10)
            add_oriented_ellipsoid(b, p + nrm * 0.0006, nrm, 0.0062, 0.0019, "ShoeDark", W, n=22, m=9)

    # ---- laces: bottom bar, criss-cross, top leads, bow
    def lace_pt(y, a, off):
        return T(upper_surf(y, a, off))

    seg_pts = []
    # bottom bar
    bar = [lace_pt(lace_ys[0], eye_a * (-1.0 + 2.0 * j / 14.0), 0.0125 + 0.0035 * math.sin(math.pi * j / 14.0)) for j in range(15)]
    _tube_path(b, bar, 0.0046, "Lace", W, n=12)
    # criss-cross
    for i in range(4):
        for sgn in (1.0, -1.0):
            pts = []
            for j in range(15):
                t = j / 14.0
                y = lace_ys[i] + (lace_ys[i + 1] - lace_ys[i]) * t
                a = sgn * eye_a * (1.0 - 2.0 * t)
                off = 0.0105 + 0.0065 * math.sin(math.pi * t)
                pts.append(lace_pt(y, a, off))
            _tube_path(b, pts, 0.0044, "Lace", W, n=12)
    # leads from top eyelets into the knot
    K = lace_pt(0.177, 0.0, 0.0225)
    for sgn in (1.0, -1.0):
        p0 = lace_pt(lace_ys[4], sgn * eye_a, 0.0115)
        pts = []
        for j in range(11):
            t = j / 10.0
            y = lace_ys[4] + (0.177 - lace_ys[4]) * t
            a = sgn * eye_a * (1.0 - 2.0 * t) * (1.0 - t)
            off = 0.0115 + 0.0055 * math.sin(math.pi * min(1.0, t * 1.15))
            pts.append(lace_pt(y, a, off))
        _tube_path(b, pts, 0.0044, "Lace", W, n=12)
    # bow knot
    add_oriented_ellipsoid(b, K, T(_upper_normal(0.177, 0.0)) - T(Vector((0, 0, 0))), 0.0140, 0.0105, "Lace", W, n=24, m=12)
    # bow loops
    for sgn in (1.0, -1.0):
        C = K + Vector((sgn * 0.038, 0.004, 0.014))
        loop = []
        for k in range(40):
            th = math.pi + math.tau * k / 40.0
            loop.append(C + Vector((sgn * 0.036 * math.cos(th), 0.019 * math.sin(th),
                                    0.016 * math.sin(th) + 0.007 * math.cos(th))))
        _tube_path(b, loop, 0.0042, "Lace", W, n=12, closed=True, caps=False)
        # dangling end
        d = [K, K + Vector((sgn * 0.012, 0.016, -0.002)), K + Vector((sgn * 0.026, 0.038, -0.009)),
             K + Vector((sgn * 0.036, 0.060, -0.017)), K + Vector((sgn * 0.041, 0.074, -0.023))]
        dp = catmull(d, 6)
        _tube_path(b, dp, 0.0040, "Lace", W, n=12)
        _tube_path(b, dp[-4:], 0.0048, "Aglet", W, n=14)
        add_oriented_ellipsoid(b, dp[-1], Vector((0, 1, -0.3)), 0.0046, 0.0060, "Aglet", W, n=16, m=8)

    # ---- tongue (padded, rises past the top laces) + printed label
    def tongue_off(y, a):
        qa = max(0.0, 1.0 - (a / 0.545) ** 2) ** 0.5
        qy = max(0.0, 1.0 - ((y - 0.108) / 0.104) ** 2) ** 0.5
        return 0.0070 + 0.0064 * qa * qy

    def tongue_pt(y, a):
        lift = 0.014 * smoothstep(0.162, 0.218, y)
        return T(upper_surf(y, a, tongue_off(y, a)) + Vector((0.0, 0.0, lift)))

    tng_rows = []
    tng_ys = [0.020 + (0.218 - 0.020) * i / 37.0 for i in range(38)]
    for i, y in enumerate(tng_ys):
        row = []
        for j in range(23):
            a = -0.545 + 1.09 * j / 22.0
            row.append(tongue_pt(y, a))
        tng_rows.append(row)
    trough_grid(b, tng_rows, lambda r, c: "ShoeGrey" if r >= len(tng_ys) - 2 else "ShoeWhite", W,
                lambda c: T(Vector((0.0, inv(c).y, 0.24 + _spring(inv(c).y)))))

    def label_pt(y, a):
        return tongue_pt(y, a) + (T(upper_surf(y, a, 0.0)) - T(upper_surf(y, a, -0.0032)))
    _add_label_patch(b, label_pt, 12, 12, "Emblem", W,
                     lambda c: T(Vector((0.0, inv(c).y, 0.23 + _spring(inv(c).y)))),
                     half_a=0.190, y0=0.186, y1=0.214)

    # ---- padded collar ring around the ankle opening (open at the throat)
    col_pts = []
    for k in range(96):
        ang = 2.52 + (2.0 * math.pi + 0.60 - 2.52) * k / 95.0
        x = 0.088 * math.cos(ang)
        y = -0.052 + 0.095 * math.sin(ang)
        z = 0.236 + 0.007 * max(0.0, math.sin(ang)) + 0.002 * math.sin(3.0 * ang)
        col_pts.append(T(Vector((x, y, z + _spring(y)))))
    _tube_path(b, col_pts, 0.0160, "ShoeGrey", W, n=18, ru=0.0165, rv=0.0145)

    # ---- dark ankle plug filling the collar under the pants cuff
    plug = [
        (0.128, 0.064, 0.076, -0.050),
        (0.158, 0.065, 0.0775, -0.051),
        (0.190, 0.066, 0.079, -0.052),
        (0.210, 0.070, 0.0825, -0.053),
        (0.228, 0.074, 0.086, -0.054),
        (0.248, 0.077, 0.089, -0.055),
        (0.268, 0.080, 0.092, -0.056),
    ]
    prings = []
    for (z, rx, ry, cy) in plug:
        prings.append([T(p) for p in super_ring((0, cy, z), rx, ry, 44, 2.1)])
    trough_grid(b, prings, "HoodieDark", W, lambda p: T(Vector((0.0, -0.054, p.z))), wrap=True)


def build_shoes(pc):
    for s, suf in ((1, "R"), (-1, "L")):
        build_sneaker(pc, s, suf)

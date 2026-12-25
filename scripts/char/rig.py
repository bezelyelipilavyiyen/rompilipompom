"""Rig, mesh-builder and material helpers for the Rompi character."""
import bpy
import math
from mathutils import Vector, Matrix, Euler


def smoothstep(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a + 1e-12)))
    return t * t * (3 - 2 * t)


def w_norm(d):
    d = {k: v for k, v in d.items() if v > 1e-4}
    s = sum(d.values())
    return {k: v / s for k, v in d.items()}


# Stylised chibi-shark proportions anchored to the old bone layout:
# spine chain untouched, arm + leg chains re-fitted to the reference sheet
# (low dropped shoulders, short stump legs, giant sneakers).
ROOT_BONES = [
    # name, head, tail, roll_vec, parent, deform
    ("Root", (0, 0, 0), (0, 0.18, 0), (0, 0, 1), None, False),
    ("Hips", (0, 0, 1.04), (0, 0, 1.16), (0, -1, 0), "Root", True),
    ("Spine", (0, 0, 1.16), (0, 0, 1.36), (0, -1, 0), "Hips", True),
    ("Chest", (0, 0, 1.36), (0, 0, 1.63), (0, -1, 0), "Spine", True),
    ("Neck", (0, 0, 1.63), (0, 0, 1.74), (0, -1, 0), "Chest", True),
    ("Head", (0, 0, 1.74), (0, 0, 1.99), (0, -1, 0), "Neck", True),
    ("Scarf1", (0, -0.13, 1.60), (0, -0.32, 1.49), (0, 0, 1), "Chest", False),
    ("Scarf2", (0, -0.32, 1.49), (0, -0.52, 1.39), (0, 0, 1), "Scarf1", False),
    ("Scarf3", (0, -0.52, 1.39), (0, -0.74, 1.28), (0, 0, 1), "Scarf2", False),
]


def side_bones(suf, s):
    x = s
    return [
        (f"Shoulder.{suf}", (0.06 * x, 0.005, 1.43), (0.261 * x, 0.005, 1.385), (0, 0, 1), "Chest", True),
        (f"UpperArm.{suf}", (0.261 * x, 0.005, 1.385), (0.380 * x, 0.018, 1.085), (0, 1, 0), f"Shoulder.{suf}", True),
        (f"Forearm.{suf}", (0.380 * x, 0.018, 1.085), (0.415 * x, 0.027, 0.905), (0, 1, 0), f"UpperArm.{suf}", True),
        (f"Hand.{suf}", (0.415 * x, 0.027, 0.905), (0.393 * x, 0.028, 0.74), (0, 1, 0), f"Forearm.{suf}", True),
        (f"Thigh.{suf}", (0.165 * x, 0.0, 0.855), (0.183 * x, 0.015, 0.47), (0, 1, 0), "Hips", True),
        (f"Shin.{suf}", (0.183 * x, 0.015, 0.47), (0.195 * x, -0.005, 0.150), (0, 1, 0), f"Thigh.{suf}", True),
        (f"Foot.{suf}", (0.195 * x, -0.005, 0.150), (0.200 * x, 0.150, 0.065), (0, 0, 1), f"Shin.{suf}", True),
        (f"Toe.{suf}", (0.200 * x, 0.150, 0.065), (0.205 * x, 0.285, 0.055), (0, 0, 1), f"Foot.{suf}", True),
    ]


def all_bones():
    bones = list(ROOT_BONES)
    bones += side_bones("R", 1.0)
    bones += side_bones("L", -1.0)
    return bones


def build_armature():
    arm = bpy.data.armatures.new("RompiRig")
    obj = bpy.data.objects.new("RompiRig", arm)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    ebones = {}
    for name, head, tail, roll_vec, parent, deform in all_bones():
        b = arm.edit_bones.new(name)
        b.head = Vector(head)
        b.tail = Vector(tail)
        b.align_roll(Vector(roll_vec))
        b.use_deform = deform
        if parent:
            b.parent = ebones[parent]
            b.use_connect = False
        ebones[name] = b
    bpy.ops.object.mode_set(mode="OBJECT")
    arm.display_type = "STICK"
    obj.show_in_front = True
    return obj


# ----------------------------------------------------------------------------
# materials
# ----------------------------------------------------------------------------
# name, albedo, normal, rough, tint(when no albedo), metallic, rough_const
MAT_SPECS = [
    ("SharkBlue", "shark_blue_albedo.png", "shark_blue_normal.png", "shark_blue_rough.png", None, 0.0, 0.62),
    ("SharkWhite", "shark_white_albedo.png", "shark_white_normal.png", "shark_white_rough.png", None, 0.0, 0.64),
    ("SharkDark", None, None, None, (0.052, 0.064, 0.102), 0.0, 0.56),
    ("MouthDark", None, None, None, (0.070, 0.016, 0.022), 0.0, 0.45),
    ("Tooth", None, None, None, (0.82, 0.79, 0.68), 0.0, 0.28),
    ("Gum", None, None, None, (0.170, 0.036, 0.048), 0.0, 0.30),
    ("EyeDark", None, None, None, (0.006, 0.007, 0.010), 0.0, 0.11),
    ("EyeIris", None, None, None, (0.030, 0.105, 0.230), 0.0, 0.07),
    ("EyeRim", None, None, None, (0.180, 0.205, 0.250), 0.0, 0.40),
    ("EyeGlint", None, None, None, (0.95, 0.97, 1.0), 0.0, 0.10),
    ("Scar", None, None, None, (0.013, 0.020, 0.038), 0.0, 0.50),
    ("Thread", None, None, None, (0.095, 0.060, 0.030), 0.0, 0.88),
    ("Hoodie", "hoodie_albedo.png", "hoodie_normal.png", "hoodie_rough.png", None, 0.0, 0.93),
    ("HoodieRib", None, None, None, (0.0042, 0.0044, 0.0052), 0.0, 0.93),
    ("HoodieDark", None, None, None, (0.0016, 0.0017, 0.0021), 0.0, 0.94),
    ("Cord", None, None, None, (0.0065, 0.0065, 0.0075), 0.0, 0.84),
    ("Aglet", None, None, None, (0.135, 0.138, 0.152), 0.0, 0.36),
    ("Denim", "denim_albedo.png", "denim_normal.png", "denim_rough.png", None, 0.0, 0.93),
    ("DenimDark", None, None, None, (0.0020, 0.0020, 0.0024), 0.0, 0.92),
    ("ShoeWhite", "shoeleather_albedo.png", "shoeleather_normal.png", "shoeleather_rough.png", None, 0.0, 0.55),
    ("ShoeGrey", None, None, None, (0.078, 0.082, 0.094), 0.0, 0.70),
    ("ShoeDark", None, None, None, (0.016, 0.017, 0.020), 0.0, 0.48),
    ("Midsole", None, None, None, (0.360, 0.342, 0.300), 0.0, 0.68),
    ("Rubber", None, None, None, (0.020, 0.020, 0.022), 0.0, 0.85),
    ("Lace", None, None, None, (0.560, 0.540, 0.490), 0.0, 0.86),
    ("Emblem", "emblem_print.png", None, None, None, 0.0, 0.86),
]

MAT_NSTRENGTH = {
    "SharkBlue": 1.1, "SharkWhite": 1.0, "Hoodie": 1.4, "Denim": 1.8, "ShoeWhite": 0.6,
}
MAT_ALPHA = {"Emblem"}
MAT_EMISSIVE = {"EyeGlint": (0.75, 0.85, 1.0, 1.6)}


def make_materials(texdir):
    mats = {}
    for name, albedo, normal, rough, tint, metallic, rough_const in MAT_SPECS:
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        nt = mat.node_tree
        bsdf = nt.nodes.get("Principled BSDF")
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = rough_const
        if tint is not None:
            bsdf.inputs["Base Color"].default_value = (*tint, 1.0)
        if albedo:
            node = nt.nodes.new("ShaderNodeTexImage")
            node.image = bpy.data.images.load(f"{texdir}/{albedo}")
            node.location = (-420, 260)
            nt.links.new(node.outputs["Color"], bsdf.inputs["Base Color"])
            if name in MAT_ALPHA:
                nt.links.new(node.outputs["Alpha"], bsdf.inputs["Alpha"])
                try:
                    mat.surface_render_method = "BLENDED"
                except Exception:
                    pass
                for attr, val in (("blend_method", "BLEND"), ("shadow_method", "NONE")):
                    try:
                        setattr(mat, attr, val)
                    except Exception:
                        pass
        if normal:
            nnode = nt.nodes.new("ShaderNodeTexImage")
            nnode.image = bpy.data.images.load(f"{texdir}/{normal}")
            nnode.image.colorspace_settings.name = "Non-Color"
            nnode.location = (-420, -260)
            nmap = nt.nodes.new("ShaderNodeNormalMap")
            nmap.location = (-160, -260)
            nmap.inputs["Strength"].default_value = MAT_NSTRENGTH.get(name, 0.8)
            nt.links.new(nnode.outputs["Color"], nmap.inputs["Color"])
            nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
        if rough:
            rnode = nt.nodes.new("ShaderNodeTexImage")
            rnode.image = bpy.data.images.load(f"{texdir}/{rough}")
            rnode.image.colorspace_settings.name = "Non-Color"
            rnode.location = (-420, 0)
            nt.links.new(rnode.outputs["Color"], bsdf.inputs["Roughness"])
        if name in MAT_EMISSIVE:
            er, eg, eb, es = MAT_EMISSIVE[name]
            try:
                bsdf.inputs["Emission Color"].default_value = (er, eg, eb, 1.0)
                bsdf.inputs["Emission Strength"].default_value = es
            except Exception:
                pass
            if mat.node_tree.nodes.get("Principled BSDF") is not None:
                mat.use_backface_culling = True
        mats[name] = mat
    return mats


# ----------------------------------------------------------------------------
# mesh builder with per-vertex weights
# ----------------------------------------------------------------------------
class Builder:
    def __init__(self, name, mat_names):
        self.name = name
        self.verts = []
        self.faces = []
        self.fmats = []
        self.fuvs = []
        self.vweights = []
        self.mat_names = mat_names

    def v(self, p, w):
        self.verts.append((p[0], p[1], p[2]))
        self.vweights.append(w)
        return len(self.verts) - 1

    def f(self, idxs, mat, uvs=None):
        self.faces.append(tuple(idxs))
        self.fmats.append(self.mat_names.index(mat))
        self.fuvs.append(uvs)

    def add_loft(self, rings, mat, wfn, ring_params=None, cap_start=True, cap_end=True, closed=True):
        n = len(rings[0])
        base = len(self.verts)
        for ri, ring in enumerate(rings):
            prm = ring_params[ri] if ring_params is not None else None
            for p in ring:
                self.v(p, wfn(p, prm))
        seg = n if closed else n - 1
        for ri in range(len(rings) - 1):
            a = base + ri * n
            b = a + n
            for i in range(seg):
                j = (i + 1) % n
                self.f([a + i, a + j, b + j, b + i], mat)
        if cap_start:
            c = sum(rings[0], Vector()) / n
            ci = self.v(c, wfn(c, ring_params[0] if ring_params is not None else None))
            for i in range(seg):
                j = (i + 1) % n
                self.f([ci, base + j, base + i], mat)
        if cap_end:
            c = sum(rings[-1], Vector()) / n
            ci = self.v(c, wfn(c, ring_params[-1] if ring_params is not None else None))
            a = base + (len(rings) - 1) * n
            for i in range(seg):
                j = (i + 1) % n
                self.f([ci, a + i, a + j], mat)

    def add_grid(self, rows, mat, wfn, wrap_u=True, flip=False):
        """rows: list of rows of Vectors (same length). Builds smooth quad grid."""
        nv = len(rows[0])
        base = len(self.verts)
        for row in rows:
            for p in row:
                self.v(p, wfn(p, None))
        nu = len(rows)
        seg = nv if wrap_u else nv - 1
        for r in range(nu - 1):
            a = base + r * nv
            b = a + nv
            for i in range(seg):
                j = (i + 1) % nv
                if flip:
                    self.f([a + i, b + i, b + j, a + j], mat)
                else:
                    self.f([a + i, a + j, b + j, b + i], mat)

    def add_box(self, center, size, mat, wfn, rot=None):
        cx, cy, cz = center
        hx, hy, hz = size[0] / 2, size[1] / 2, size[2] / 2
        R = Euler(rot, "XYZ").to_matrix() if rot else Matrix.Identity(3)
        c = Vector(center)
        idx = []
        for dz in (-hz, hz):
            for dy in (-hy, hy):
                for dx in (-hx, hx):
                    p = c + R @ Vector((dx, dy, dz))
                    idx.append(self.v(p, wfn(p, None)))
        # idx: 0(-x,-y,-z) 1(+x,-y,-z) 2(-x,+y,-z) 3(+x,+y,-z) 4..7 top
        faces = [
            (0, 2, 3, 1),  # bottom (z-)
            (4, 5, 7, 6),  # top (z+)
            (0, 1, 5, 4),  # front y-
            (2, 6, 7, 3),  # back y+
            (0, 4, 6, 2),  # left x-
            (1, 3, 7, 5),  # right x+
        ]
        for f in faces:
            self.f([idx[i] for i in f], mat)

    def add_ellipsoid(self, center, radii, mat, wfn, rot=None, n=14, m=9, exp=2.0):
        c = Vector(center)
        R = Euler(rot, "XYZ").to_matrix() if rot else Matrix.Identity(3)
        rings = []
        for i in range(1, m):
            lat = -math.pi / 2 + i * math.pi / m
            cz = math.sin(lat)
            cr = math.cos(lat)
            ring = []
            for j in range(n):
                a = j / n * math.tau
                sx, sy = super_xy(math.cos(a), math.sin(a), exp)
                p = Vector((cr * sx * radii[0], cr * sy * radii[1], cz * radii[2]))
                ring.append(c + R @ p)
            rings.append(ring)
        self.add_loft(rings, mat, wfn, cap_start=True, cap_end=True)

    def add_torus(self, center, R_major, r_minor, mat, wfn, n=24, m=10, rot=None, squash_z=1.0, rx_scale=1.0):
        c = Vector(center)
        R = Euler(rot, "XYZ").to_matrix() if rot else Matrix.Identity(3)
        grid = []
        for i in range(n):
            a = i / n * math.tau
            row = []
            for j in range(m):
                b = j / m * math.tau
                rad = R_major + r_minor * math.cos(b)
                p = Vector((rad * math.cos(a) * rx_scale, rad * math.sin(a), r_minor * math.sin(b) * squash_z))
                row.append(c + R @ p)
            grid.append(row)
        nv = m
        base = len(self.verts)
        for row in grid:
            for p in row:
                self.v(p, wfn(p, None))
        for i in range(n):
            i2 = (i + 1) % n
            for j in range(m):
                j2 = (j + 1) % m
                self.f([base + i * nv + j, base + i2 * nv + j, base + i2 * nv + j2, base + i * nv + j2], mat)

    def finish(self, arm_obj, mats):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.verts, [], self.faces)
        mesh.validate(verbose=False)
        for mn in self.mat_names:
            mesh.materials.append(mats[mn])
        for poly, mi in zip(mesh.polygons, self.fmats):
            poly.material_index = mi
            poly.use_smooth = True
        # UV layer: custom uvs where provided, triplanar box projection otherwise
        uv_layer = mesh.uv_layers.new(name="UVMap")
        uv_scale = {
            "Emblem": 1.0,
            "SharkBlue": 1.9, "SharkWhite": 1.9, "SharkDark": 2.0, "Scar": 2.0,
            "Hoodie": 2.3, "HoodieRib": 2.3, "HoodieDark": 2.3, "Cord": 3.0, "Aglet": 3.0,
            "Denim": 2.4, "DenimDark": 2.4, "Thread": 3.0,
            "ShoeWhite": 3.2, "ShoeGrey": 3.2, "ShoeDark": 3.0, "Midsole": 2.2, "Rubber": 2.2, "Lace": 3.0,
        }
        verts = self.verts
        for pi, poly in enumerate(mesh.polygons):
            custom = self.fuvs[pi]
            mi = self.fmats[pi]
            mname = self.mat_names[mi]
            sc = uv_scale.get(mname, 1.6)
            n = poly.normal
            ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
            for li, loop_index in enumerate(poly.loop_indices):
                if custom is not None:
                    u, v = custom[li]
                else:
                    vi = mesh.loops[loop_index].vertex_index
                    x, y, z = verts[vi]
                    if az >= ax and az >= ay:
                        u, v = x * sc, y * sc
                    elif ax >= ay:
                        u, v = y * sc, z * sc
                    else:
                        u, v = x * sc, z * sc
                uv_layer.data[loop_index].uv = (u, v)
        mesh.update()
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)
        # vertex groups
        groups = {}
        for vi, wd in enumerate(self.vweights):
            for bone, w in wd.items():
                g = groups.get(bone)
                if g is None:
                    g = obj.vertex_groups.new(name=bone)
                    groups[bone] = g
                g.add([vi], w, "REPLACE")
        mod = obj.modifiers.new("Armature", "ARMATURE")
        mod.object = arm_obj
        obj.parent = arm_obj
        return obj


def super_xy(c, s, exp):
    if abs(exp - 2.0) < 1e-6:
        return c, s
    pw = 2.0 / exp
    return math.copysign(abs(c) ** pw, c), math.copysign(abs(s) ** pw, s)


def super_ring(center, rx, ry, n, exp=2.0, axis_u=Vector((1, 0, 0)), axis_v=Vector((0, 1, 0))):
    c = Vector(center)
    pts = []
    for i in range(n):
        a = i / n * math.tau
        sx, sy = super_xy(math.cos(a), math.sin(a), exp)
        pts.append(c + axis_u * (sx * rx) + axis_v * (sy * ry))
    return pts


def path_frames(points, ref_v=Vector((0, 1, 0))):
    """Return list of (center, tangent, u, v) with u x v = tangent."""
    out = []
    n = len(points)
    for i in range(n):
        if i == 0:
            t = points[1] - points[0]
        elif i == n - 1:
            t = points[-1] - points[-2]
        else:
            t = points[i + 1] - points[i - 1]
        t = t.normalized()
        u = ref_v.cross(t)
        if u.length < 1e-4:
            u = Vector((1, 0, 0)).cross(t)
        u.normalize()
        v = t.cross(u).normalized()
        out.append((points[i], t, u, v))
    return out


def loft_along(points, radii_u, radii_v, n=14, exp=2.0, ref_v=Vector((0, 1, 0))):
    frames = path_frames(points, ref_v)
    rings = []
    for i, (c, t, u, v) in enumerate(frames):
        ring = []
        for j in range(n):
            a = j / n * math.tau
            sx, sy = super_xy(math.cos(a), math.sin(a), exp)
            ring.append(c + u * (sx * radii_u[i]) + v * (sy * radii_v[i]))
        rings.append(ring)
    return rings


def newell_normal(pts):
    n = Vector((0.0, 0.0, 0.0))
    for i in range(len(pts)):
        p, q = pts[i], pts[(i + 1) % len(pts)]
        n += Vector(((p.y - q.y) * (p.z + q.z), (p.z - q.z) * (p.x + q.x), (p.x - q.x) * (p.y + q.y)))
    return n


def quad_out(b, pts, ref, mat, wfn, uvs=None):
    """Add a quad whose normal is oriented away from interior reference point `ref`."""
    ids = [b.v(p, wfn(p, None)) for p in pts]
    n = newell_normal(pts)
    c = sum(pts, Vector()) / len(pts)
    if n.dot(c - ref) < 0:
        ids.reverse()
        if uvs is not None:
            uvs = list(reversed(uvs))
    b.f(ids, mat, uvs=uvs)


def tri_out(b, pts, ref, mat, wfn):
    ids = [b.v(p, wfn(p, None)) for p in pts]
    n = (pts[1] - pts[0]).cross(pts[2] - pts[0])
    c = sum(pts, Vector()) / 3.0
    if n.dot(c - ref) < 0:
        ids.reverse()
    b.f(ids, mat)


def add_rows(b, rows, mat, wfn, wrap_cols=False, wrap_rows=False, inside=None, flip=None):
    """Shared-vertex quad sheet from a 2D array of Vectors.

    mat: material name or callable(row_index, col_index) -> name / None.
    inside: callable(center) -> interior point, used to auto-orient normals.
    """
    nr, nc = len(rows), len(rows[0])
    idx = [[b.v(rows[r][c], wfn(rows[r][c], None)) for c in range(nc)] for r in range(nr)]
    if flip is None:
        if inside is None:
            flip = False
        else:
            a, bb, d = rows[0][0], rows[0][1], rows[1][0]
            n = (bb - a).cross(d - a)
            ctr = (a + bb + d + rows[1][1]) / 4.0
            flip = n.dot(ctr - inside(ctr)) < 0
    n_r = nr if wrap_rows else nr - 1
    n_c = nc if wrap_cols else nc - 1
    for r in range(n_r):
        r2 = (r + 1) % nr
        for c in range(n_c):
            c2 = (c + 1) % nc
            name = mat(r, c) if callable(mat) else mat
            if name is None:
                continue
            if flip:
                ids = [idx[r][c], idx[r2][c], idx[r2][c2], idx[r][c2]]
            else:
                ids = [idx[r][c], idx[r][c2], idx[r2][c2], idx[r2][c]]
            b.f(ids, name)
    return idx


def sample_cols(table, x):
    """table rows: (key, v1, v2, ...) ascending in key -> tuple of smooth values at x."""
    out = []
    for c in range(1, len(table[0])):
        out.append(smooth_table([(row[0], row[c]) for row in table], x))
    return out


def smooth_table(table, x):
    """Smooth (Catmull-Rom style) 1D lookup over [(x, y), ...] ascending in x."""
    n = len(table)
    if x <= table[0][0]:
        return table[0][1]
    if x >= table[-1][0]:
        return table[-1][1]
    i = 0
    while i < n - 2 and x > table[i + 1][0]:
        i += 1
    x0, y0 = table[i]
    x1, y1 = table[i + 1]
    h = x1 - x0
    t = (x - x0) / h

    def slope(k):
        if k == 0:
            return (table[1][1] - table[0][1]) / (table[1][0] - table[0][0])
        if k == n - 1:
            return (table[-1][1] - table[-2][1]) / (table[-1][0] - table[-2][0])
        return (table[k + 1][1] - table[k - 1][1]) / (table[k + 1][0] - table[k - 1][0])

    m0 = slope(i) * h
    m1 = slope(i + 1) * h
    t2, t3 = t * t, t * t * t
    return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * m1


def catmull(points, samples_per_seg=5):
    pts = [Vector(p) for p in points]
    if len(pts) < 3:
        return pts
    ext = [pts[0] + (pts[0] - pts[1])] + pts + [pts[-1] + (pts[-1] - pts[-2])]
    out = []
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        for k in range(samples_per_seg):
            t = k / samples_per_seg
            t2, t3 = t * t, t * t * t
            p = 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
            out.append(p)
    out.append(pts[-1])
    return out


def sines(x, y=0.0, z=0.0, seed=0.0):
    """Smooth deterministic pseudo-noise in roughly [-1, 1] from sines."""
    return (
        0.42 * math.sin(x * 1.0 + y * 0.73 + z * 0.61 + seed * 1.31)
        + 0.28 * math.sin(x * 1.93 - y * 1.31 + z * 1.07 + seed * 2.17)
        + 0.18 * math.sin(x * 3.17 + y * 2.29 - z * 1.79 + seed * 3.71)
        + 0.12 * math.sin(x * 5.53 - y * 4.01 + z * 3.11 + seed * 5.03)
    )


def resample_catmull(points, count):
    """Evenly-sample a Catmull-Rom spline through `points` at `count` stations."""
    dense = catmull(points, 10)
    if len(dense) == count:
        return dense
    out = []
    n = len(dense) - 1
    for i in range(count):
        f = i / (count - 1) * n
        k = min(n - 1, int(f))
        t = f - k
        out.append(dense[k].lerp(dense[k + 1], t))
    return out


def frame_ring(center, axis, normal_ref, rx, ry, n, exp=2.0, phase=0.0):
    """Ring of n points around `center` perpendicular to `axis`.

    Local u = normalize(normal_ref x axis), v = axis x u, so u x v = axis and
    points run CCW when viewed from +axis; safe for Builder.add_loft.
    """
    c = Vector(center)
    t = Vector(axis).normalized()
    u = Vector(normal_ref).cross(t)
    if u.length < 1e-6:
        u = Vector((1, 0, 0)).cross(t)
    u.normalize()
    v = t.cross(u).normalized()
    pts = []
    for j in range(n):
        a = j / n * math.tau + phase
        sx, sy = super_xy(math.cos(a), math.sin(a), exp)
        pts.append(c + u * (sx * rx) + v * (sy * ry))
    return pts


def trough_grid(b, rows, mat_fn, wfn, ref_fn, wrap=False):
    """Multi-material shared-vertex quad grid with auto outward orientation.
    wrap=True closes the last column back onto the first (full rings)."""
    nr, nc = len(rows), len(rows[0])
    idx = [[b.v(rows[r][c], wfn(rows[r][c], None)) for c in range(nc)] for r in range(nr)]
    n_c = nc if wrap else nc - 1
    for r in range(nr - 1):
        for c in range(n_c):
            c2 = (c + 1) % nc
            name = mat_fn(r, c) if callable(mat_fn) else mat_fn
            if name is None:
                continue
            pts = [rows[r][c], rows[r][c2], rows[r + 1][c2], rows[r + 1][c]]
            ids = [idx[r][c], idx[r][c2], idx[r + 1][c2], idx[r + 1][c]]
            cen = sum(pts, Vector()) / 4.0
            if newell_normal(pts).dot(cen - ref_fn(cen)) < 0:
                ids.reverse()
            b.f(ids, name)
    return idx


# ----------------------------------------------------------------------------
# weight functions
# ----------------------------------------------------------------------------
def torso_w(p, _=None):
    z = p[2]
    t1 = smoothstep(0.90, 1.07, z)
    t2 = smoothstep(1.17, 1.34, z)
    return w_norm({"Hips": 1 - t1, "Spine": t1 * (1 - t2), "Chest": t1 * t2})


def neck_w(p, _=None):
    z = p[2]
    a = smoothstep(1.44, 1.52, z)
    b = smoothstep(1.54, 1.62, z)
    return w_norm({"Chest": 1 - a, "Neck": a * (1 - b), "Head": a * b})


def hood_w(p, _=None):
    """Hood roll / pouch: mostly on the chest, a little neck follow."""
    z = p[2]
    n = smoothstep(1.40, 1.62, z) * 0.30
    return w_norm({"Chest": 1 - n, "Neck": n})


def head_w(_p=None, _=None):
    return {"Head": 1.0}


def chest_w(_p=None, _=None):
    return {"Chest": 1.0}


def arm_w(suf):
    sh, ua, fa, hd = f"Shoulder.{suf}", f"UpperArm.{suf}", f"Forearm.{suf}", f"Hand.{suf}"

    def f(p, t):
        k = smoothstep(0.42, 0.60, t)
        h = smoothstep(0.90, 1.0, t)
        s = 1.0 - smoothstep(0.0, 0.14, t)
        upper = (1 - k) * (1 - s)
        return w_norm({"Chest": s * 0.3, sh: s * 0.7, ua: upper, fa: k * (1 - h), hd: h})
    return f


def hand_w(suf):
    return lambda p, _=None: {f"Hand.{suf}": 1.0}


def leg_w(suf):
    th, sn, ft = f"Thigh.{suf}", f"Shin.{suf}", f"Foot.{suf}"

    def f(p, t):
        hip = 1.0 - smoothstep(0.0, 0.10, t)
        k = smoothstep(0.45, 0.62, t)
        ank = smoothstep(0.88, 1.0, t)
        return w_norm({"Hips": hip * 0.9, th: (1 - hip) * (1 - k), sn: k * (1 - ank), ft: k * ank})
    return f


def sleeve_w(suf):
    """Oversized hoodie sleeve: Chest/Shoulder at the cap, UpperArm to elbow,
    Forearm to the cuff, a hint of Hand right at the wrist so the ribbed cuff flexes."""
    sh, ua, fa, hd = f"Shoulder.{suf}", f"UpperArm.{suf}", f"Forearm.{suf}", f"Hand.{suf}"

    def f(p, t):
        t = max(-0.2, min(1.06, t))
        s = 1.0 - smoothstep(0.0, 0.16, t)
        k = smoothstep(0.40, 0.62, t)
        h = smoothstep(0.90, 1.04, t) * 0.32
        return w_norm({"Chest": s * 0.22, sh: s * 0.78, ua: (1 - s) * (1 - k),
                       fa: (1 - s) * k * (1 - h), hd: (1 - s) * k * h})
    return f


def pants_w(suf):
    """Baggy cargo pants: Hips at the seat, Thigh to the knee, Shin to the cuff."""
    th, sn = f"Thigh.{suf}", f"Shin.{suf}"

    def f(p, t):
        hip = 1.0 - smoothstep(0.0, 0.10, t)
        k = smoothstep(0.47, 0.63, t)
        return w_norm({"Hips": hip * 0.92, th: (1 - hip) * (1 - k), sn: k})
    return f


def shoe_w(suf):
    """Chunky low-top sneaker: Shin at the collar, Toe at the ball."""
    sn, ft, toe = f"Shin.{suf}", f"Foot.{suf}", f"Toe.{suf}"

    def f(p, _=None):
        z, y = p[2], p[1]
        shin = smoothstep(0.155, 0.225, z) * 0.85
        toe_w = smoothstep(0.115, 0.225, y) * 0.95
        return w_norm({sn: shin, ft: (1 - shin) * (1 - toe_w), toe: (1 - shin) * toe_w})
    return f


def scarf_tail_w(_p, t):
    a = smoothstep(0.24, 0.40, t)
    b = smoothstep(0.58, 0.74, t)
    return w_norm({"Scarf1": 1 - a, "Scarf2": a * (1 - b), "Scarf3": a * b})

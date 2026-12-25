"""Procedural skeletal animation clips for Rompi.

Every clip is authored as a function of time returning Euler angles (degrees)
for each pose bone. Keys are baked at 30 Hz and exported by glTF.
Conventions (see probe): spine chain +rx = lean back, -rx = forward;
thighs +rx = swing forward; shins -rx = knee flex; feet +rx = toes up;
arms +rx = swing forward, raise = abduction from the A-pose.
"""
import math
import bpy

FPS = 60
KEY_STEP = 2


def wrap_pi(x):
    return (x + math.pi) % (2 * math.pi) - math.pi


def bump(x, c, w):
    return math.exp(-(wrap_pi(x - c) / w) ** 2)


def ss(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a + 1e-12)))
    return t * t * (3 - 2 * t)


def lerp(a, b, t):
    return a + (b - a) * t


def side_rot(side, rx, raise_=0.0, twist=0.0):
    rz = -raise_ if side == "R" else raise_
    return (rx, twist, rz)


def set_arm(p, side, rx, raise_=0.0, twist=0.0, fore=0.0, hand=0.0):
    p["UpperArm." + side] = side_rot(side, rx, raise_, twist)
    p["Forearm." + side] = (fore, 0.0, 0.0)
    p["Hand." + side] = (hand, 0.0, 0.0)


def set_leg(p, side, thigh, shin, foot=0.0, toe=0.0, spread=0.0, twist=0.0):
    rz = -spread if side == "R" else spread
    p["Thigh." + side] = (thigh, twist, rz)
    p["Shin." + side] = (shin, 0.0, 0.0)
    p["Foot." + side] = (foot, 0.0, 0.0)
    p["Toe." + side] = (toe, 0.0, 0.0)


def set_scarf(p, s1, s2, s3, side_a=0.0, side_b=0.0, side_c=0.0):
    p["Scarf1"] = (s1, 0.0, side_a)
    p["Scarf2"] = (s2, 0.0, side_b)
    p["Scarf3"] = (s3, 0.0, side_c)


def blend_pose(a, b, t):
    out = {}
    keys = set(a.keys()) | set(b.keys())
    for k in keys:
        va = a.get(k, (0.0, 0.0, 0.0))
        vb = b.get(k, (0.0, 0.0, 0.0))
        out[k] = tuple(va[i] + (vb[i] - va[i]) * t for i in range(len(va)))
    return out


def keyed_clip(keys, ease=True):
    """keys: list of (time_seconds, pose_dict) sorted."""
    def fn(t):
        if t <= keys[0][0]:
            return keys[0][1]
        if t >= keys[-1][0]:
            return keys[-1][1]
        for i in range(len(keys) - 1):
            t0, p0 = keys[i]
            t1, p1 = keys[i + 1]
            if t0 <= t <= t1:
                u = (t - t0) / (t1 - t0)
                if ease:
                    u = u * u * (3 - 2 * u)
                return blend_pose(p0, p1, u)
        return keys[-1][1]
    return fn


# ----------------------------------------------------------------------------
# IDLE
# ----------------------------------------------------------------------------
def idle_pose(t):
    p = {}
    w = math.tau / 4.0
    br = math.sin(w * t)
    slow = math.sin(w * t * 0.5)
    p["Hips"] = (-1.2 + 0.5 * br, 2.2 * slow, 0.8 * slow)
    p["Spine"] = (-1.6 + 0.7 * br, -1.2 * slow, 0.0)
    p["Chest"] = (0.8 + 1.5 * br, -1.8 * slow, 0.0)
    p["Neck"] = (-2.0 + 0.5 * br, 2.0 * math.sin(w * t * 0.25), 0.0)
    p["Head"] = (3.0 - 0.7 * br, 6.0 * math.sin(w * t * 0.25 + 1.0), 1.5 * slow)
    p["_loc"] = (0.012 * slow, 0.0, -0.004 + 0.006 * br)
    for side, ph in (("R", 0.0), ("L", math.pi)):
        set_arm(p, side, 5 + 2.5 * math.sin(w * t * 0.5 + ph), -5 + 2.0 * br, 0.0, 17 + 2.5 * br, 0.0)
        p["Shoulder." + side] = (0, 0, 0)
        spread = 4.0
        set_leg(p, side, 2.0, -4.0, 2.0, 0.0, spread=spread)
    set_scarf(p, 4 + 3 * math.sin(w * t * 1.5), 3 + 4 * math.sin(w * t * 1.5 + 0.8),
              2 + 5 * math.sin(w * t * 1.5 + 1.6), 4 * math.sin(w * t * 0.75), 5 * math.sin(w * t * 0.75 + 0.6),
              6 * math.sin(w * t * 0.75 + 1.2))
    return p


# ----------------------------------------------------------------------------
# RUN
# ----------------------------------------------------------------------------
RUN_T = 0.58


def run_pose(t):
    p = {}
    ph = math.tau * (t / RUN_T)
    s1 = math.sin(ph)
    c2 = math.cos(2 * ph - 0.7)
    p["Hips"] = (-7.5 + 1.0 * math.sin(2 * ph), -8.0 * s1, 2.6 * s1 + 1.2)
    p["Spine"] = (-8.0 + 1.5 * math.sin(2 * ph + 0.3), 7.5 * s1, -1.5 * s1)
    p["Chest"] = (-6.0 + 1.2 * math.sin(2 * ph + 0.5), 10.0 * s1, -1.0 * s1)
    p["Neck"] = (8.0 + 1.0 * math.sin(2 * ph), -4.5 * s1, 0.0)
    p["Head"] = (7.5 + 1.5 * math.sin(2 * ph + 0.4), -5.5 * s1, 0.0)
    p["_loc"] = (0.022 * s1, 0.0, 0.044 * c2 + 0.012)

    for side, off in (("R", 0.0), ("L", math.pi)):
        a = ph + off
        thigh = 12 + 48 * math.sin(a)
        shin = -(14 + 98 * bump(a, 1.22 * math.pi, 0.72) + 28 * bump(a, 0.26 * math.pi, 0.5))
        foot = 8 + 17 * math.sin(a + 0.9)
        toe = max(0.0, 16 * math.sin(a - 0.6))
        set_leg(p, side, thigh, shin, foot, toe, spread=3.0)
        arx = -10 - 45 * math.sin(a)
        fore = 84 - 17 * math.sin(a)
        set_arm(p, side, arx, -7 + 3.0 * abs(math.sin(a)), 0.0, fore, 0.0)
        p["Shoulder." + side] = (0.0, 5.0 * math.sin(a), 0.0)

    set_scarf(p, 16 + 6 * math.sin(2 * ph + 0.0), 6 + 5 * math.sin(2 * ph + 0.9), 4 + 6 * math.sin(2 * ph + 1.7),
              6 * math.sin(ph), 8 * math.sin(ph + 0.7), 10 * math.sin(ph + 1.4))
    return p


# ----------------------------------------------------------------------------
# JUMP / LAND
# ----------------------------------------------------------------------------
def _jump_key_poses():
    k = []
    p = {}
    p["Hips"] = (-4, 0, 0); p["Spine"] = (-8, 0, 0); p["Chest"] = (-4, 0, 0); p["Head"] = (8, 0, 0)
    p["_loc"] = (0.0, 0.0, 0.03)
    set_leg(p, "R", 50, -38, -22, 8, spread=4); set_leg(p, "L", -24, -58, -28, 10, spread=4)
    set_arm(p, "R", 78, 6, 0, 38, 0); set_arm(p, "L", -48, -6, 0, 42, 0)
    set_scarf(p, 12, 5, 4)
    k.append((0.00, p))

    p = {}
    p["Hips"] = (-2, 0, 0); p["Spine"] = (-4, 0, 0); p["Chest"] = (2, 0, 0); p["Head"] = (2, 0, 0)
    p["_loc"] = (0.0, 0.0, 0.05)
    set_leg(p, "R", 72, -102, -18, 0, spread=7); set_leg(p, "L", 52, -88, -16, 0, spread=7)
    set_arm(p, "R", -34, 42, 0, 32, 0); set_arm(p, "L", -28, 46, 0, 36, 0)
    set_scarf(p, 22, 8, 6)
    k.append((0.22, p))

    p = {}
    p["Hips"] = (0, 0, 0); p["Spine"] = (0, 0, 0); p["Chest"] = (4, 0, 0); p["Head"] = (0, 0, 0)
    p["_loc"] = (0.0, 0.0, 0.06)
    set_leg(p, "R", 62, -86, -12, 0, spread=8); set_leg(p, "L", 44, -74, -12, 0, spread=8)
    set_arm(p, "R", 4, 55, 0, 28, 0); set_arm(p, "L", 10, 58, 0, 30, 0)
    set_scarf(p, 26, 9, 7, 0, 0, 0)
    k.append((0.50, p))

    p = {}
    p["Hips"] = (-4, 0, 0); p["Spine"] = (-6, 0, 0); p["Chest"] = (-2, 0, 0); p["Head"] = (6, 0, 0)
    p["_loc"] = (0.0, 0.0, 0.02)
    set_leg(p, "R", 28, -34, -14, 0, spread=5); set_leg(p, "L", 20, -28, -12, 0, spread=5)
    set_arm(p, "R", 22, 38, 0, 30, 0); set_arm(p, "L", 18, 42, 0, 32, 0)
    set_scarf(p, 30, 10, 8)
    k.append((0.82, p))

    p = {}
    p["Hips"] = (-8, 0, 0); p["Spine"] = (-10, 0, 0); p["Chest"] = (-6, 0, 0); p["Head"] = (10, 0, 0)
    p["_loc"] = (0.0, 0.0, 0.0)
    set_leg(p, "R", 20, -20, 10, 0, spread=4); set_leg(p, "L", 16, -18, 10, 0, spread=4)
    set_arm(p, "R", 32, 6, 0, 34, 0); set_arm(p, "L", 28, 8, 0, 36, 0)
    set_scarf(p, 18, 7, 5)
    k.append((1.0, p))
    return k


jump_pose = keyed_clip(_jump_key_poses())


def _land_key_poses():
    k = []
    p = {}
    p["Hips"] = (-14, 0, 0); p["Spine"] = (-18, 0, 0); p["Chest"] = (-10, 0, 0); p["Neck"] = (6, 0, 0); p["Head"] = (16, 0, 0)
    p["_loc"] = (0.0, 0.02, -0.17)
    set_leg(p, "R", 48, -82, 24, 0, spread=7); set_leg(p, "L", 42, -74, 22, 0, spread=7)
    set_arm(p, "R", 40, 10, 0, 42, 0); set_arm(p, "L", 44, 6, 0, 40, 0)
    set_scarf(p, 8, 3, 2)
    k.append((0.0, p))

    p = {}
    p["Hips"] = (-10, 0, 0); p["Spine"] = (-12, 0, 0); p["Chest"] = (-8, 0, 0); p["Neck"] = (6, 0, 0); p["Head"] = (12, 0, 0)
    p["_loc"] = (0.0, 0.01, -0.07)
    set_leg(p, "R", 26, -44, 12, 0, spread=4); set_leg(p, "L", 22, -38, 10, 0, spread=4)
    set_arm(p, "R", 18, -8, 0, 60, 0); set_arm(p, "L", 20, -10, 0, 58, 0)
    set_scarf(p, 14, 5, 4)
    k.append((0.42, p))

    k.append((1.0, run_pose(0.0)))
    return k


land_pose = keyed_clip(_land_key_poses())


# ----------------------------------------------------------------------------
# SLIDE
# ----------------------------------------------------------------------------
SLIDE_T = 0.95


def slide_pose(t):
    p = {}
    w = math.tau * (t / SLIDE_T)
    flut = math.sin(w)
    flut2 = math.sin(w * 2.0 + 0.5)
    vib = 0.8 * math.sin(w * 4.0)
    p["Hips"] = (53 + vib, -12, 3 + 1.2 * flut)
    p["Spine"] = (13, 8, -2)
    p["Chest"] = (9 + 1.5 * flut, 14, -2)
    p["Neck"] = (-26, -3, 0)
    p["Head"] = (-33 + 1.2 * flut2, -8, 2)
    p["_loc"] = (0.02, -0.05, -0.675 + 0.012 * math.sin(w * 2.0))
    # extended right leg, folded left leg
    set_leg(p, "R", 38 + vib, -6, -26, 0, spread=4)
    set_leg(p, "L", 8 - vib, -108, -6, 0, spread=12)
    # right hand braced behind on the road, left arm forward
    set_arm(p, "R", -58, -18, -10, 14, 0)
    set_arm(p, "L", 34, 4, 0, 46, 0)
    p["Shoulder.R"] = (0, 0, 0)
    p["Shoulder.L"] = (0, 4, 0)
    set_scarf(p, 24 + 6 * flut, 9 + 6 * math.sin(w + 0.9), 6 + 7 * math.sin(w + 1.8),
              7 * flut, 9 * math.sin(w + 0.6), 11 * math.sin(w + 1.2))
    return p


# ----------------------------------------------------------------------------
# BOOST
# ----------------------------------------------------------------------------
def _boost_key_poses():
    k = []
    # wind-up
    p = {}
    p["Hips"] = (-10, 0, 0); p["Spine"] = (-15, 0, 0); p["Chest"] = (-10, 0, 0); p["Neck"] = (4, 0, 0); p["Head"] = (8, 0, 0)
    p["_loc"] = (0.0, 0.03, -0.15)
    set_leg(p, "R", 42, -74, 22, 0, spread=8); set_leg(p, "L", 38, -68, 20, 0, spread=8)
    set_arm(p, "R", -52, -18, 0, 72, 0); set_arm(p, "L", -52, -18, 0, 72, 0)
    set_scarf(p, 4, 2, 0)
    k.append((0.0, p))

    # double-biceps roar
    p = {}
    p["Hips"] = (2, 0, 0); p["Spine"] = (7, 0, 0); p["Chest"] = (17, 0, 0); p["Neck"] = (-2, 0, 0); p["Head"] = (16, 0, 0)
    p["_loc"] = (0.0, -0.02, 0.035)
    set_leg(p, "R", 6, -8, 0, 0, spread=15); set_leg(p, "L", 6, -8, 0, 0, spread=15)
    set_arm(p, "R", -4, 72, -14, 104, 0); set_arm(p, "L", -4, 72, 14, 104, 0)
    p["Shoulder.R"] = (0, 0, -16); p["Shoulder.L"] = (0, 0, 16)
    set_scarf(p, 16, 7, 5)
    k.append((0.22, p))

    # pulse 1
    p2 = {kk: vv for kk, vv in p.items()}
    p2["Chest"] = (20, 0, 2); p2["Head"] = (22, 0, 0)
    p2["_loc"] = (0.0, -0.02, 0.05)
    set_arm(p2, "R", -2, 76, -10, 98, 0); set_arm(p2, "L", -2, 76, 10, 98, 0)
    set_scarf(p2, 19, 8, 6)
    k.append((0.50, p2))

    # pulse 2
    p3 = {kk: vv for kk, vv in p.items()}
    p3["Chest"] = (19, 0, -2); p3["Head"] = (20, 0, 0)
    p3["_loc"] = (0.0, -0.02, 0.045)
    set_arm(p3, "R", -4, 73, -14, 104, 0); set_arm(p3, "L", -4, 73, 14, 104, 0)
    k.append((0.72, p3))

    # power crouch -> dash launch
    p = {}
    p["Hips"] = (-12, 0, 0); p["Spine"] = (-20, 0, 0); p["Chest"] = (-12, 0, 0); p["Neck"] = (8, 0, 0); p["Head"] = (14, 0, 0)
    p["_loc"] = (0.0, 0.05, -0.10)
    set_leg(p, "R", 52, -72, 8, 0, spread=6); set_leg(p, "L", -34, -30, -24, 10, spread=6)
    set_arm(p, "R", -64, -16, 0, 24, 0); set_arm(p, "L", -58, -14, 0, 30, 0)
    set_scarf(p, 10, 4, 3)
    k.append((0.92, p))

    # surge into the run cycle
    p = run_pose(0.0)
    p = {kk: vv for kk, vv in p.items()}
    p["Spine"] = (-22, 7.5 * math.sin(0), 0); p["Chest"] = (-12, 0, 0)
    p["_loc"] = (0.0, 0.0, 0.01)
    set_scarf(p, 7, 4, 3)
    k.append((1.15, p))
    k.append((1.40, run_pose(0.0)))
    return k


_boost_raw = keyed_clip(_boost_key_poses())


def boost_pose(t):
    p = _boost_raw(t)
    # high-frequency flex vibration while roaring
    amp = ss(0.16, 0.24, t) * (1.0 - ss(0.74, 0.86, t))
    if amp > 0.001:
        p = {kk: vv for kk, vv in p.items()}
        sh = math.sin(t * 55.0) * amp
        sh2 = math.sin(t * 47.0 + 1.0) * amp
        for b in ("Chest", "Spine"):
            rx, ry, rz = p[b]
            p[b] = (rx + 1.2 * sh, ry, rz + 1.6 * sh2)
        for b, sgn in (("UpperArm.R", 1), ("UpperArm.L", -1)):
            rx, ry, rz = p[b]
            p[b] = (rx + 2.0 * sh2, ry, rz + 2.5 * sgn * sh)
        for b in ("Forearm.R", "Forearm.L"):
            rx, ry, rz = p[b]
            p[b] = (rx + 3.0 * sh, ry, rz)
        p["Head"] = (p["Head"][0] + 2.0 * sh, p["Head"][1], p["Head"][2] + 1.5 * sh2)
    return p


# ----------------------------------------------------------------------------
# DEATH
# ----------------------------------------------------------------------------
def _death_key_poses():
    k = []
    p = {}
    p["Hips"] = (4, 0, 0); p["Spine"] = (-22, 0, 0); p["Chest"] = (-18, 0, 0); p["Neck"] = (12, 0, 0); p["Head"] = (24, 0, 0)
    p["_loc"] = (0.0, -0.03, 0.0)
    set_leg(p, "R", 34, -26, -8, 0, spread=6); set_leg(p, "L", 12, -16, 0, 0, spread=6)
    set_arm(p, "R", 66, 20, 0, 34, 0); set_arm(p, "L", 58, 26, 0, 40, 0)
    set_scarf(p, 16, 6, 4)
    k.append((0.0, p))

    p = {}
    p["Hips"] = (24, 0, -4); p["Spine"] = (-8, 0, 0); p["Chest"] = (-10, 0, 0); p["Neck"] = (8, 0, 0); p["Head"] = (28, 0, 0)
    p["_loc"] = (0.02, -0.17, 0.02)
    set_leg(p, "R", 56, -52, -16, 0, spread=8); set_leg(p, "L", 28, -62, -10, 0, spread=8)
    set_arm(p, "R", 94, 34, 0, 22, 0); set_arm(p, "L", 70, 52, 0, 46, 0)
    set_scarf(p, 24, 9, 6)
    k.append((0.18, p))

    p = {}
    p["Hips"] = (60, 0, -6); p["Spine"] = (4, 0, 0); p["Chest"] = (6, 0, 0); p["Neck"] = (2, 0, 0); p["Head"] = (20, 0, 0)
    p["_loc"] = (0.03, -0.33, -0.22)
    set_leg(p, "R", 46, -76, -10, 0, spread=10); set_leg(p, "L", 74, -96, -4, 0, spread=12)
    set_arm(p, "R", -34, 56, 0, 26, 0); set_arm(p, "L", -18, 62, 0, 30, 0)
    set_scarf(p, 18, 7, 5)
    k.append((0.48, p))

    p = {}
    p["Hips"] = (84, 0, -4); p["Spine"] = (6, 0, 0); p["Chest"] = (8, 0, 0); p["Neck"] = (-4, 0, 0); p["Head"] = (12, 0, 0)
    p["_loc"] = (0.03, -0.43, -0.79)
    set_leg(p, "R", 22, -58, -10, 0, spread=12); set_leg(p, "L", 48, -88, 0, 0, spread=14)
    set_arm(p, "R", -46, 48, 0, 18, 0); set_arm(p, "L", -38, 58, 0, 22, 0)
    set_scarf(p, 8, 3, 2)
    k.append((0.78, p))

    p = {}
    p["Hips"] = (86, 0, -5); p["Spine"] = (4, 0, 0); p["Chest"] = (4, 0, 0); p["Neck"] = (-2, 0, 0); p["Head"] = (10, 0, 4)
    p["_loc"] = (0.03, -0.44, -0.76)
    set_leg(p, "R", 26, -50, -14, 0, spread=12); set_leg(p, "L", 54, -84, -4, 0, spread=14)
    set_arm(p, "R", -48, 50, 0, 20, 0); set_arm(p, "L", -40, 56, 0, 20, 0)
    k.append((0.90, p))

    p = {}
    p["Hips"] = (88, -3, -6); p["Spine"] = (3, 0, 0); p["Chest"] = (3, 0, 0); p["Neck"] = (-1, 0, 0); p["Head"] = (9, -18, 8)
    p["_loc"] = (0.03, -0.45, -0.815)
    set_leg(p, "R", 18, -46, -18, 0, spread=13); set_leg(p, "L", 56, -80, -5, 0, spread=15)
    set_arm(p, "R", -50, 42, 0, 12, 0); set_arm(p, "L", -42, 62, 0, 26, 0)
    set_scarf(p, 0, 0, 0)
    k.append((1.08, p))

    p2 = {kk: vv for kk, vv in p.items()}
    p2["Head"] = (8, -20, 9)
    k.append((1.45, p2))
    return k


death_pose = keyed_clip(_death_key_poses())

# name, duration, loop, pose function
CLIPS = [
    ("Idle", 4.0, True, idle_pose),
    ("Run", RUN_T, True, run_pose),
    ("Jump", 0.80, False, jump_pose),
    ("Land", 0.30, False, land_pose),
    ("Slide", SLIDE_T, True, slide_pose),
    ("Boost", 1.40, False, boost_pose),
    ("Death", 1.45, False, death_pose),
]


# ----------------------------------------------------------------------------
# baking into Blender actions
# ----------------------------------------------------------------------------
def iter_fcurves(act):
    try:
        if len(act.fcurves):
            return list(act.fcurves)
    except Exception:
        pass
    out = []
    try:
        for layer in act.layers:
            for strip in layer.strips:
                for cb in strip.channelbags:
                    out.extend(cb.fcurves)
    except Exception:
        pass
    return out


def apply_pose(rig, pose):
    for pb in rig.pose.bones:
        pb.rotation_mode = "XYZ"
        r = pose.get(pb.name, (0.0, 0.0, 0.0))
        pb.rotation_euler = (math.radians(r[0]), math.radians(r[1]), math.radians(r[2]))
        pb.location = (0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)
    loc = pose.get("_loc", (0.0, 0.0, 0.0))
    hips = rig.pose.bones["Hips"]
    # bone-local: x=world X, y=world Z (up), z=-world Y (back)
    hips.location = (loc[0], loc[2], -loc[1])


def bake_actions(rig):
    if rig.animation_data is None:
        rig.animation_data_create()
    bone_names = [pb.name for pb in rig.pose.bones]
    actions = {}
    for name, duration, loop, fn in CLIPS:
        act = bpy.data.actions.new(name)
        rig.animation_data.action = act
        # slotted actions (Blender 4.4+): bind the rig to a slot
        try:
            if hasattr(act, "slots") and rig.animation_data.action_slot is None:
                slot = act.slots.new(id_type="OBJECT", name=rig.name)
                rig.animation_data.action_slot = slot
        except Exception:
            pass
        nframes = int(round(duration * FPS))
        frames = list(range(0, nframes + 1, KEY_STEP))
        if frames[-1] != nframes:
            frames.append(nframes)
        for f in frames:
            t = f / FPS
            if loop and f == nframes:
                t = 0.0
            pose = fn(t)
            apply_pose(rig, pose)
            for bname in bone_names:
                pb = rig.pose.bones[bname]
                pb.keyframe_insert("rotation_euler", frame=f)
            rig.pose.bones["Hips"].keyframe_insert("location", frame=f)
        for fc in iter_fcurves(act):
            for kp in fc.keyframe_points:
                kp.interpolation = "LINEAR"
            fc.update()
        try:
            act.use_frame_range = True
            act.frame_start = 0
            act.frame_end = nframes
        except Exception:
            pass
        actions[name] = act
        print(f"  baked {name}: {duration:.2f}s ({nframes} frames)")
    rig.animation_data.action = actions["Idle"]
    return actions

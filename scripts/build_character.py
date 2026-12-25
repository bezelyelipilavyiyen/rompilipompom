"""
ROMPILIPOMPOM — character builder (Blender 5.x headless).

Builds "Rompi": a stylized streetwear shark — oversized black hoodie with
crown-R prints, baggy cargo pants, chunky low-top sneakers and a big shark
head with a dorsal fin.
Produces a skinned, rigged GLB with procedural skeletal animations:
Idle, Run, Jump, Land, Slide, Boost, Death.

Run:
  blender --background --python scripts/build_character.py
  blender --background --python scripts/build_character.py -- --preview

Output: public/assets/models/character.glb
"""
import bpy
import math
import os
import sys
from mathutils import Vector, Euler

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts", "char"))
TEXDIR = os.path.join(ROOT, "scripts", "src_textures")
PUBTEX = os.path.join(ROOT, "public", "assets", "textures")
OUT_DIR = os.path.join(ROOT, "public", "assets", "models")
PREVIEW_DIR = os.path.join(os.environ.get("TEMP", os.path.join(ROOT, ".tmp")), "rompi_previews")
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(PREVIEW_DIR, exist_ok=True)

PREVIEW = "--preview" in sys.argv

import rig as rigmod
import geo_body
import geo_head
import anim

# ----------------------------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 60
scene.unit_settings.system = "METRIC"
coll = scene.collection

mats = rigmod.make_materials(TEXDIR)
mat_names = [m[0] for m in rigmod.MAT_SPECS]
arm_obj = rigmod.build_armature()

pc = geo_body.PartCollector(mat_names)
geo_body.build_torso(pc)
for s, suf in ((1, "R"), (-1, "L")):
    geo_body.build_arm(pc, s, suf)
geo_body.build_pelvis_and_legs(pc)
geo_body.build_shoes(pc)
geo_head.build_head(pc)

objs = []
for name, builder in pc.builders.items():
    obj = builder.finish(arm_obj, mats)
    objs.append(obj)
    print(f"mesh {name}: {len(builder.verts)} verts, {len(builder.faces)} faces")

print("baking animations...")
actions = anim.bake_actions(arm_obj)

# back to rest pose for export base
anim.apply_pose(arm_obj, {})
scene.frame_set(0)

# ----------------------------------------------------------------------------
# export GLB
# ----------------------------------------------------------------------------
out_path = os.path.join(OUT_DIR, "character.glb")
bpy.ops.object.select_all(action="DESELECT")
arm_obj.select_set(True)
for o in objs:
    o.select_set(True)
bpy.context.view_layer.objects.active = arm_obj

op = bpy.ops.export_scene.gltf
valid = set(op.get_rna_type().properties.keys())
desired = dict(
    filepath=out_path,
    export_format="GLB",
    use_selection=True,
    export_apply=False,
    export_yup=True,
    export_texcoords=True,
    export_normals=True,
    export_tangents=False,
    export_materials="EXPORT",
    export_image_format="AUTO",
    export_skins=True,
    export_animations=True,
    export_animation_mode="ACTIONS",
    export_force_sampling=True,
    export_frame_step=1,
    export_optimize_animation_size=False,
    export_rest_position_armature=True,
    export_anim_single_armature=True,
    export_reset_pose_bones=True,
    export_def_bones=False,
    export_cameras=False,
    export_lights=False,
    export_extras=False,
    export_morph=False,
    export_nla_strips=False,
    export_bake_animation=False,
    export_draco_mesh_compression_enable=True,
    export_draco_mesh_compression_level=6,
    export_draco_position_quantization=14,
    export_draco_normal_quantization=10,
    export_draco_texcoord_quantization=12,
    export_draco_color_quantization=10,
    export_draco_generic_quantization=12,
)
kwargs = {k: v for k, v in desired.items() if k in valid and k != "filepath"}
print("export kwargs:", sorted(kwargs.keys()))
op(filepath=out_path, **kwargs)
print("wrote", out_path, os.path.getsize(out_path), "bytes")

# ----------------------------------------------------------------------------
# optional preview renders
# ----------------------------------------------------------------------------
if PREVIEW:
    print("rendering previews to", PREVIEW_DIR)
    engine_ids = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
    for cand in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE", "CYCLES"):
        if cand in engine_ids:
            scene.render.engine = cand
            break
    print("preview engine:", scene.render.engine)
    try:
        scene.eevee.taa_render_samples = 24
    except Exception:
        pass
    if scene.render.engine == "CYCLES":
        scene.cycles.samples = 24
        scene.cycles.use_denoising = True
    scene.render.resolution_x = 600
    scene.render.resolution_y = 900
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = "PNG"
    vt_names = [v.name for v in type(scene.view_settings).bl_rna.properties["view_transform"].enum_items]
    scene.view_settings.view_transform = "Filmic" if "Filmic" in vt_names else ("AgX" if "AgX" in vt_names else "Standard")
    for look in ("Medium High Contrast", "AgX - Medium High Contrast"):
        try:
            scene.view_settings.look = look
            break
        except Exception:
            pass

    world = bpy.data.worlds.new("PrevWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.085, 0.095, 0.125, 1.0)
    bg.inputs[1].default_value = 1.0

    bpy.ops.mesh.primitive_plane_add(size=16, location=(0, 0, 0))
    floor = bpy.context.active_object
    fmat = bpy.data.materials.new("FloorMat")
    fmat.use_nodes = True
    fb = fmat.node_tree.nodes["Principled BSDF"]
    fb.inputs["Base Color"].default_value = (0.10, 0.105, 0.125, 1)
    fb.inputs["Roughness"].default_value = 0.62
    floor.data.materials.append(fmat)

    def add_light(name, kind, loc, energy, color, size=3.0, target=(0, 0, 1.05)):
        ld = bpy.data.lights.new(name, kind)
        ld.energy = energy
        ld.color = color
        if kind == "AREA":
            ld.size = size
        lo = bpy.data.objects.new(name, ld)
        bpy.context.collection.objects.link(lo)
        lo.location = loc
        direction = Vector(target) - Vector(loc)
        lo.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        return lo

    add_light("Key", "AREA", (2.4, 3.0, 3.1), 420, (1.0, 0.94, 0.86), 3.0)
    add_light("Fill", "AREA", (-3.0, 2.0, 1.9), 190, (0.70, 0.79, 1.0), 4.0)
    add_light("Front", "AREA", (0.0, 3.6, 1.15), 130, (0.88, 0.91, 1.0), 4.0)
    add_light("Rim", "AREA", (-1.8, -3.0, 2.7), 480, (1.0, 0.60, 0.30), 2.5)
    add_light("Rim2", "AREA", (2.3, -2.7, 2.4), 320, (0.50, 0.68, 1.0), 2.5)

    cam_data = bpy.data.cameras.new("PrevCam")
    cam_data.lens = 50
    cam = bpy.data.objects.new("PrevCam", cam_data)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam

    def look_at(loc, target):
        cam.location = loc
        d = Vector(target) - Vector(loc)
        cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()

    def render(name, act_name, frame, cam_loc, target, res=None):
        if res is None:
            scene.render.resolution_x, scene.render.resolution_y = 600, 900
        else:
            scene.render.resolution_x, scene.render.resolution_y = res
        if act_name is None:
            if arm_obj.animation_data is not None:
                arm_obj.animation_data.action = None
            anim.apply_pose(arm_obj, {})
            scene.frame_set(0)
        else:
            act = actions[act_name]
            if arm_obj.animation_data is None:
                arm_obj.animation_data_create()
            arm_obj.animation_data.action = act
            try:
                if hasattr(act, "slots") and len(act.slots):
                    arm_obj.animation_data.action_slot = act.slots[0]
            except Exception:
                pass
            scene.frame_set(frame)
        look_at(cam_loc, target)
        scene.render.filepath = os.path.join(PREVIEW_DIR, name + ".png")
        bpy.ops.render.render(write_still=True)
        print("rendered", name)

    # ---- reference-style turnaround (rest pose)
    T_FRONT = ((0.0, 3.55, 1.16), (0.0, 0.0, 1.03))
    T_SIDE = ((3.55, 0.04, 1.16), (0.0, 0.04, 1.03))
    T_BACK = ((0.0, -3.55, 1.16), (0.0, 0.0, 1.03))
    T_TQ = ((2.15, 2.85, 1.36), (0.0, 0.02, 1.01))
    render("turn_front", None, 0, *T_FRONT)
    render("turn_side", None, 0, *T_SIDE)
    render("turn_back", None, 0, *T_BACK)
    render("turn_tq", None, 0, *T_TQ)

    # ---- head close-ups (rest pose)
    render("head_front", None, 0, (0.0, 1.34, 1.800), (0.0, 0.08, 1.785))
    render("head_side", None, 0, (1.42, 0.08, 1.810), (0.0, 0.08, 1.800))
    render("head_back", None, 0, (0.0, -1.34, 1.820), (0.0, -0.05, 1.800))
    render("head_tq", None, 0, (0.74, 1.14, 1.895), (0.0, 0.07, 1.790))
    render("shoes_front", None, 0, (0.22, 0.86, 0.26), (0.0, 0.05, 0.13))
    render("shoes_side", None, 0, (0.88, 0.06, 0.24), (0.0, 0.04, 0.13))
    render("shoes_back", None, 0, (0.18, -0.82, 0.38), (0.0, 0.02, 0.12))
    render("face_front", None, 0, (0.0, 1.42, 1.85), (0.0, 0.12, 1.775))
    render("face_cheek", None, 0, (1.02, 0.72, 1.74), (0.02, 0.02, 1.70))

    # ---- animated poses
    A_FRONT = ((1.55, 3.25, 1.40), (0.0, 0.0, 1.00))
    A_BACK = ((-1.45, -3.35, 1.45), (0.0, 0.0, 1.00))
    A_SIDE = ((3.45, 0.35, 1.20), (0.0, 0.02, 0.96))
    A_SIDE_FAR = ((3.65, 1.25, 1.35), (0.0, -0.10, 0.90))
    render("idle_front", "Idle", 30, *A_FRONT)
    render("idle_back", "Idle", 30, *A_BACK)
    render("run_a", "Run", 4, *A_FRONT)
    render("run_b", "Run", 12, *A_FRONT)
    render("run_side", "Run", 8, *A_SIDE)
    render("run_back", "Run", 10, *A_BACK)
    render("jump_a", "Jump", 10, *A_SIDE)
    render("jump_b", "Jump", 30, *A_SIDE)
    render("land", "Land", 4, *A_SIDE_FAR)
    render("slide_a", "Slide", 20, *A_SIDE_FAR)
    render("slide_b", "Slide", 20, *A_FRONT)
    render("boost_a", "Boost", 16, *A_FRONT)
    render("boost_b", "Boost", 30, *A_SIDE)
    render("boost_c", "Boost", 58, *A_FRONT)
    render("death_a", "Death", 12, *A_SIDE)
    render("death_b", "Death", 30, *A_SIDE)
    render("death_c", "Death", 50, *A_SIDE)
    render("death_d", "Death", 80, *A_FRONT)
    scene.render.resolution_x, scene.render.resolution_y = 600, 900
    print("previews done")

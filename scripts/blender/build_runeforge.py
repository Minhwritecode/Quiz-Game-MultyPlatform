"""Run Blender 4.2+ with -b -P scripts/blender/build_runeforge.py from repo root."""
import math as m
import random
from pathlib import Path

import bpy
from mathutils import Vector, Matrix

bpy.ops.wm.read_factory_settings(use_empty=True)
random.seed(172)
materials = {}


def paint(name, hex_color, metal=0, glow=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    color = tuple((v/255)**2.2 for v in bytes.fromhex(hex_color)) + (1,)
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = color
    shader.inputs["Roughness"].default_value = .36 if metal else .83
    shader.inputs["Metallic"].default_value = metal
    if glow:
        shader.inputs["Emission Color"].default_value = color
        shader.inputs["Emission Strength"].default_value = glow
    materials[name] = mat


for item in [
    ("Basalt","343048"), ("Shade","19192e"), ("Brick","514355"), ("Slate","343456"),
    ("Timber","623139"), ("Leather","8b4639"), ("Steel","76859d",.48),
    ("Iron","45435e",.4), ("Edge","c1defa",.55), ("Brass","d8833d",.46),
    ("Gold","ffbf55",.48), ("Inlay","ffe498",.43), ("Enamel","175563",.3),
    ("Coal","a12109",0,.6), ("Lava","e73713",0,.88), ("Flame","ff711a",0,1.2),
    ("Core","ffbd48",0,1.55), ("BladeFace","a6d9ed",.38), ("BladeEdge","e2faff",.35),
    ("Rune","63fff7",.1,.95), ("Water","196080",.32,.28), ("Ripple","6debff",0,1.2),
]:
    paint(*item)

# Assemble the static environment and each rigid moving part in its own local space.
batches = {}
group = "Workshop"
origins = {"Hammer":(2.65,0,1.46), "Sword":(0,0,1.36)}


def mesh(vertices, faces, color, bevel=0, rot=0):
    data = bpy.data.meshes.new("piece")
    data.from_pydata(vertices, [], faces)
    data.update()
    obj = bpy.data.objects.new("piece",data)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(materials[color])
    if bevel:
        mod = obj.modifiers.new("Worn edges","BEVEL")
        mod.width = bevel
        mod.segments = 1
        mod.harden_normals = True
        mod = obj.modifiers.new("Planar","DECIMATE")
        mod.decimate_type = 'DISSOLVE'
        mod.angle_limit = .002
    batches.setdefault(group,[]).append(obj)


def relief(x,y,z,outline,depth,color,bevel=0,angle=0):
    turn = Matrix.Rotation(angle,3,'Y')
    pts = [tuple(Vector((x,y,z)) + turn @ Vector((a,d,b)))
           for d in (-depth/2,depth/2) for a,b in outline]
    n = len(outline)
    faces = [list(range(n)),list(reversed(range(n,2*n)))]
    faces.extend(((i+1)%n,i,i+n,(i+1)%n+n) for i in range(n))
    mesh(pts,faces,color,bevel)


def block(x,y,z,w,d,h,c,b=.01,a=0):
    u,v = w/2,h/2
    relief(x,y,z,[(-u,-v),(u,-v),(u,v),(-u,v)],d,c,b,a)


def jewel(x,y,z,w,h,c):
    relief(x,y,z,[(0,-h),(w,0),(0,h),(-w,0)],.06,c,.012)


def stud(x,y,z,c="Gold",r=.05):
    relief(x,y,z,[(m.cos(i*m.pi/3)*r,m.sin(i*m.pi/3)*r) for i in range(6)],.07,c,0)


# Kiln, radial voussoirs, recessed coals, suspended chains and timber uprights.
block(0,3.18,2,12,.3,8,"Shade")
for j in range(10):
    for k in range(-5,6):
        x = k*1.02 + .51*(j%2)
        if m.hypot(x+1.8,max(0,j*.54-1.3)) < 1.2:
            continue
        block(x,2.94,j*.54,1,.31,.525,random.choice(["Basalt","Slate","Shade"]),.035)
cx = -1.75
for i in range(13):
    a,b = [m.pi*(i+t)/13 for t in (.02,.98)]
    relief(cx,2.36,1.32,[(r*m.cos(t),r*m.sin(t)) for t,r in
        ((a,1.36),(a,1.87),(b,1.87),(b,1.36))],.85,"Brick" if i%2 else "Basalt",.04)
for side in [-1,1]:
    block(cx+side*1.62,2.36,.64,.52,.84,1.36,"Brick",.04)
    block(cx+side*1.62,2.36,1.31,.68,.95,.16,"Brass",.025)
for r,col in [(1.35,"Coal"),(1.18,"Lava"),(.94,"Flame")]:
    relief(cx,2.57+r*.12,1.32,[(-r,-1.3),(r,-1.3)]+[
        (r*m.cos(i*m.pi/16),r*m.sin(i*m.pi/16)) for i in range(17)],.12,col)
for i in range(10):
    x = cx + (i-4.5)*.22
    z = random.uniform(.95,1.79)
    relief(x,2.28,.48,[(-.23,0),(.24,0),(.08,z*.55),(.21,z),(-.18,z*.5)],.12,
           "Core" if i%3 else "Flame")
for i in range(35):
    block(cx+random.uniform(-1.27,1.27),1.91,random.uniform(.65,1.04),.34,.36,.25,
          random.choice(["Shade","Coal","Iron"]),.04,random.uniform(-1,1))
for x in (-3.8,.44,3.55):
    block(x,2.05,2,.35,.55,6,"Timber",.04)
    for z in (1.1,2.88,3.12,4.35):
        block(x,2.03,z,.44,.62,.16,"Iron",.02)
        stud(x,1.7,z)
for x in (-3.14, .16, 3.35):
    for i in range(9 if x!=.16 else 5):
        z = 4.42 - i*.255
        for sign in (-1,1):
            block(x+sign*(.081 if i%2 else .034),1.41,z,.045,.06,.28,"Steel",.01)
            block(x,1.41,z+.134*sign,.154 if i%2 else .09,.06,.058,"Iron")
for x in [1.04,1.57,2.1,2.63,3.16]:
    block(x,2.45,2.6,.08,.09,1.85,"Steel",.02)
    block(x,2.45,3.51,.31,.18,.17,"Brass",.025)
block(2.1,2.24,3.04,2.7,.16,.19,"Leather",.03)
for x in [-3.89,-3.21,3.13,3.85]:
    block(x,.85,.7,.71,1.14,1.46,"Timber",.04)
    block(x,.8,1.45,.75,1.28,.11,"Leather",.02)
    for z in (.25,1.22):
        block(x,.84,z,.766,1.21,.1,"Iron")
        stud(x,.2,z)
for x in (-3.29,3.32):
    for z in [1.59,1.82]:
        block(x,.73,z,.74,.64,.19,"Brass" if x<0 else "Steel",.045)
block(0,1,.16,11,8,.26,"Shade")
# Flared anvil, polished face, inset sun emblem.
block(0,0,.29,3.4,1.68,.4,"Timber",.055)
block(0,0,.47,3.09,1.62,.17,"Brass",.04)
relief(0,0,0,[(-1.48,.49),(1.48,.49),(1.28,.69),(.81,.82),(1.15,1.03),(1.76,1.09),
    (1.76,1.24),(-2.24,1.24),(-1.94,1.06),(-1.24,.94),(-.82,.82),(-1.24,.68)],1.23,"Iron",.046)
block(-.12,0,1.21,3.88,1.32,.16,"Steel",.025)
block(-.12,-.67,1.25,3.86,.026,.036,"Edge",.006)
for side in (-1,1):
    block(.66*side,-.636,.96,.85,.046,.045,"Brass",.005,-side*.16)
    stud(side*1.27,-.798,.475)
for y,w,h,c in [(-.7,.35,.31,"Brass"),(-.74,.27,.235,"Shade"),(-.78,.125,.165,"Rune")]:
    jewel(0,y,.899,w,h,c)
# Water channel in front.
block(0,-1.57,.46,5.97,.89,.14,"Water")
for y in [-2.04,-1.11]:
    block(0,y,.35,6.09,.095,.48,"Enamel",.02)
    block(0,y,.588,6.12,.13,.06,"Brass")
for i in range(16):
    block(random.uniform(-2.79,2.79),random.uniform(-1.95,-1.2),.538,.24,.021,.01,"Ripple",0)

group = "Sword"
block(-2.1,0,1.36,1.26,.16,.15,"Leather")
for i in range(9):
    block(-2.53+i*.108,0,1.36,.041,.181,.175,"Brass",.009,.36)
for x in [-2.65,-1.52]:
    jewel(x,0,1.36,.18,.228,"Gold")
    jewel(x,-.05,1.36,.105,.156,"Enamel")
    jewel(x,-.09,1.36,.059,.094,"Rune")
for side in [-1,1]:
    block(-1.56,0,1.36+.27*side,.118,.19,.38,"Gold",.025,-side*.46)
    jewel(-1.67,-.02,1.36+.444*side,.086,.102,"Inlay")
# Double bevel along both edges and central fuller.
relief(0,0,1.36,[(-1.42,-.129),(1.97,-.107),(2.72,0),(1.97,.107),(-1.42,.129)],.28,"BladeEdge",.022)
relief(0,-.145,1.36,[(-1.4,-.073),(1.88,-.063),(2.51,0),(1.88,.063),(-1.4,.073)],.012,"BladeFace")
for i in range(3):
    group = "Sigil"+str(i)
    origins[group] = (-.82+i*1.09,-.18,1.36)
    jewel(-.82+i*1.09,-.18,1.36,.105,.108,"Brass")
    jewel(-.82+i*1.09,-.218,1.36,.062,.068,"Rune")

group = "Hammer"
block(1.5,0,1.98,2.82,.17,.179,"Timber",.025,.46)
for i in range(8):
    block(1.97+i*.102,0,1.745-i*.051,.064,.211,.22,"Leather" if i%3 else "Brass",0,.46)
# Handle runs through the head to a cap.
block(.12,0,2.04,1.04,.69,.89,"Iron",.075)
block(.12,0,2.04,.86,.718,.704,"Enamel",.062)
for z in [1.56,2.52]:
    block(.12,0,z,1.22,.853,.142,"Steel",.03)
    block(.12,0,z+(.09 if z<2 else -.09),1.11,.779,.075,"Gold",.014)
for x in (-.265,.505):
    block(x,0,2.04,.066,.785,.79,"Brass",.016)
    for z in (1.784,2.296):
        stud(x,-.41,z,"Inlay",.04)
for y,w,c in [(-.4,.31,"Gold"),(-.439,.225,"Shade"),(-.48,.15,"Rune"),(-.519,.077,"Core")]:
    jewel(.12,y,2.04,w,w*1.11,c)
block(.12,0,2.647,.36,.428,.127,"Brass",.025)

# Apply modifiers before joining. One mesh per rigid body, batched by material.
for name, objects in batches.items():
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.convert(target='MESH')
    bpy.ops.object.join()
    o = bpy.context.object
    o.name = name
    o.data.name = name
    origin = Vector(origins.get(name,(0,0,0)))
    o.data.transform(Matrix.Translation(-origin))
    o.location = origin
    print(name, sum(len(p.vertices)-2 for p in o.data.polygons), 'tris')

out = Path(__file__).resolve().parents[2]/'assets/models/runeforge.glb'
bpy.ops.export_scene.gltf(filepath=str(out),export_format='GLB',export_apply=True,
    export_yup=True, export_materials='EXPORT',export_draco_mesh_compression_enable=True,
    export_draco_mesh_compression_level=7, export_animations=False)

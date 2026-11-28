"""Run with blender -b --python tools/export-workspace.py to rebuild the browser mesh."""
from collections import defaultdict
from gzip import GzipFile
from math import radians, sin, cos, pi
from pathlib import Path
from struct import pack
import bpy
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
destination = Path(__file__).resolve().parents[1] / "assets" / "workspace-mesh.bin.gz"

def material(name, rgb, rough=.4, metal=0, emission=0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*rgb, 1)
    mat.use_nodes = True
    bs = mat.node_tree.nodes.get("Principled BSDF")
    bs.inputs["Base Color"].default_value = (*rgb, 1)
    bs.inputs["Roughness"].default_value = rough
    bs.inputs["Metallic"].default_value = metal
    bs.inputs["Emission Color"].default_value = (*rgb, 1)
    bs.inputs["Emission Strength"].default_value = emission
    return mat

def grain(name, light, dark):
    mat = material(name, light, .37)
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    coord = nodes.new("ShaderNodeTexCoord")
    scale = nodes.new("ShaderNodeVectorMath")
    scale.operation = "MULTIPLY"
    scale.inputs[1].default_value = (.40, 14, 4)
    noise = nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 4
    noise.inputs["Detail"].default_value = 2.8
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = .18
    ramp.color_ramp.elements[1].position = .82
    ramp.color_ramp.elements[0].color = (*dark, 1)
    ramp.color_ramp.elements[1].color = (*light, 1)
    links.new(coord.outputs["Object"], scale.inputs[0])
    links.new(scale.outputs[0], noise.inputs["Vector"])
    links.new(noise.outputs["Fac"], ramp.inputs[0])
    links.new(ramp.outputs[0], nodes.get("Principled BSDF").inputs["Base Color"])
    return mat

def finish(obj, name, mat, loc=None, parent=None, bevel=0):
    obj.name = name
    if mat: obj.data.materials.append(mat)
    if parent: obj.parent = parent
    if loc is not None: obj.location = loc
    if bevel:
        beveler = obj.modifiers.new("Soft machined edges", "BEVEL")
        beveler.width, beveler.segments = bevel, 2
        weighted = obj.modifiers.new("Weighted surface normals", "WEIGHTED_NORMAL")
        weighted.keep_sharp = True
    return obj

def box(name, loc, dimensions, mat, bevel=.02, parent=None, rotation=None):
    bpy.ops.mesh.primitive_cube_add(size=1)
    obj = bpy.context.object
    obj.dimensions = dimensions
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    finish(obj, name, mat, loc, parent, bevel)
    if rotation: obj.rotation_euler = rotation
    return obj

def empty(name, loc, parent=None):
    obj = bpy.data.objects.new(name, None)
    scene.collection.objects.link(obj)
    if parent: obj.parent = parent
    obj.location = loc
    return obj

def cylinder(name, loc, radius, depth, mat, parent=None, rotation=None):
    bpy.ops.mesh.primitive_cylinder_add(vertices=40, radius=radius, depth=depth)
    obj = finish(bpy.context.object, name, mat, loc, parent, min(.018, depth*.2))
    if rotation: obj.rotation_euler = rotation
    for polygon in obj.data.polygons:
        polygon.use_smooth = len(polygon.vertices) == 4
    return obj

def arm(name, a, b, width, thickness, mat, parent):
    a,b = Vector(a), Vector(b)
    obj = box(name,(a+b)*.5,(width,thickness,(b-a).length),mat,.031,parent)
    obj.rotation_euler = (b-a).to_track_quat("Z","Y").to_euler()
    return obj

def tube(name, points, radius, mat, parent=None):
    data = bpy.data.curves.new(name,"CURVE")
    data.dimensions = "3D"
    data.resolution_u = 6
    data.bevel_depth = radius
    data.bevel_resolution = 2
    spline = data.splines.new("BEZIER")
    spline.bezier_points.add(len(points)-1)
    for p,co in zip(spline.bezier_points, points):
        p.co = co
        p.handle_left_type = p.handle_right_type = "AUTO"
    obj = bpy.data.objects.new(name,data)
    scene.collection.objects.link(obj)
    return finish(obj,name,mat,parent=parent)

silver = material("Brushed champagne aluminum",(.68,.66,.57),.27,.73)
dark_metal = material("Graphite laptop aluminum",(.36,.40,.41),.29,.72)
joint = material("Machined hinge screws",(.25,.30,.32),.28,.69)
rubber = material("Soft-touch charcoal",(.022,.028,.026),.57)
glass = material("Dark display glass",(.009,.020,.021),.31,.25,.18)
panel = material("Editor chrome",(.032,.065,.076),.5,0,.45)
mint = material("Mint syntax and lid emblem",(.22,.59,.40),.4,.12,1.1)
blue = material("Blue syntax",(.16,.38,.67),.4,0,1.05)
amber = material("Amber syntax",(.74,.40,.13),.4,0,.86)
muted = material("Dim syntax and line numbers",(.080,.17,.17),.48,0,.5)
ceramic = material("Cream glazed stoneware",(.74,.66,.50),.26)
coffee = material("Dark coffee",(.052,.017,.007),.23)
foam = material("Coffee crema",(.28,.103,.035),.38)
paper = material("Ivory notebook pages",(.76,.68,.53),.69)
ink = material("Notebook ruling",(.25,.28,.25),.72)
cover = material("Deep green cloth binding",(.039,.10,.072),.75)
pen = material("Black lacquer pen",(.016,.022,.018),.25,.30)
desk = grain("Honey oak desk",(.48,.29,.145),(.24,.106,.041))
tray = grain("Walnut stand tray",(.33,.16,.066),(.12,.043,.015))


orbit = empty("Laptop and foldable stand",(-.20,.22,0))
box("Stand base",(0,0,.047),(1.88,1.34,.094),silver,.066,orbit)
box("Recessed pad",(0,0,.026),(1.72,1.20,.047),rubber,.035,orbit)
for sign in (-1,1):
    x = sign*.62
    a=(x,-.43,.145)
    b=(x,.37,.69)
    arm("Lower articulated arm",a,b,.116,.075,silver,orbit)
    arm("Upper folding link",(x,.38,.18),(x,-.29,.53),.099,.066,joint,orbit)
    for pivot in [a,b,(x,.38,.18),(x,-.29,.53)]:
        cylinder("Exposed hinge pin",pivot,.092,.127,silver,orbit,(0,pi/2,0))
        cylinder("Hinge center", (pivot[0]+sign*.065,pivot[1],pivot[2]),.033,.015,joint,orbit,(0,pi/2,0))

platform=empty("Angled support and laptop",(0,0,.648),orbit)
platform.rotation_euler.x=radians(14)
box("Walnut support tray",(0,0,0),(2.30,1.47,.082),tray,.047,platform)
for x in [-.73,.73]:
    box("Fold-up retainer",(x,-.707,.055),(.155,.066,.132),silver,.027,platform)
    box("Retainer soft pad",(x,-.665,.084),(.136,.030,.073),rubber,.015,platform)
box("Laptop aluminum deck",(0,.018,.104),(2.16,1.34,.106),dark_metal,.049,platform)
box("Recessed keyboard bed",(0,.175,.159),(1.87,.591,.02),rubber,.016,platform)
for row in range(5):
    for col in range(14):
        box("Key",(-.855+col*.131,.413-row*.115,.174),(.109,.080,.021),rubber,.009,platform)
box("Trackpad",(0,-.394,.161),(.733,.333,.011),silver,.022,platform)
for sign in (-1,1):
    for pos in (.21,.36):
        box("Side port",(sign*1.081,pos,.116),(.008,.108,.032),rubber,.008,platform)

lid=empty("Laptop display hinge",(0,.639,.164),platform)
lid.rotation_euler.x=radians(-28)
box("Display aluminum housing",(0,0,.65),(2.16,.083,1.33),dark_metal,.049,lid)
box("Inset black bezel",(0,-.044,.67),(2.09,.015,1.256),rubber,.040,lid)
box("Active display",(0,-.054,.664),(1.974,.010,1.135),glass,.023,lid)
box("Editor toolbar",(0,-.061,1.173),(1.943,.006,.094),panel,.01,lid)
box("Editor side panel",(-.73,-.061,.633),(.463,.006,.98),panel,.008,lid)
for index in range(3):
    cylinder("Editor menu dot",(-.91+index*.052,-.065,1.173),.012,.004,[amber,mint,blue][index],lid,(pi/2,0,0))
for row in range(11):
    t=(-.39 + (row%3)*.105)
    length=[.44,.68,.37,.56,.83,.47,.66,.33,.65,.57,.72][row]
    box("Syntax line",(t+length/2,-.066,1.041-row*.078),(length,.006,.017),[mint,blue,muted,amber][row%4],.003,lid)
    length2=[.22,.26,.12][row%3]
    box("Project tree",(-.82+length2/2,-.066,1.041-row*.078),(length2,.006,.014),muted if row!=1 else mint,.003,lid)
tube("Lid monogram left",[(-.14,.045,.72),(-.23,.045,.64),(-.14,.045,.56)],.012,silver,lid)
tube("Lid monogram slash",[(.037,.045,.75),(-.030,.045,.53)],.012,silver,lid)
tube("Lid monogram right",[(.12,.045,.72),(.21,.045,.64),(.12,.045,.56)],.012,silver,lid)

note=empty("Notebook and pen",(-1.72,-.94,0))
note.rotation_euler.z=radians(-13)
box("Notebook cover",(0,0,.04),(1.20,.83,.082),cover,.047,note)
box("Page block",(0,0,.089),(1.15,.78,.045),paper,.033,note)
for side in (-1,1):
    page=box("Open page",(side*.285,0,.115),(.561,.759,.022),paper,.026,note,(0,radians(side*-3),0))
    for i in range(6):
        box("Faint ruling",(side*.283,-.214+i*.075,.127),(.403,.007,.002),ink,.001,note)
box("Elastic bookmark",(-.014,-.064,.133),(.019,.62,.016),cover,.003,note)
arm("Notebook pen",(-.24,-.30,.157),(-.54,.25,.167),.057,.058,pen,note)
arm("Pen brass clip",(-.47,.12,.179),(-.52,.22,.181),.023,.022,silver,note)

cup=(1.49,-.79)
cylinder("Dark green felt coaster",(cup[0],cup[1],.023),.386,.045,cover)
def lathe(name, loc, profile, mat):
    verts=[];faces=[]; segments=40
    for radius,z in profile:
        verts.extend((radius*cos(i*2*pi/segments),radius*sin(i*2*pi/segments),z) for i in range(segments))
    for j in range(len(profile)-1):
        for i in range(segments):
            n=(i+1)%segments; k=j*segments
            faces.append((k+i,k+n,k+segments+n,k+segments+i))
    mesh=bpy.data.meshes.new(name);mesh.from_pydata(verts,[],faces);mesh.update()
    obj=bpy.data.objects.new(name,mesh);scene.collection.objects.link(obj);finish(obj,name,mat,loc)
    for p in mesh.polygons:p.use_smooth=True
    return obj
lathe("Hollow ceramic coffee cup",(*cup,.043),[
    (.01,0),(.213,0),(.246,.026),(.257,.11),(.278,.39),(.278,.425),(.265,.433),
    (.245,.420),(.240,.385),(.222,.11),(.198,.054),(.01,.054)],ceramic)
tube("Coffee cup handle",[(cup[0]+.24,cup[1],.37),(cup[0]+.44,cup[1],.34),(cup[0]+.44,cup[1],.19),(cup[0]+.25,cup[1],.13)],.033,ceramic)
cylinder("Coffee surface",(*cup,.413),.240,.013,coffee)
lathe("Crema ring",(*cup,.419),[(.22,0),(.233,.001),(.238,0)],foam)


box("Solid oak tabletop", (0, .03, -.105), (5.72, 3.52, .21), desk, .085)
for x in (-2.53, 2.53):
    for y in (-1.38, 1.44):
        box("Tapered oak leg", (x, y, -1.08), (.195, .195, 1.95), desk, .034, rotation=(radians(y * 2.2), radians(-x * 1.5), 0))
for y in (-1.39, 1.45):
    box("Long oak apron", (0, y, -.37), (5.05, .12, .33), desk, .025)
for x in (-2.52, 2.52):
    box("Short oak apron", (x, .03, -.37), (.12, 2.82, .33), desk, .025)

orbit.rotation_euler.z = radians(-8)
bpy.context.view_layer.update()
graph = bpy.context.evaluated_depsgraph_get()
groups = defaultdict(lambda: ([], [], {}))
for item in bpy.context.scene.objects:
    if item.type not in ("MESH", "CURVE"):
        continue
    evaluated = item.evaluated_get(graph)
    mesh = evaluated.to_mesh()
    mesh.calc_loop_triangles()
    world = evaluated.matrix_world
    normal_matrix = world.to_3x3().inverted().transposed()
    for triangle in mesh.loop_triangles:
        mat = mesh.materials[triangle.material_index]
        vertices, indices, seen = groups[mat]
        for loop_index in triangle.loops:
            point = world @ mesh.vertices[mesh.loops[loop_index].vertex_index].co
            normal = (normal_matrix @ mesh.corner_normals[loop_index].vector).normalized()
            key = (*[round(axis * 4096) for axis in point], *[round(axis * 127) for axis in normal])
            if key not in seen:
                seen[key] = len(vertices)
                vertices.append(key)
            indices.append(seen[key])
    evaluated.to_mesh_clear()

with GzipFile(destination, "wb", compresslevel=9, mtime=0) as output:
    output.write(pack("<4sI", b"DSK1", len(groups)))
    for mat, (vertices, indices, _) in groups.items():
        shader = mat.node_tree.nodes.get("Principled BSDF")
        rgb = tuple(mat.diffuse_color)[:3]
        roughness = shader.inputs["Roughness"].default_value
        metal = shader.inputs["Metallic"].default_value
        emissive = shader.inputs["Emission Strength"].default_value
        wood = 1 if mat == desk else 2 if mat == tray else 0
        output.write(pack("<II7f", len(vertices), len(indices), *rgb, roughness, metal, emissive, wood))
        output.write(b"".join(pack("<3h3b x", *v) for v in vertices))
        output.write(pack(f"<{len(indices)}H", *indices))
print(f"{len(groups)} materials, {sum(len(group[0]) for group in groups.values())} vertices, {destination.stat().st_size} bytes")

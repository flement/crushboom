# Rebuilds the gold wreath and the envelope paper grain.
# Run from the repo root: /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P assets/bake.py [-- wreath envelope grain]
# Needs cwebp on the PATH. The wreath step reads its own output, so rerunning it re-unwraps the joined mesh.
import os
import subprocess
import sys
import tempfile

import bpy
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, 'assets')
MODELS = os.path.join(ROOT, 'public', 'models')
TEXTURES = os.path.join(ROOT, 'public', 'textures')
TMP = tempfile.mkdtemp()
SIZE = 1024
# Tiles of the ambientCG Metal048B maps per metre, projected in object space.
DETAIL_SCALE = 1.5


def save_webp(pixels, name, lossless=True):
    height, width = pixels.shape[:2]
    image = bpy.data.images.new(name, width, height, alpha=True, float_buffer=True, is_data=True)
    image.pixels.foreach_set(pixels.astype(np.float32).ravel())
    png = os.path.join(TMP, name + '.png')
    image.filepath_raw = png
    image.file_format = 'PNG'
    image.save()
    # Lossy WebP subsamples chroma, which smears packed data channels.
    quality = ['-lossless', '-z', '9'] if lossless else ['-q', '85']
    subprocess.run(['cwebp', '-quiet', *quality, png, '-o', os.path.join(TEXTURES, name + '.webp')], check=True)


def read_pixels(image):
    pixels = np.empty(image.size[0] * image.size[1] * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    return pixels.reshape(image.size[1], image.size[0], 4)


def build_wreath():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(MODELS, 'arma.glb'))
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    for o in bpy.context.scene.objects:
        o.select_set(o in meshes)
    bpy.context.view_layer.objects.active = meshes[0]
    # One mesh: one draw call and one shared texture atlas.
    if len(meshes) > 1:
        bpy.ops.object.join()
    wreath = bpy.context.view_layer.objects.active
    wreath.name = wreath.data.name = 'arma'
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # The old UVs had a different texel density per piece; a fresh unwrap keeps it uniform.
    while wreath.data.uv_layers:
        wreath.data.uv_layers.remove(wreath.data.uv_layers[0])
    wreath.data.uv_layers.new(name='UVMap')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.004, scale_to_bounds=False)
    bpy.ops.uv.pack_islands(margin=0.004, rotate=True)
    bpy.ops.object.mode_set(mode='OBJECT')

    material = bpy.data.materials.new('bake')
    wreath.data.materials.clear()
    wreath.data.materials.append(material)
    nodes = material.node_tree.nodes
    links = material.node_tree.links
    bsdf = nodes['Principled BSDF']
    output = nodes['Material Output']

    # Box projection in object space: the detail is continuous across every UV seam.
    coords = nodes.new('ShaderNodeTexCoord')
    mapping = nodes.new('ShaderNodeMapping')
    mapping.inputs['Scale'].default_value = (DETAIL_SCALE,) * 3
    links.new(coords.outputs['Object'], mapping.inputs['Vector'])

    def projected(file):
        node = nodes.new('ShaderNodeTexImage')
        node.image = bpy.data.images.load(os.path.join(ASSETS, file))
        node.image.colorspace_settings.name = 'Non-Color'
        node.projection = 'BOX'
        node.projection_blend = 0.3
        links.new(mapping.outputs['Vector'], node.inputs['Vector'])
        return node

    roughness = projected('gold_roughness.webp')
    height = projected('gold_height.webp')
    bump = nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 1.0
    bump.inputs['Distance'].default_value = 0.02
    links.new(height.outputs['Color'], bump.inputs['Height'])
    links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    emission = nodes.new('ShaderNodeEmission')
    links.new(roughness.outputs['Color'], emission.inputs['Color'])

    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.render.bake.margin = 16
    scene.world = bpy.data.worlds.new('world')
    # Contact shadow between neighbouring leaves only, not the whole wreath.
    scene.world.light_settings.distance = 0.12

    def bake(kind, samples, **settings):
        image = bpy.data.images.new(kind, SIZE, SIZE, float_buffer=True, is_data=True)
        target = nodes.new('ShaderNodeTexImage')
        target.image = image
        nodes.active = target
        scene.cycles.samples = samples
        bpy.ops.object.bake(type=kind, **settings)
        return read_pixels(image)

    ao = bake('AO', 256)
    links.new(emission.outputs['Emission'], output.inputs['Surface'])
    rough = bake('EMIT', 1)
    links.new(bsdf.outputs['BSDF'], output.inputs['Surface'])
    normal = bake('NORMAL', 16, normal_space='TANGENT')

    orm = np.ones_like(ao)
    orm[..., 0] = ao[..., 0]
    orm[..., 1] = rough[..., 0]
    save_webp(orm, 'arma_orm')
    normal[..., 3] = 1
    save_webp(normal, 'arma_normal')

    bpy.ops.export_scene.gltf(
        filepath=os.path.join(MODELS, 'arma.glb'),
        use_selection=True,
        export_materials='NONE',
        export_tangents=True,
        export_animations=False,
        export_extras=False,
    )


def build_paper_grain(size=512, seed=7):
    # Filtering white noise in the frequency domain makes the tile wrap seamlessly.
    rng = np.random.default_rng(seed)
    fy = np.fft.fftfreq(size)[:, None]
    fx = np.fft.fftfreq(size)[None, :]

    def band(sigma, angle=None, stretch=1.0):
        u, v = fx, fy
        if angle is not None:
            c, s = np.cos(angle), np.sin(angle)
            u, v = c * fx + s * fy, (-s * fx + c * fy) * stretch
        spectrum = np.fft.fft2(rng.standard_normal((size, size))) * np.exp(-(u * u + v * v) / (2 * sigma * sigma))
        field = np.real(np.fft.ifft2(spectrum))
        return field / field.std()

    fibres = sum(np.abs(band(0.06, angle, 8.0)) for angle in rng.uniform(0, np.pi, 6))
    h = 0.55 * band(0.25) + 0.35 * fibres / 6 + 0.25 * band(0.02)
    strength = 1.6
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength / 2
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength / 2
    n = np.dstack([-dx, -dy, np.ones_like(h)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    # Random grain survives chroma subsampling, so lossy is fine here.
    save_webp(np.dstack([n * 0.5 + 0.5, np.ones_like(h)]), 'paper_grain', lossless=False)


def build_envelope_ao():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(MODELS, 'letter.glb'))
    envelope, flap = bpy.data.objects['envelope'], bpy.data.objects['flap']
    # Floats over the back panel.
    bpy.data.objects['seal'].hide_render = True
    # Only the body is baked; the flap's island keeps the white fill.
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = envelope
    envelope.select_set(True)
    material = bpy.data.materials.new('bake')
    envelope.data.materials.append(material)
    image = bpy.data.images.new('ao', 1024, 1024, float_buffer=True, is_data=True)
    target = material.node_tree.nodes.new('ShaderNodeTexImage')
    target.image = image
    material.node_tree.nodes.active = target

    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 256
    scene.render.bake.margin = 8
    # Keeps the white fill around the islands.
    scene.render.bake.use_clear = False
    scene.world = bpy.data.worlds.new('world')
    # Shade where the flaps rest on the layer below, not the open faces.
    scene.world.light_settings.distance = 0.08
    # Closed: the flap's edges shade the pocket, which draws the envelope's V. Open: without the
    # flap, whose shade would stay on the pocket it uncovers. Paper.js swaps them as it opens.
    for name, closed in (('envelope_ao_closed', True), ('envelope_ao', False)):
        flap.hide_render = not closed
        image.pixels.foreach_set(np.ones(1024 * 1024 * 4, dtype=np.float32))
        bpy.ops.object.bake(type='AO')
        ao = read_pixels(image)
        ao[..., 3] = 1
        # Grey only, so lossy chroma subsampling cannot shift it.
        save_webp(ao, name, lossless=False)


steps = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else ['wreath', 'envelope', 'grain']
if 'wreath' in steps:
    build_wreath()
if 'envelope' in steps:
    build_envelope_ao()
if 'grain' in steps:
    build_paper_grain()
print('BAKE DONE')

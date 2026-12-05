import gsap from 'gsap'
import {
	Color,
	DoubleSide,
	Group,
	LinearFilter,
	MeshPhysicalMaterial,
	MeshStandardMaterial,
	Vector2,
} from 'three'
import Experience from 'core/Experience.js'
import { isTouch } from 'core/InteractionManager.js'
import { convexHull } from 'core/Physics.js'
import { toggleHoverCursor } from '@/scripts/cursor.js'
import { play } from '@/scripts/sound.js'

// Measured F0 of gold, linear. The old sRGB 0xffbf5e linearized to a saturated orange.
const GOLD = new Color().setRGB(1, 0.766, 0.336)
const BREAK_TAPS = 3
// Vertex animation bakes: one column per vertex (read through uv1.x), one row per frame, first frame on top.
const VAT_FRAMES = 30
// Height of the hook the heart hangs from, in the model's frame.
const HOOK = 3.14
// On desktop the ornament starts raised to the right by this angle and swings in once the intro ends.
const ENTRANCE_SWING = 0.5
// A tap rocks the heart back around its hook; measured on the Rapier version: 0.41 s period, fading at
// 1/s, 0.2 rad swings.
const SWAY_FREQUENCY = 15.3
const SWAY_DECAY = 1
const TAP_SWAY = 3.1

// Outline of a w by h box centred on (0, y).
const box = (w, h, y = 0) => [
	[-w / 2, y - h / 2],
	[w / 2, y - h / 2],
	[w / 2, y + h / 2],
	[-w / 2, y + h / 2],
]

/** Plays a vertex animation bake on material; returns the uniform holding the current frame. */
function addVertexAnimation(material, positions) {
	const frame = { value: 0 }
	material.onBeforeCompile = (shader) => {
		shader.uniforms.uFrame = frame
		shader.uniforms.uPositions = { value: positions }
		shader.vertexShader = shader.vertexShader
			.replace(
				'#include <common>',
				`#include <common>
				attribute vec2 uv1;
				uniform float uFrame;
				uniform sampler2D uPositions;`,
			)
			.replace(
				'#include <begin_vertex>',
				`#include <begin_vertex>
				transformed += texture2D(uPositions, vec2(uv1.x, 1. - (uFrame + .5) / ${VAT_FRAMES}.)).xzy;`,
			)
	}
	return frame
}

/** The crystal heart in its gold wreath, hanging from a ribbon. Breaks on the third tap. */
export default class Heart {
	armed = false
	#taps = 0
	#onTap = null
	#pointer = null
	#sway = { angle: 0, velocity: 0 }

	constructor(resources, physics) {
		this.experience = new Experience()
		this.physics = physics

		this.#createModel(resources)
		this.#createMaterials(resources)
		this.#createPhysics()
		this.#createInteraction()
		this.experience.debug?.addObject(this.model)
	}

	#createModel(resources) {
		this.model = new Group()
		this.model.name = 'heart'
		// Follows the physics body; the model sways inside it after a tap.
		this.hook = new Group()
		this.hook.add(this.model)

		this.crystal = resources.heartModel.scene.children[0]
		this.wreath = resources.wreathModel.scene
		this.wreathMesh = this.wreath.children[0]
		// The baked shatter replaces the intact wreath for the duration of the break.
		this.shatterModel = resources.wreathShatterModel.scene
		this.shatterModel.visible = false
		this.wreath.add(this.shatterModel)
		for (const object of [this.crystal, this.wreath]) {
			object.rotation.y = Math.PI / 2
			object.position.y = 0.2
		}
		this.model.add(this.crystal, this.wreath)

		this.ribbon = resources.ribbonModel.scene.children[0]
		this.ribbon.rotateZ(Math.PI)
		this.experience.scene.add(this.hook, this.ribbon)
	}

	#createMaterials(resources) {
		const crystalMaterial = new MeshPhysicalMaterial({
			side: DoubleSide,
			color: 0xff6e72,
			transmission: 1,
			metalness: 0.4,
			roughness: 0.1,
			ior: 1.5,
			thickness: 0.4,
			dispersion: 0.5,
			clearcoat: 1,
			clearcoatRoughness: 0.08,
			envMapIntensity: 1.5,
			// Gem facets; also why the bake's normals are not needed.
			flatShading: true,
		})
		this.crystalFrame = addVertexAnimation(crystalMaterial, resources.heartPositions)
		this.crystal.material = crystalMaterial

		// assets/bake.py: AO in red, roughness in green, both projected in 3D so no UV seam shows.
		const { wreathOrm: orm, wreathNormal: normalMap } = resources
		const envMap = this.experience.world.environment.studio
		const gold = {
			color: GOLD,
			metalness: 1,
			envMap,
			side: DoubleSide,
		}
		const wreathMaterial = new MeshPhysicalMaterial({
			...gold,
			roughness: 0.35,
			roughnessMap: orm,
			aoMap: orm,
			normalMap,
			normalScale: new Vector2(0.5, 0.5),
		})
		// Gold dust grains (glsl-studies, ceramics/03 kintsugi): each cell tilts the normal a little so
		// reflections sparkle, faded out where a cell gets smaller than a pixel to avoid shimmer.
		wreathMaterial.onBeforeCompile = (shader) => {
			shader.fragmentShader = shader.fragmentShader.replace(
				'#include <normal_fragment_maps>',
				`#include <normal_fragment_maps>
				vec2 grainUv = vNormalMapUv * 900.;
				vec2 grain = floor(grainUv);
				vec3 tilt = fract(sin(vec3(dot(grain, vec2(127.1, 311.7)), dot(grain, vec2(269.5, 183.3)), dot(grain, vec2(419.2, 371.9)))) * 43758.5453) - .5;
				normal = normalize(normal + tilt * .14 * (1. - smoothstep(.3, 1., length(fwidth(grainUv)))));`,
			)
		}
		this.wreathMesh.material = wreathMaterial

		// Same gold without the maps: the shatter mesh has its own UVs, and its pieces fly for one second.
		const shatterMaterial = new MeshStandardMaterial({ ...gold, roughness: 0.2 })
		const shatterPositions = resources.wreathShatterPositions
		shatterPositions.minFilter = shatterPositions.magFilter = LinearFilter
		shatterPositions.generateMipmaps = false
		this.shatterFrame = addVertexAnimation(shatterMaterial, shatterPositions)
		this.shatterModel.traverse((child) => {
			if (!child.isMesh) return
			child.material = shatterMaterial
			child.raycast = () => {}
		})

		const ribbonMaterial = new MeshStandardMaterial({
			color: 0xff0000,
			normalMap: resources.ribbonNormal,
			roughnessMap: resources.ribbonRoughness,
			metalnessMap: resources.ribbonMetalness,
		})
		this.ribbon.traverse((child) => {
			if (child.isMesh) child.material = ribbonMaterial
		})
	}

	#createPhysics() {
		const { physics } = this
		const swing = isTouch ? 0 : ENTRANCE_SWING
		// The ribbon and its bones point down.
		const hanging = this.ribbon.rotation.z + swing

		this.anchor = physics.addBody({ y: 3.5 })
		const ribbonBody = physics.addBody({ angle: hanging, mass: 1, outline: box(0.6, 1, 1), object: this.ribbon })
		const lastBone = this.ribbon.getObjectByName('Bone005')
		const lastBoneBody = physics.addBody({ angle: hanging, mass: 1, outline: box(0.6, 0.4), object: lastBone })
		const { position } = this.crystal.geometry.clone().rotateY(Math.PI / 2).attributes
		const points = Array.from({ length: position.count }, (_, i) => [position.getX(i), position.getY(i) + 0.2])
		this.body = physics.addBody({ angle: swing, mass: 1, outline: convexHull(points), object: this.hook })

		physics.addHinge(this.anchor, ribbonBody, [0, 0], [0, 0], { damping: 100 })
		physics.addHinge(ribbonBody, lastBoneBody, [0, 1.4], [0, -0.6], { limit: 1 })
		physics.addHinge(lastBoneBody, this.body, [0, 0.6], [0, HOOK], { damping: 10 })

		const { camera } = this.experience
		const bounds = new Vector2()

		if (isTouch) {
			// Side walls just off screen keep the swinging heart in view.
			camera.instance.getViewSize(8, bounds)
			const offset = bounds.x / 2 + 2
			physics.planes.push({ nx: 1, ny: 0, offset }, { nx: -1, ny: 0, offset })
			return
		}

		// A small ball follows the mouse so the heart can be nudged around; off screen until the mouse moves.
		const pointer = { x: 0, y: -100, radius: 0.1 }
		this.#pointer = pointer
		addEventListener('mousemove', (event) => {
			if (this.armed) {
				physics.pointer = null
				return
			}
			camera.instance.getViewSize(camera.instance.position.z, bounds)
			pointer.x = ((event.clientX / innerWidth) * 2 - 1) * (bounds.x / 2)
			pointer.y = camera.target.y + (1 - (event.clientY / innerHeight) * 2) * (bounds.y / 2)
		})
	}

	#createInteraction() {
		this.experience.interactionManager.add(this.model)
		this.model.addEventListener('click', () => this.#tap())
		this.model.addEventListener('mouseenter', () => this.armed && toggleHoverCursor(true))
		this.model.addEventListener('mouseleave', () => toggleHoverCursor(false))
	}

	#tap() {
		play('heartbeat', { volume: 0.3 + this.#taps * 0.1, rate: 0.95 + this.#taps * 0.04 })
		this.#sway.velocity += TAP_SWAY
		this.#onTap?.(++this.#taps)
	}

	followPointer() {
		this.physics.pointer = this.#pointer
	}

	update(delta) {
		const sway = this.#sway
		// Capped: past ~0.13 s a frame, this explicit spring diverges.
		delta = Math.min(delta, 0.05)
		sway.velocity -= (SWAY_FREQUENCY ** 2 * sway.angle + 2 * SWAY_DECAY * sway.velocity) * delta
		sway.angle += sway.velocity * delta
		// Turns around the hook, not the model's origin.
		this.model.rotation.x = sway.angle
		this.model.position.set(0, HOOK * (1 - Math.cos(sway.angle)), -HOOK * Math.sin(sway.angle))
	}

	/**
	 * Arms the heart: onTap gets each tap count, the third tap shatters it and resolves.
	 * @param {(taps: number) => void} onTap
	 */
	breakOnTaps(onTap) {
		this.armed = true
		return new Promise((resolve) => {
			this.#onTap = (taps) => {
				onTap(taps)
				if (taps < BREAK_TAPS) return
				this.#onTap = null
				this.#shatter()
				resolve()
			}
		})
	}

	#shatter() {
		play('shatter')
		const { scene } = this.experience
		scene.attach(this.crystal)
		scene.attach(this.wreath)
		// Removing the body also removes its hinge, so the ribbon no longer drags an invisible heart.
		this.physics.removeBody(this.body)

		gsap.to([this.crystal.rotation, this.wreath.rotation], { x: 0, z: 0, duration: 0.75 })
		gsap.to([this.crystal.position, this.wreath.position], { y: '-=1', duration: 1 })

		this.wreathMesh.visible = false
		this.shatterModel.visible = true
		gsap.to([this.crystalFrame, this.shatterFrame], {
			value: VAT_FRAMES - 1,
			duration: 1,
			ease: 'none',
			onComplete: () => scene.remove(this.crystal, this.wreath),
		})

		// Pull the empty ribbon up out of frame, then stop simulating.
		gsap.to(this.anchor, {
			y: '+=2',
			duration: 1.5,
			delay: 0.8,
			ease: 'power2.in',
			onComplete: () => (this.physics.enabled = false),
		})
	}
}

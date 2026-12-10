import gsap from 'gsap'
import {
	BackSide,
	Box3,
	CanvasTexture,
	Color,
	DoubleSide,
	Euler,
	MathUtils,
	Mesh,
	MeshBasicMaterial,
	MeshPhysicalMaterial,
	PlaneGeometry,
	Quaternion,
	Raycaster,
	RepeatWrapping,
	ShaderChunk,
	SRGBColorSpace,
	Vector2,
	Vector3,
} from 'three'
import { bursts } from 'components/Particles.js'
import Experience from 'core/Experience.js'
import createOrigami, { paperPlane } from 'utils/origami.js'
import { cardBand, letterTexture, setCardPicker, style, themes } from '@/scripts/letter.js'
import { play } from '@/scripts/sound.js'

// Crisp crinkles in paper-rustle.mp3, each 0.04 s after its offset.
const CRINKLES = [0.08, 0.62, 0.86, 1.14]

/** The envelope hidden in the heart, the card inside it, and the paper plane the card folds into. */
export default class Paper {
	constructor(resources, heart) {
		this.experience = new Experience()

		this.#createEnvelope(resources)
		this.#createFlap()
		heart.model.add(this.envelope)
		// The recipient sees the envelope in the sender's colour from the start.
		this.tint(0)
		this.experience.debug?.addObject(this.envelope)
	}

	#createEnvelope(resources) {
		const grain = resources.paperGrain
		grain.wrapS = grain.wrapT = RepeatWrapping
		grain.repeat.set(7, 7)

		this.envelope = resources.envelopeModel.scene.children[0]
		// Plain tintable paper: fine fibre relief, and the soft sheen paper gets at grazing angles.
		this.envelope.material = new MeshPhysicalMaterial({
			roughness: 0.85,
			// assets/bake.py: contact shade where the flaps rest on the layer below. The closed
			// flap's edges draw the envelope's V; the bake without the flap fades in as it lifts.
			aoMap: resources.envelopeAoClosed,
			normalMap: grain,
			normalScale: new Vector2(0.12, 0.12),
			sheen: 0.15,
			sheenRoughness: 0.8,
			sheenColor: 0xffffff,
			// The venue HDR is neutral and lights the paper from every side, the flap's underside included.
			// The gold's studio warmed every theme to beige and left anything facing down near black.
			envMap: this.experience.scene.environment,
			envMapIntensity: 0.5,
			side: DoubleSide,
		})
		this.flapLift = { value: 0 }
		this.envelope.material.onBeforeCompile = (shader) => {
			shader.uniforms.aoMapOpen = { value: resources.envelopeAo }
			shader.uniforms.flapLift = this.flapLift
			shader.fragmentShader = shader.fragmentShader
				.replace(
					'#include <aomap_pars_fragment>',
					`#include <aomap_pars_fragment>
					uniform sampler2D aoMapOpen;
					uniform float flapLift;`,
				)
				.replace(
					'#include <aomap_fragment>',
					ShaderChunk.aomap_fragment.replace(
						'texture2D( aoMap, vAoMapUv ).r',
						'mix( texture2D( aoMap, vAoMapUv ).r, texture2D( aoMapOpen, vAoMapUv ).r, flapLift )',
					),
				)
		}
		// Seal side out, seen through the crystal; open() turns it pocket side toward the camera.
		this.envelope.rotation.y = Math.PI / 2
		this.envelope.position.set(0, 2.1, 0)
	}

	#createFlap() {
		// letter.glb: the flap's origin is its hinge, the back panel's top edge. It opens with the
		// strip closing the top (no see-through slit) and ends behind the back panel, so the card
		// passes in front.
		this.flap = this.envelope.getObjectByName('flap')
		this.flap.material = this.envelope.material
		// The flap is decorative; keep it out of the click raycast so it cannot block the heart.
		this.flap.raycast = () => {}
		const { min, max } = this.flap.geometry.boundingBox
		this.flapHeight = max.y - min.y
		this.seal = this.envelope.getObjectByName('seal')
	}

	tint(duration = 1) {
		const { envelope, accent } = themes[style.background]
		// The heart takes the letter's accent: a red heart vanished on the red envelope.
		for (const [target, color] of [
			[this.envelope.material.color, new Color(envelope)],
			[this.seal.material.color, new Color(`rgb(${accent})`)],
		])
			gsap.to(target, { r: color.r, g: color.g, b: color.b, duration, ease: 'power2.inOut' })
	}

	/** Brings the envelope to the camera, opens the flap, and resolves once it is open. */
	open() {
		// Lands the whoosh's peak on the middle of the 2 s flight, where it moves fastest.
		play('whoosh', { offset: 0.2, rate: 0.85, volume: 0.3 })
		const { scene } = this.experience
		scene.attach(this.envelope)
		// Card size once the envelope lands upright, facing the camera.
		const landing = this.envelope.quaternion.clone()
		this.envelope.rotation.set(0, -Math.PI / 2, 0)
		this.cardSize = new Box3().setFromObject(this.envelope).getSize(new Vector3()).addScalar(-0.1)
		this.envelope.quaternion.copy(landing)

		// Split the start orientation into a yaw (twist around the vertical) and the
		// heart's tilt (swing). Ease the tilt out while the yaw turns the pocket side
		// toward the camera, plus one full turn. Tweening Euler angles tumbled (gimbal
		// lock at y = ±π/2 after attach()), and a single slerp flips the envelope
		// around a diagonal axis.
		const up = new Vector3(0, 1, 0)
		const start = this.envelope.quaternion.clone()
		const twist = new Quaternion(0, start.y, 0, start.w).normalize()
		const tilt = start.multiply(twist.clone().invert())
		const yaw = 2 * Math.atan2(twist.y, twist.w)
		let spin = -Math.PI / 2 - yaw
		spin = Math.atan2(Math.sin(spin), Math.cos(spin)) // nearest landing yaw...
		spin += spin >= 0 ? Math.PI * 2 : -Math.PI * 2 // ...plus one full turn
		const upright = new Quaternion()
		const yawStep = new Quaternion()
		const turn = { t: 0 }
		gsap.to(turn, {
			t: 1,
			duration: 2,
			ease: 'power2.inOut',
			onUpdate: () =>
				this.envelope.quaternion
					.slerpQuaternions(tilt, upright, turn.t)
					.multiply(yawStep.setFromAxisAngle(up, yaw + spin * turn.t)),
		})

		const { y, z } = this.#frame()
		return gsap
			.to(this.envelope.position, { x: 0, y, z, duration: 2, ease: 'power2.inOut' })
			.then(() => this.#openFlap())
	}

	#openFlap() {
		// Skips the first crinkle so the flap opens on a soft rustle.
		play('paper', { offset: 0.2, duration: 1.1, volume: 0.35, delay: 0.2 })
		const { scene } = this.experience
		this.card = new Mesh(
			new PlaneGeometry(this.cardSize.x, this.cardSize.y),
			// Show the paper colours exactly as in the picker, not dimmed by the scene's tone mapping.
			new MeshBasicMaterial({ map: letterTexture, toneMapped: false }),
		)
		this.card.position.copy(this.envelope.position)
		// Inside the envelope: midway between the back panel (x ≈ -0.027) and the
		// pocket (x ≈ -0.020), in front of the open flap.
		this.card.position.z -= 0.0235
		scene.add(this.card)
		const raycaster = new Raycaster()
		const pointer = new Vector2()
		setCardPicker((clientX, clientY) => {
			const { sizes, camera } = this.experience
			pointer.set((clientX / sizes.width) * 2 - 1, -(clientY / sizes.height) * 2 + 1)
			raycaster.setFromCamera(pointer, camera.instance)
			return raycaster.intersectObject(this.card)[0]?.uv
		})

		const centerY = this.envelope.position.y
		// Lower the envelope while the flap opens so the open flap stays in frame.
		gsap.to([this.envelope.position, this.card.position], {
			y: `-=${this.flapHeight / 2}`,
			duration: 1.1,
			delay: 0.2,
			ease: 'power2.inOut',
		})
		// Positive angle swings the flap toward the camera, then up behind the card.
		return gsap
			.to(this.flap.rotation, {
				z: Math.PI,
				duration: 1.1,
				delay: 0.2,
				ease: 'power2.inOut',
				// A shade from 2 mm away is gone a few degrees into the lift; any slower and the
				// dark strip under the flap shows as it opens.
				onUpdate: () => {
					this.flapLift.value = MathUtils.smoothstep(this.flap.rotation.z, 0, 0.3)
				},
			})
			.then(() => {
				// Pull the card halfway out, hold, then drop the envelope away so the
				// whole card is readable for writing and signing.
				play('page', { offset: 0.2 })
				this.#celebrate()
				gsap.timeline()
					.to(this.card.position, { y: '+=0.3', duration: 0.9, ease: 'power2.out' })
					.to(this.envelope.position, { y: -4, duration: 2, ease: 'power2.in' }, '+=0.8')
					.to(this.card.position, { y: centerY, duration: 1.2, ease: 'power2.inOut' }, '<')
					.call(() => {
						this.framed = true
						// The keyboard may have opened while the card was still sliding out.
						this.refit()
					})
			})
	}

	/** Folds the signed card into a paper plane. */
	/** Distance and height that fit the card on screen between the style picker and the buttons. */
	#frame() {
		const { camera, sizes } = this.experience
		const band = cardBand()
		const bandHeight = Math.max(band.bottom - band.top, sizes.height * 0.3)
		const viewHeight = 2 * Math.tan(MathUtils.degToRad(camera.instance.fov / 2))
		// 2 is the desktop framing; narrow or short screens push the card back until it fits.
		const distance = Math.max(
			2,
			(this.cardSize.x * sizes.height) / (0.9 * sizes.width * viewHeight),
			(this.cardSize.y * sizes.height) / (bandHeight * viewHeight),
		)
		const worldPerPixel = (distance * viewHeight) / sizes.height
		return {
			y: camera.target.y + (sizes.height / 2 - band.top - bandHeight / 2) * worldPerPixel,
			z: camera.instance.position.z - distance,
		}
	}

	/** Keeps the card in frame while the viewport changes, such as the keyboard opening. */
	refit() {
		if (!this.framed) return
		const { y, z } = this.#frame()
		gsap.to(this.card.position, { y, z: z - 0.0235, duration: 0.4, ease: 'power2.out', overwrite: true })
	}

	fold() {
		this.framed = false
		const update = this.#crease()
		const mesh = this.card
		const state = { pose: 0 }
		const flat = new Quaternion()
		// Seen from behind and above, nose away and slightly right.
		const pose = new Quaternion()
			.setFromEuler(new Euler(0.6, 1.3, 0))
			.multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2))
		const timeline = gsap.timeline({
			onUpdate: () => {
				mesh.quaternion.slerpQuaternions(flat, pose, state.pose)
				update(state)
			},
		})
		let creases = 0
		// Each crease lands on the fold settling flat: a crinkle from the rustle, cued to the step's end.
		const step = (name, duration, rate, position, ease = 'power2.inOut') => {
			state[name] = 0
			const offset = CRINKLES[creases++ % CRINKLES.length]
			timeline
				.call(() => play('paper', { rate, offset, duration: 0.3, delay: duration - 0.05 }), null, position)
				.to(state, { [name]: 1, duration, ease }, '<')
		}

		step('corners', 0.4, 1.2)
		step('edges', 0.4, 1.3)
		step('half', 0.45, 1)
		timeline
			.to(state, { pose: 1, duration: 0.8, ease: 'power2.inOut' }, '<')
			.to(mesh.position, { y: '-=0.1', z: '-=0.5', duration: 0.8, ease: 'power2.inOut' }, '<')
		step('wings', 0.35, 1.4, '-=0.35', 'back.out(1.6)')
		step('tail', 0.5, 1.6)
		step('round', 0.35, 1.8)
		return timeline.then()
	}

	/** Throws the plane; resolves with its speed along the nose once launched, for the sky to carry on. */
	fly() {
		const { position, quaternion, rotation } = this.card
		const nose = new Vector3(1, 0, 0).applyQuaternion(quaternion)
		const pull = position.clone().addScaledVector(nose, -0.15)
		// Short: the nose points up, and a longer launch carries the plane out the top of the frame.
		const distance = 1.2
		const launch = position.clone().addScaledVector(nose, distance)
		const duration = 0.6

		// The whoosh peaks about 0.9 s after this offset: as the plane leaves the frame.
		play('whoosh', { offset: 0.15 })
		return gsap
			.timeline()
			.to(position, { x: pull.x, y: pull.y, z: pull.z, duration: 0.35, ease: 'power2.out' })
			.to(position, { x: launch.x, y: launch.y, z: launch.z, duration, ease: 'power2.in' })
			.to(rotation, { x: '-=0.15', duration, ease: 'power1.in' }, '<')
			.call(() => this.#celebrate(), null, 0.35)
			.then(() => (2 * distance) / duration)
	}

	#celebrate() {
		const { camera, world } = this.experience
		const origin = this.card.position.clone().setZ(this.card.position.z + 0.05)
		const scale = (camera.instance.position.z - origin.z) / camera.instance.position.z
		world.particles.burst(origin, bursts.letter, scale)
	}

	// Swaps the flat card for a pre-creased copy and returns its fold(state) updater.
	#crease() {
		const mesh = this.card
		const { width, height } = mesh.geometry.parameters
		const origami = createOrigami(width, height, paperPlane(width, height))
		mesh.geometry.dispose()
		mesh.geometry = origami.geometry
		mesh.material.vertexColors = true
		mesh.material.needsUpdate = true
		// Folding moves vertices outside the flat sheet's bounding sphere.
		mesh.frustumCulled = false

		const back = new Mesh(
			origami.geometry,
			new MeshBasicMaterial({
				map: paperBackTexture(width / height),
				color: 0xf0f0f0,
				side: BackSide,
				vertexColors: true,
				toneMapped: false,
			}),
		)
		back.frustumCulled = false
		mesh.add(back)
		return (state) => origami.fold(state, mesh.quaternion)
	}
}

// Back of the sheet: plain paper with a faint outline, so flaps folded onto paper of the
// same colour stay readable.
function paperBackTexture(aspect) {
	const canvas = document.createElement('canvas')
	canvas.width = 1024
	canvas.height = Math.round(1024 / aspect)
	const context = canvas.getContext('2d')
	const { bg, ink } = themes[style.background]
	context.fillStyle = bg
	context.fillRect(0, 0, canvas.width, canvas.height)
	context.strokeStyle = `rgba(${ink}, 0.35)`
	context.lineWidth = 6
	context.strokeRect(0, 0, canvas.width, canvas.height)
	const texture = new CanvasTexture(canvas)
	texture.colorSpace = SRGBColorSpace
	return texture
}

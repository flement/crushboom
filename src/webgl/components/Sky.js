import gsap from 'gsap'
import {
	AdditiveBlending,
	CanvasTexture,
	Color,
	DoubleSide,
	InstancedMesh,
	MathUtils,
	Matrix4,
	MeshBasicMaterial,
	Object3D,
	Quaternion,
	Sprite,
	SpriteMaterial,
	Vector3,
} from 'three'
import Experience from 'core/Experience.js'
import addHeartTail from 'utils/heartTail.js'
import { themes } from '@/scripts/letter.js'
import { play } from '@/scripts/sound.js'

const COUNT = 160
const FLOCK_SPEED = 2
// Distance a plane travels before it loops back; the far end stays inside the camera's far plane.
const SPAN = 26
// Mostly into the depth, so the flock converges on a vanishing point inside the frame, upper right.
const HEADING = new Vector3(0.2, 0.1, -1).normalize()
// The swarm circles a point this far behind the quote, where the planes stay a readable size.
const SWARM_Z = -5
// Lets the glint play before the pointer can pull the flock away.
const SWARM_DELAY = 2.5
const STEER = 2.5
const WORLD_UP = new Vector3(0, 1, 0)

/**
 * A flock of paper planes all heading for the same horizon; the visitor's plane joins it.
 * Once the pointer moves, the whole flock swarms around it instead.
 */
export default class Sky {
	#planes = []
	#card = null
	#cardSpeed = 0
	#direction = new Vector3()
	#origin = new Vector3()
	#side = new Vector3()
	#up = new Vector3()
	#heading = new Quaternion()
	#fade = { value: 0 }
	#dummy = new Object3D()
	#tilt = new Quaternion()
	#nose = new Vector3()
	#turn = null
	/** The visitor's plane as a swarm member, set when swarming starts. */
	#cardPlane = null
	#swarming = false
	#pointer = new Vector3()
	#target = new Vector3()
	#steer = new Vector3()
	#facing = new Quaternion()
	#basis = new Matrix4()
	#side2 = new Vector3()
	#up2 = new Vector3()

	constructor() {
		this.experience = new Experience()
	}

	/** @param {import('three').Mesh} card The folded plane, already launched with speed along its nose. */
	show(card, speed) {
		const { scene } = this.experience
		this.#card = card
		this.#cardSpeed = speed
		this.#direction.copy(HEADING)
		this.#side.crossVectors(this.#direction, new Vector3(0, 1, 0)).normalize()
		this.#up.crossVectors(this.#side, this.#direction).normalize()
		// The plane model flies nose first along +x with its wings up on -z.
		this.#heading.setFromRotationMatrix(
			new Matrix4().makeBasis(this.#direction, this.#side, this.#up.clone().negate()),
		)
		// The visitor's plane starts a third of the way along the flight path.
		this.#origin.copy(card.position).addScaledVector(this.#direction, -SPAN / 3)

		// The visitor's plane banks into the flock's heading; it moves along its own nose, so its path curves.
		const from = card.quaternion.clone()
		const turn = { t: 0 }
		this.#turn = gsap.to(turn, {
			t: 1,
			duration: 1.2,
			ease: 'power2.out',
			onUpdate: () => card.quaternion.slerpQuaternions(from, this.#heading, turn.t),
		})

		// Light papers mostly: the night paper reads as a hole in the sky when it is common.
		const colors = ['white', 'pink', 'cream', 'white', 'pink', 'red', 'cream', 'pink', 'night'].map(
			(name) => new Color(themes[name].bg),
		)
		const material = new MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: DoubleSide })
		addHeartTail(material, card.userData.heartTail)
		this.mesh = new InstancedMesh(card.geometry.clone(), material, COUNT)
		this.mesh.frustumCulled = false
		for (let i = 0; i < COUNT; i++) {
			this.#planes.push({
				progress: MathUtils.randFloat(-SPAN / 2, SPAN),
				side: MathUtils.randFloatSpread(10),
				up: MathUtils.randFloatSpread(7),
				speed: FLOCK_SPEED * MathUtils.randFloat(0.75, 1.25),
				scale: MathUtils.randFloat(0.55, 1),
				phase: Math.random() * Math.PI * 2,
				life: 0,
				position: new Vector3(),
				velocity: new Vector3(),
				quaternion: new Quaternion(),
				// Swarm: each plane circles the pointer on its own orbit.
				radius: MathUtils.randFloat(0.6, 3),
				orbit: MathUtils.randFloat(0.4, 1.1) * (Math.random() < 0.5 ? -1 : 1),
				maxSpeed: MathUtils.randFloat(3, 5.5),
			})
			this.mesh.setColorAt(i, colors[i % colors.length])
		}
		scene.add(this.mesh)
		gsap.to(this.#fade, { value: 1, duration: 2.5, ease: 'power1.inOut' })
		gsap.delayedCall(1, () => this.#glint())
		gsap.delayedCall(SWARM_DELAY, () => {
			addEventListener('pointermove', this.#onPointer)
			addEventListener('pointerdown', this.#onPointer)
		})
	}

	#onPointer = (event) => {
		const camera = this.experience.camera.instance
		const ray = this.#pointer
			.set((event.clientX / innerWidth) * 2 - 1, -(event.clientY / innerHeight) * 2 + 1, 0.5)
			.unproject(camera)
			.sub(camera.position)
			.normalize()
		ray.multiplyScalar((SWARM_Z - camera.position.z) / ray.z).add(camera.position)
		if (this.#swarming) return
		this.#swarming = true
		this.#turn.kill()
		for (const plane of this.#planes) plane.velocity.copy(this.#direction).multiplyScalar(plane.speed)
		this.#cardPlane = {
			position: this.#card.position,
			quaternion: this.#card.quaternion,
			velocity: new Vector3(1, 0, 0).applyQuaternion(this.#card.quaternion).multiplyScalar(this.#cardSpeed),
			radius: 0.4,
			orbit: 0.8,
			phase: 0,
			maxSpeed: 4.5,
		}
	}

	// Seeks a point on the plane's orbit around the pointer, slowing as it arrives, and turns to face its velocity.
	#swarm(plane, time, delta) {
		const angle = time * plane.orbit + plane.phase
		this.#target
			.set(Math.cos(angle), Math.sin(angle * 0.7) * 0.6, Math.sin(angle))
			.multiplyScalar(plane.radius)
			.add(this.#pointer)
		const desired = this.#target.sub(plane.position)
		desired.setLength(Math.min(plane.maxSpeed, desired.length() * 2))
		this.#steer.subVectors(desired, plane.velocity).multiplyScalar(Math.min(1, STEER * delta))
		plane.velocity.add(this.#steer)
		plane.position.addScaledVector(plane.velocity, delta)

		const speed = plane.velocity.length()
		if (speed < 0.05) return
		this.#nose.copy(plane.velocity).divideScalar(speed)
		this.#side2.crossVectors(this.#nose, WORLD_UP)
		if (this.#side2.lengthSq() < 1e-4) return
		this.#side2.normalize()
		this.#up2.crossVectors(this.#side2, this.#nose).negate()
		this.#facing.setFromRotationMatrix(this.#basis.makeBasis(this.#nose, this.#side2, this.#up2))
		plane.quaternion.slerp(this.#facing, 1 - Math.exp(-6 * delta))
	}

	// A sparkle on the visitor's plane, just before it blends into the flock.
	#glint() {
		const sprite = new Sprite(
			new SpriteMaterial({
				map: sparkleTexture(),
				blending: AdditiveBlending,
				depthWrite: false,
				toneMapped: false,
				color: 0xffd2a0,
			}),
		)
		sprite.scale.setScalar(0)
		this.#card.add(sprite)
		play('successDing')
		gsap.timeline({ onComplete: () => sprite.removeFromParent() })
			.to(sprite.scale, { x: 1.6, y: 1.6, duration: 0.35, ease: 'back.out(2)' })
			.to(sprite.material, { rotation: Math.PI / 2, duration: 1.1, ease: 'power1.inOut' }, 0)
			.to(sprite.scale, { x: 0, y: 0, duration: 0.7, ease: 'power2.in' }, 0.45)
	}

	update(delta) {
		if (!this.mesh) return
		const time = this.experience.timer.getElapsed()
		const dummy = this.#dummy

		this.#planes.forEach((plane, i) => {
			if (this.#swarming) {
				this.#swarm(plane, time, delta)
				plane.life = MathUtils.damp(plane.life, 1, 2, delta)
			} else {
				plane.progress += plane.speed * delta
				if (plane.progress > SPAN) plane.progress -= SPAN * 1.5
				// Grown in after they enter, shrunk to nothing before they loop.
				plane.life =
					MathUtils.smoothstep(plane.progress, 0, 3) *
					(1 - MathUtils.smoothstep(plane.progress, SPAN - 6, SPAN))
				plane.position
					.copy(this.#origin)
					.addScaledVector(this.#direction, plane.progress)
					.addScaledVector(this.#side, plane.side)
					.addScaledVector(this.#up, plane.up + Math.sin(time * 1.3 + plane.phase) * 0.15)
				plane.quaternion.copy(this.#heading)
			}
			dummy.position.copy(plane.position)
			dummy.quaternion
				.copy(plane.quaternion)
				.multiply(this.#tilt.setFromAxisAngle(AXIS_X, Math.sin(time * 1.1 + plane.phase) * 0.25))
			dummy.scale.setScalar(plane.scale * plane.life * this.#fade.value)
			dummy.updateMatrix()
			this.mesh.setMatrixAt(i, dummy.matrix)
		})
		this.mesh.instanceMatrix.needsUpdate = true

		if (this.#swarming) return this.#swarm(this.#cardPlane, time, delta)
		this.#cardSpeed = MathUtils.damp(this.#cardSpeed, FLOCK_SPEED, 0.8, delta)
		this.#nose.set(1, 0, 0).applyQuaternion(this.#card.quaternion)
		this.#card.position.addScaledVector(this.#nose, this.#cardSpeed * delta)
	}
}

const AXIS_X = new Vector3(1, 0, 0)

function sparkleTexture() {
	const size = 256
	const canvas = document.createElement('canvas')
	canvas.width = canvas.height = size
	const context = canvas.getContext('2d')
	const center = size / 2
	const halo = context.createRadialGradient(center, center, 0, center, center, center)
	halo.addColorStop(0, 'rgba(255,255,255,0.9)')
	halo.addColorStop(0.15, 'rgba(255,255,255,0.35)')
	halo.addColorStop(1, 'rgba(255,255,255,0)')
	context.fillStyle = halo
	context.fillRect(0, 0, size, size)
	// Four-point star: thin rays along both axes.
	context.fillStyle = 'white'
	for (const angle of [0, Math.PI / 2]) {
		context.save()
		context.translate(center, center)
		context.rotate(angle)
		context.beginPath()
		context.moveTo(-center, 0)
		context.quadraticCurveTo(0, -6, center, 0)
		context.quadraticCurveTo(0, 6, -center, 0)
		context.fill()
		context.restore()
	}
	return new CanvasTexture(canvas)
}

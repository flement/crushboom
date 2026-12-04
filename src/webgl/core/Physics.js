import RAPIER from '@dimforge/rapier3d-compat'
import { Matrix4, Quaternion, Vector3 } from 'three'

const STEP = 1 / 60

const position = new Vector3()
const quaternion = new Quaternion()
const scale = new Vector3()
const matrix = new Matrix4()
const parentInverse = new Matrix4()

/** Rapier world stepped at a fixed 60 Hz, whatever the display refresh rate. */
export default class Physics {
	enabled = false
	/** @type {Map<import('three').Object3D, RAPIER.RigidBody>} */
	bodies = new Map()
	#accumulator = 0

	constructor() {
		this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })

		// Fixed slab above the frame that stops the ornament from being flung up and over.
		const ceiling = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 6, 0))
		this.world.createCollider(RAPIER.ColliderDesc.cuboid(10, 1, 10), ceiling)
	}

	/** Creates a rigid body with one collider, synced to object when given. */
	addBody = (bodyDesc, colliderDesc, object) => {
		const body = this.world.createRigidBody(bodyDesc)
		this.world.createCollider(colliderDesc, body)
		if (object) this.bodies.set(object, body)
		return body
	}

	update(delta) {
		if (this.enabled) {
			// Capped so a frame after a stall does not run a burst of catch-up steps.
			this.#accumulator = Math.min(this.#accumulator + delta, STEP * 4)
			while (this.#accumulator >= STEP) {
				this.world.step()
				this.#accumulator -= STEP
			}
		}
		// Synced even when paused so objects start at their body's pose.
		for (const [object, body] of this.bodies) setWorldTransform(object, body.translation(), body.rotation())
	}
}

// Bodies live in world space; objects may be nested (the ribbon's last bone).
function setWorldTransform(object, translation, rotation) {
	object.updateWorldMatrix(true, false)
	scale.setFromMatrixScale(object.matrixWorld)
	matrix.compose(position.copy(translation), quaternion.copy(rotation), scale)
	if (object.parent) matrix.premultiply(parentInverse.copy(object.parent.matrixWorld).invert())
	matrix.decompose(object.position, object.quaternion, object.scale)
}

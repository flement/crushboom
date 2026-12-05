import { Matrix4, Quaternion, Vector3 } from 'three'

const STEP = 1 / 60
const SUBSTEPS = 10
const H = STEP / SUBSTEPS
// The pointer teleports, so it pushes softly: bodies leave it at 5 units/s per unit of overlap, 2 at most.
// Fitted to Rapier's soft contacts, which this replaces, over sweeps and jumps of the pointer through the heart.
const POINTER_PUSH = 5
const POINTER_MAX_SPEED = 2
// A moving pointer also hands a share of its speed to what it hits, so a fast sweep pushes instead of passing through.
// The view is ~3.75 units tall, so a medium mouse move runs at ~3 units/s: a 0.15 share keeps those as gentle as the soft push.
const POINTER_SWEEP_SHARE = .5
const POINTER_MAX_SWEEP = 3

const position = new Vector3()
const quaternion = new Quaternion()
const scale = new Vector3()
const matrix = new Matrix4()
const parentInverse = new Matrix4()
const Z = new Vector3(0, 0, 1)

/**
 * Rigid plates moving in the xy plane and turning around z, joined by hinges: every hinge of the ornament
 * turns around z, so its motion is planar. Small-step XPBD (Müller et al. 2020) at a fixed 60 Hz.
 */
export default class Physics {
	enabled = false
	gravity = { x: 0, y: -9.81 }
	bodies = []
	hinges = []
	/** Half-planes every outline stays inside, as nx * x + ny * y <= offset. The ceiling stops the ornament from being flung up and over. */
	planes = [{ nx: 0, ny: 1, offset: 5 }]
	/** Circle that pushes the bodies away, or null. It is swept from (px, py), where the last step left it, to (x, y). */
	pointer = null
	#accumulator = 0

	/**
	 * A uniform plate with a convex, counter-clockwise outline, in the frame of object; fixed when mass is 0.
	 * x, y is the body origin, like an Object3D.
	 */
	addBody({ x = 0, y = 0, angle = 0, mass = 0, outline = [], object = null } = {}) {
		const { com, inertia } = massOf(outline, mass)
		const body = {
			angle,
			com,
			object,
			outline: outline.map(([px, py]) => [px - com[0], py - com[1]]),
			invMass: mass ? 1 / mass : 0,
			invInertia: mass ? 1 / inertia : 0,
			vx: 0,
			vy: 0,
			w: 0,
		}
		;[body.x, body.y] = rotate(angle, com[0], com[1])
		body.x += x
		body.y += y
		this.bodies.push(body)
		return body
	}

	/**
	 * Pins anchorB of b onto anchorA of a (points in each object's frame), moving b there.
	 * damping slows the hinge's turning, in 1/s; limit bounds b.angle - a.angle.
	 */
	addHinge(a, b, anchorA, anchorB, { damping = 0, limit = Infinity } = {}) {
		const hinge = {
			a,
			b,
			anchorA: [anchorA[0] - a.com[0], anchorA[1] - a.com[1]],
			anchorB: [anchorB[0] - b.com[0], anchorB[1] - b.com[1]],
			damping,
			limit,
		}
		const [ax, ay] = rotate(a.angle, ...hinge.anchorA)
		const [bx, by] = rotate(b.angle, ...hinge.anchorB)
		b.x = a.x + ax - bx
		b.y = a.y + ay - by
		this.hinges.push(hinge)
		return hinge
	}

	/** Removes body and its hinges. */
	removeBody(body) {
		this.bodies = this.bodies.filter((other) => other !== body)
		this.hinges = this.hinges.filter(({ a, b }) => a !== body && b !== body)
	}

	update(delta) {
		if (this.enabled) {
			// Capped so a frame after a stall does not run a burst of catch-up steps.
			this.#accumulator = Math.min(this.#accumulator + delta, STEP * 4)
			const steps = Math.floor(this.#accumulator / STEP)
			this.#accumulator -= steps * STEP
			const count = steps * SUBSTEPS
			const { pointer } = this
			const circle = pointer && {
				radius: pointer.radius,
				vx: (pointer.x - pointer.px) / (count * H),
				vy: (pointer.y - pointer.py) / (count * H),
			}
			for (let i = 1; i <= count; i++) {
				if (circle) {
					circle.x = pointer.px + (pointer.x - pointer.px) * (i / count)
					circle.y = pointer.py + (pointer.y - pointer.py) * (i / count)
				}
				this.#substep(circle)
			}
			if (pointer && count) {
				pointer.px = pointer.x
				pointer.py = pointer.y
			}
		}
		// Synced even when paused so objects start at their body's pose.
		for (const body of this.bodies) if (body.object) sync(body)
	}

	#substep(circle) {
		const dynamic = this.bodies.filter((body) => body.invMass)
		for (const body of dynamic) {
			body.vx += this.gravity.x * H
			body.vy += this.gravity.y * H
			body.px = body.x
			body.py = body.y
			body.pa = body.angle
			body.x += body.vx * H
			body.y += body.vy * H
			body.angle += body.w * H
		}
		for (const hinge of this.hinges) solveHinge(hinge)
		for (const body of dynamic) for (const plane of this.planes) collidePlane(body, plane)
		for (const body of dynamic) {
			body.vx = (body.x - body.px) / H
			body.vy = (body.y - body.py) / H
			body.w = (body.angle - body.pa) / H
			if (circle) collideCircle(body, circle)
		}
		for (const { a, b, damping } of this.hinges) {
			if (!damping) continue
			const impulse = ((b.w - a.w) * (1 - 1 / (1 + damping * H))) / (a.invInertia + b.invInertia)
			a.w += a.invInertia * impulse
			b.w -= b.invInertia * impulse
		}
	}
}

/** Convex hull of 2D points, counter-clockwise (Andrew's monotone chain). */
export function convexHull(points) {
	const sorted = [...points].sort((p, q) => p[0] - q[0] || p[1] - q[1])
	const cross = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0])
	const half = (list) => {
		const hull = []
		for (const point of list) {
			while (hull.length > 1 && cross(hull.at(-2), hull.at(-1), point) <= 0) hull.pop()
			hull.push(point)
		}
		hull.pop()
		return hull
	}
	return [...half(sorted), ...half(sorted.reverse())]
}

const rotate = (angle, x, y) => {
	const cos = Math.cos(angle)
	const sin = Math.sin(angle)
	return [cos * x - sin * y, sin * x + cos * y]
}

// Centre of mass and moment of inertia around it of a uniform polygon.
function massOf(outline, mass) {
	let area = 0
	let cx = 0
	let cy = 0
	let moment = 0
	outline.forEach(([x0, y0], i) => {
		const [x1, y1] = outline[(i + 1) % outline.length]
		const cross = x0 * y1 - x1 * y0
		area += cross / 2
		cx += ((x0 + x1) * cross) / 6
		cy += ((y0 + y1) * cross) / 6
		moment += (cross * (x0 * x0 + x0 * x1 + x1 * x1 + y0 * y0 + y0 * y1 + y1 * y1)) / 12
	})
	if (!area) return { com: [0, 0], inertia: 0 }
	const com = [cx / area, cy / area]
	return { com, inertia: mass * (moment / area - com[0] ** 2 - com[1] ** 2) }
}

// Moves body by the positional impulse (px, py) applied at (rx, ry) from its centre of mass.
function shift(body, rx, ry, px, py) {
	body.x += px * body.invMass
	body.y += py * body.invMass
	body.angle += (rx * py - ry * px) * body.invInertia
}

// Inverse mass of body felt along the unit direction (nx, ny) at (rx, ry) from its centre of mass.
const weight = (body, rx, ry, nx, ny) => body.invMass + body.invInertia * (rx * ny - ry * nx) ** 2

function solveHinge({ a, b, anchorA, anchorB, limit }) {
	const [rax, ray] = rotate(a.angle, ...anchorA)
	const [rbx, rby] = rotate(b.angle, ...anchorB)
	const dx = b.x + rbx - a.x - rax
	const dy = b.y + rby - a.y - ray
	const distance = Math.hypot(dx, dy)
	if (distance > 1e-9) {
		const nx = dx / distance
		const ny = dy / distance
		const lambda = distance / (weight(a, rax, ray, nx, ny) + weight(b, rbx, rby, nx, ny))
		shift(a, rax, ray, nx * lambda, ny * lambda)
		shift(b, rbx, rby, -nx * lambda, -ny * lambda)
	}
	const turn = b.angle - a.angle
	const excess = turn - Math.max(-limit, Math.min(limit, turn))
	if (excess) {
		const lambda = excess / (a.invInertia + b.invInertia)
		a.angle += a.invInertia * lambda
		b.angle -= b.invInertia * lambda
	}
}

function collidePlane(body, { nx, ny, offset }) {
	for (const point of body.outline) {
		const [rx, ry] = rotate(body.angle, ...point)
		const depth = nx * (body.x + rx) + ny * (body.y + ry) - offset
		if (depth > 0) {
			const lambda = depth / weight(body, rx, ry, nx, ny)
			shift(body, rx, ry, -nx * lambda, -ny * lambda)
		}
	}
}

// Velocity level: the body leaves the circle at POINTER_SWEEP_SHARE of the speed the circle comes at it, or at
// POINTER_PUSH * overlap, whichever is faster.
function collideCircle(body, { x, y, radius, vx, vy }) {
	const { outline } = body
	if (!outline.length) return
	let inside = true
	let closest = Infinity
	let qx = 0
	let qy = 0
	let [ax, ay] = rotate(body.angle, ...outline.at(-1))
	for (const point of outline) {
		const [bx, by] = rotate(body.angle, ...point)
		const ex = bx - ax
		const ey = by - ay
		const cx = x - body.x - ax
		const cy = y - body.y - ay
		if (ex * cy - ey * cx < 0) inside = false
		const t = Math.max(0, Math.min(1, (cx * ex + cy * ey) / (ex * ex + ey * ey)))
		const distance = (cx - ex * t) ** 2 + (cy - ey * t) ** 2
		if (distance < closest) {
			closest = distance
			qx = ax + ex * t
			qy = ay + ey * t
		}
		ax = bx
		ay = by
	}
	const distance = Math.sqrt(closest)
	if ((!inside && distance >= radius) || distance < 1e-9) return
	// (qx, qy) is the closest outline point, from the centre of mass; the body moves away from the circle.
	const away = inside ? -1 : 1
	const nx = (away * (body.x + qx - x)) / distance
	const ny = (away * (body.y + qy - y)) / distance
	// A pointer on its way out, through the far edge or past it, would otherwise throw the body back at itself.
	if (vx * nx + vy * ny < 0) return
	const speed = (body.vx - body.w * qy) * nx + (body.vy + body.w * qx) * ny
	const target = Math.max(
		Math.min(POINTER_MAX_SPEED, POINTER_PUSH * (radius - away * distance)),
		Math.min(POINTER_MAX_SWEEP, POINTER_SWEEP_SHARE * (vx * nx + vy * ny)),
	)
	if (speed >= target) return
	const impulse = (target - speed) / weight(body, qx, qy, nx, ny)
	body.vx += nx * impulse * body.invMass
	body.vy += ny * impulse * body.invMass
	body.w += (qx * ny - qy * nx) * impulse * body.invInertia
}

// Bodies live in world space; objects may be nested (the ribbon's last bone).
function sync({ object, x, y, angle, com }) {
	const [cx, cy] = rotate(angle, ...com)
	object.updateWorldMatrix(true, false)
	scale.setFromMatrixScale(object.matrixWorld)
	matrix.compose(position.set(x - cx, y - cy, 0), quaternion.setFromAxisAngle(Z, angle), scale)
	if (object.parent) matrix.premultiply(parentInverse.copy(object.parent.matrixWorld).invert())
	matrix.decompose(object.position, object.quaternion, object.scale)
}

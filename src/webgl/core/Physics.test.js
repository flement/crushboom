// Run with: node src/webgl/core/Physics.test.js
import assert from 'node:assert/strict'
import Physics, { convexHull } from './Physics.js'

const square = convexHull([
	[0, 0],
	[1, 1],
	[1, 0],
	[0.5, 0.5],
	[0, 1],
	[0.5, 0],
])
assert.deepEqual(square, [
	[0, 0],
	[1, 0],
	[1, 1],
	[0, 1],
])

const box = [
	[-0.3, 0.5],
	[0.3, 0.5],
	[0.3, 1.5],
	[-0.3, 1.5],
]
const physics = new Physics()
const anchor = physics.addBody({ y: 3 })
const link = physics.addBody({ angle: 1, mass: 2, outline: box })
assert.deepEqual(link.com, [0, 1])
assert.ok(Math.abs(1 / link.invInertia - (2 * (0.6 ** 2 + 1)) / 12) < 1e-9)

const hinge = physics.addHinge(anchor, link, [0, 0], [0, 0], { damping: 5 })
physics.planes.push({ nx: 1, ny: 0, offset: 0.5 })
physics.enabled = true
const hingeGap = () => {
	const [x, y] = [link.x - Math.sin(link.angle) * -1, link.y - Math.cos(link.angle) * 1]
	return Math.hypot(x - anchor.x, y - anchor.y)
}
for (let i = 0; i < 600; i++) {
	physics.update(1 / 60)
	assert.ok(hingeGap() < 1e-3, `hinge pulled apart: ${hingeGap()}`)
	for (const [px, py] of link.outline) {
		const x = link.x + Math.cos(link.angle) * px - Math.sin(link.angle) * py
		assert.ok(x < 0.5 + 1e-3, `went through the wall: ${x}`)
	}
}
// Started up and to the left, swung into the wall at x = 0.5, and settles hanging straight down.
assert.ok(Math.cos(link.angle) < -0.9999, `not hanging: ${link.angle}`)

physics.removeBody(link)
assert.equal(physics.hinges.includes(hinge), false)
// A pointer that crosses the plate within one frame still pushes it along.
const swept = new Physics()
const plate = swept.addBody({ mass: 1, outline: box })
swept.addHinge(swept.addBody({ y: 3 }), plate, [0, 0], [0, 2])
swept.enabled = true
swept.pointer = { x: -1, y: 2, px: -1, py: 2, radius: 0.1 }
swept.update(1 / 60)
swept.pointer.x = 1
swept.update(1 / 60)
assert.ok(plate.vx > 1, `pointer went through: ${plate.vx}`)

console.log('physics ok')

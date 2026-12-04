// Run with: node src/webgl/utils/origami.test.js
import assert from 'node:assert/strict'
import createOrigami, { paperPlane } from './origami.js'

const width = 1.538869258
const height = 1
const h = height / 2
const eps = 1e-5

function check(preset, folded, inside) {
	const { geometry, fold, triangles } = createOrigami(width, height, preset(width, height))
	const position = geometry.attributes.position

	const area = triangles.reduce((sum, { v: [a, b, c] }) => {
		const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
		assert.ok(cross >= -1e-12, 'winding stays counter-clockwise')
		return sum + cross / 2
	}, 0)
	assert.ok(Math.abs(area - width * height) < eps, 'cuts keep the sheet area')

	triangles.forEach((t, i) =>
		t.v.forEach(([x, y], j) => {
			const n = i * 3 + j
			assert.ok(Math.abs(position.getX(n) - x) < eps && Math.abs(position.getY(n) - y) < eps)
			assert.ok(Math.abs(position.getZ(n)) < eps, 'unfolded sheet is flat')
		}),
	)

	fold(folded)
	for (let n = 0; n < position.count; n++) {
		const [x, y, z] = [position.getX(n), position.getY(n), position.getZ(n)]
		assert.ok(inside(x, y, z), `${preset.name}: (${x}, ${y}, ${z}) outside the folded shape`)
	}
	return { fold, position, triangles }
}

// Corners and edges flat: everything inside the dart outline, layers stacked on +z.
const plane = check(
	paperPlane,
	{ corners: 1, edges: 1 },
	(x, y, z) =>
		Math.abs(y) <= h + eps &&
		Math.abs(y) <= Math.tan(Math.PI / 8) * (width / 2 - x) + eps &&
		z >= -eps &&
		z <= 0.0024 + eps,
)
plane.fold({ corners: 1, edges: 1, half: 1, wings: 1 })
for (let n = 0; n < plane.position.count; n++) {
	assert.ok(Math.abs(plane.position.getY(n)) <= h * 0.7, 'wing span')
	assert.ok(plane.position.getZ(n) >= -h * 0.45 && plane.position.getZ(n) <= 0.01, 'height')
}

// Tail tucked: the back edge keeps only the middle of each lobe, the outer corners and the notch fold under.
const atBack = (state) => {
	plane.fold(state)
	let span = 0
	for (let n = 0; n < plane.position.count; n++)
		if (plane.position.getX(n) < -width / 2 + 1e-3) span = Math.max(span, Math.abs(plane.position.getY(n)))
	return span
}
assert.ok(atBack({ corners: 1, edges: 1, half: 1, wings: 1 }) > h * 0.6, 'untucked back reaches the wing tip')
assert.ok(atBack({ corners: 1, edges: 1, half: 1, wings: 1, tail: 1, round: 1 }) < h * 0.4, 'tucked back is narrower')
for (let n = 0; n < plane.position.count; n++)
	assert.ok(plane.position.getX(n) >= -width / 2 - eps, 'tucked flaps stay inside the sheet length')

// Corner flaps must stay clear of the notch: tucked again there, they would poke up through the wing.
for (const t of plane.triangles)
	assert.ok(!(t.wing && t.notch && (t.moves[2] >= 0 || t.moves[3] >= 0)), 'corner flaps stay out of the notch')

console.log('origami ok')

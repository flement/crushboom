import { BufferAttribute, BufferGeometry, Vector3 } from 'three'

// Lift between stacked layers so flat-folded paper does not z-fight. A step's lift must
// exceed twice the stack height before it, because folding flips the moving layers.
const LAYER = 0.0008

/**
 * Folds a width x height sheet (centred, facing +z) through `steps`.
 * Each step folds by 180° toward +z, around creases given in the sheet as left by the
 * previous steps: the side `normal` points to moves. Creases of one step must move
 * disjoint parts. `shape` optionally cuts the flat result further and places it in 3D.
 * fold(state) takes each step's progress in [0, 1] under its name.
 */
export default function createOrigami(width, height, { steps, shape }) {
	const dist = (p, { point, normal }) => (p[0] - point[0]) * normal[0] + (p[1] - point[1]) * normal[1]
	const reflect = (p, crease) => {
		const d = dist(p, crease)
		return [p[0] - 2 * d * crease.normal[0], p[1] - 2 * d * crease.normal[1]]
	}
	const flatAt = (p, t, count) => {
		for (let i = 0; i < count; i++) {
			const crease = steps[i].creases[t.moves[i]]
			if (crease) p = reflect(p, crease)
		}
		return p
	}

	// Pre-cut the sheet along every crease so each triangle stays rigid while folding.
	let triangles = [
		{ moves: [], v: [[-width / 2, -height / 2], [width / 2, -height / 2], [width / 2, height / 2]] },
		{ moves: [], v: [[-width / 2, -height / 2], [width / 2, height / 2], [-width / 2, height / 2]] },
	]
	const cut = (distance) => {
		triangles = triangles.flatMap((t) => split(t, (v) => distance(v, t)))
	}
	steps.forEach(({ creases }, i) => {
		for (const crease of creases) cut((v, t) => dist(flatAt(v, t, i), crease))
		for (const t of triangles) {
			const c = flatAt(centroid(t.v), t, i)
			t.moves[i] = creases.findIndex((crease) => dist(c, crease) > 0)
		}
	})
	for (const [flag, distance] of shape?.cuts ?? []) {
		const at = (v, t) => distance(flatAt(v, t, steps.length))
		cut(at)
		for (const t of triangles) t[flag] = at(centroid(t.v), t) > 0
	}

	const geometry = new BufferGeometry()
	const position = new BufferAttribute(new Float32Array(triangles.length * 9), 3)
	const color = new BufferAttribute(new Float32Array(triangles.length * 9), 3)
	const uv = triangles.flatMap((t) => t.v.flatMap(([x, y]) => [x / width + 0.5, y / height + 0.5]))
	geometry.setAttribute('position', position)
	geometry.setAttribute('color', color)
	geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))

	const rotate = (p, crease, angle) => {
		const d = dist(p, crease)
		const along = d * Math.cos(angle) - p[2] * Math.sin(angle)
		return [
			p[0] + (along - d) * crease.normal[0],
			p[1] + (along - d) * crease.normal[1],
			d * Math.sin(angle) + p[2] * Math.cos(angle) + (crease.lift * LAYER * angle) / Math.PI,
		]
	}

	const a = new Vector3()
	const b = new Vector3()
	const c = new Vector3()
	const maxLift = Math.max(...steps.flatMap(({ creases }) => creases.map(({ lift }) => lift)))
	const layers = new Float32Array(triangles.length)

	function fold(state, quaternion) {
		triangles.forEach((t, i) => {
			t.v.forEach(([x, y], j) => {
				let p = [x, y, 0]
				steps.forEach((step, k) => {
					const crease = step.creases[t.moves[k]]
					if (crease) p = rotate(p, crease, Math.PI * (state[step.name] ?? 0))
				})
				if (shape) p = shape.place(p, t, state)
				position.setXYZ(i * 3 + j, p[0], p[1], p[2])
			})
			// Stack height, ignoring the swing of a fold in progress: folding flips the moving layers.
			layers[i] = steps.reduce((layer, step, k) => {
				const crease = step.creases[t.moves[k]]
				return crease ? layer + (crease.lift - 2 * layer) * (state[step.name] ?? 0) : layer
			}, 0)
		})

		const top = Math.max(...layers)
		triangles.forEach((t, i) => {
			// Headlight shading: a sheet facing the camera keeps its unlit look, turned sheets
			// darken, and layers under a flap darken a little so same-colour flaps stay readable.
			a.fromBufferAttribute(position, i * 3)
			b.fromBufferAttribute(position, i * 3 + 1).sub(a)
			c.fromBufferAttribute(position, i * 3 + 2).sub(a)
			const normal = b.cross(c).normalize()
			if (quaternion) normal.applyQuaternion(quaternion)
			const light = (0.7 + 0.3 * Math.abs(normal.z)) * (1 - (0.14 * (top - layers[i])) / maxLift)
			for (let j = 0; j < 3; j++) color.setXYZ(i * 3 + j, light, light, light)
		})
		position.needsUpdate = true
		color.needsUpdate = true
	}

	fold({})
	return { geometry, fold, triangles }
}

/** Dart: nose on +x, wings up on -z. Steps: corners, edges, then shape progress half, wings. */
export function paperPlane(width, height) {
	const h = height / 2
	const keel = h * 0.35
	const keelAngle = (85 * Math.PI) / 180
	const dihedral = 0.1
	const point = [width / 2, 0]
	const s = Math.sin(Math.PI / 8)
	const c = Math.cos(Math.PI / 8)
	return {
		steps: [
			{
				name: 'corners',
				creases: [
					{ point, normal: [Math.SQRT1_2, Math.SQRT1_2], lift: 1 },
					{ point, normal: [Math.SQRT1_2, -Math.SQRT1_2], lift: 1 },
				],
			},
			{
				name: 'edges',
				creases: [
					{ point, normal: [s, c], lift: 3 },
					{ point, normal: [s, -c], lift: 3 },
				],
			},
		],
		shape: {
			cuts: [
				['top', ([, y]) => y],
				['wing', ([, y]) => Math.abs(y) - keel],
			],
			// Both halves swing down around the centre crease, then each wing back out.
			place([x, y, z], t, { half = 0, wings = 0 }) {
				const side = t.top ? 1 : -1
				const v = side * y
				const keelTurn = keelAngle * half
				const wingTurn = keelTurn - (keelAngle - dihedral) * wings
				const hinge = t.wing ? keel : 0
				const angle = t.wing ? wingTurn : keelTurn
				return [
					x,
					side *
						(hinge * Math.cos(keelTurn) + (v - hinge) * Math.cos(angle) + z * Math.sin(angle)),
					-hinge * Math.sin(keelTurn) - (v - hinge) * Math.sin(angle) + z * Math.cos(angle),
				]
			},
		},
	}
}

function centroid(v) {
	return [(v[0][0] + v[1][0] + v[2][0]) / 3, (v[0][1] + v[1][1] + v[2][1]) / 3]
}

// Splits a triangle along distance(v) = 0, keeping its winding and flags.
function split(t, distance) {
	const d = t.v.map(distance)
	const sign = d.map((x) => (Math.abs(x) < 1e-9 ? 0 : Math.sign(x)))
	if (!sign.includes(1) || !sign.includes(-1)) return [t]

	const at = (i, j) => {
		const k = d[i] / (d[i] - d[j])
		return [t.v[i][0] + (t.v[j][0] - t.v[i][0]) * k, t.v[i][1] + (t.v[j][1] - t.v[i][1]) * k]
	}
	const tri = (...v) => ({ ...t, moves: [...t.moves], v })

	const zero = sign.indexOf(0)
	if (zero >= 0) {
		const [i, j, k] = [zero, (zero + 1) % 3, (zero + 2) % 3]
		const p = at(j, k)
		return [tri(t.v[i], t.v[j], p), tri(t.v[i], p, t.v[k])]
	}
	const i = sign.findIndex((s) => sign.indexOf(s) === sign.lastIndexOf(s))
	const [j, k] = [(i + 1) % 3, (i + 2) % 3]
	const p = at(i, j)
	const q = at(i, k)
	return [tri(t.v[i], p, q), tri(p, t.v[j], t.v[k]), tri(p, t.v[k], q)]
}

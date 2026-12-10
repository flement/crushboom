import {
	BufferAttribute,
	BufferGeometry,
	CircleGeometry,
	Color,
	DoubleSide,
	DynamicDrawUsage,
	ExtrudeGeometry,
	InstancedMesh,
	MathUtils,
	Matrix4,
	MeshStandardMaterial,
	OctahedronGeometry,
	Points,
	Quaternion,
	ShaderMaterial,
	Shape,
	Vector2,
	Vector3,
} from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import Experience from 'core/Experience.js'

const COUNT = 1500
const MOTE = 0
const SPARK = 1
const GLINT = 2
const HEART = 3

const RED = new Color(0xe8323f)
const ROSE = new Color(0xff7a85)
const BLUSH = new Color(0xffe0e4)
const FOIL = [new Color(0xff4d5e), new Color(0xe0303f), new Color(0xff8a94)]
const RUBY = [new Color(0xff6e72), new Color(0xff8f93), new Color(0xd94452)]

export const effects = {
	glint: { kind: GLINT, palette: [BLUSH], speed: 0, size: 0.16, life: 1, gravity: 0, drag: 0 },
	sparkle: {
		kind: MOTE,
		palette: [RED, ROSE],
		speed: 1.5,
		size: 0.03,
		life: 1.6,
		gravity: -0.8,
		drag: 2.5,
		spread: 0.05,
	},
	sparks: {
		kind: SPARK,
		palette: [RED],
		speed: 5,
		size: 0.03,
		life: 0.8,
		gravity: -4,
		drag: 2.5,
		spread: 0.1,
	},
	chips: {
		mesh: 'gems',
		palette: RUBY,
		speed: 2.2,
		size: 0.05,
		life: 2,
		gravity: -5,
		drag: 1,
		spin: 12,
		spread: 0.03,
	},
	shards: {
		mesh: 'shards',
		palette: RUBY,
		speed: 3.5,
		size: 0.06,
		life: 2.6,
		gravity: -5,
		drag: 1.2,
		spin: 10,
		spread: 0.3,
	},
	gems: {
		mesh: 'gems',
		palette: RUBY,
		speed: 2.5,
		size: 0.1,
		life: 2,
		gravity: -10,
		drag: 1.2,
		spin: 4,
		spread: 0.25,
		up: 1,
	},
	flakes: {
		mesh: 'flakes',
		palette: FOIL,
		speed: 2.5,
		size: 0.05,
		life: 3.5,
		gravity: -1.2,
		drag: 2.5,
		spin: 8,
		spread: 0.3,
	},
	flash: {
		kind: GLINT,
		palette: [BLUSH],
		speed: 0.3,
		size: 0.6,
		life: 0.45,
		gravity: 0,
		drag: 3,
		spread: 0.2,
	},
	trail: {
		kind: HEART,
		palette: [RED, ROSE],
		speed: 0.12,
		size: 0.035,
		life: 1.4,
		gravity: -0.15,
		drag: 2,
	},
}

export const bursts = {
	tap: (strength) => [
		[1, effects.glint],
		[3 * strength, effects.chips],
		[12 * strength, effects.sparkle],
		[6 * strength, { ...effects.sparks, speed: 2 + strength }],
	],
	shatter: [
		[2, effects.flash],
		[90, effects.sparks],
		[45, effects.shards],
		[20, effects.gems],
		[45, effects.flakes],
		[90, { ...effects.sparkle, speed: 3, spread: 0.3 }],
	],
	letter: [
		[45, { ...effects.flakes, speed: 3, spread: 1.5, up: 1.5 }],
		[5, { ...effects.glint, spread: 1.5 }],
	],
}

const vertexShader = /* glsl */ `
	attribute vec3 aVelocity;
	attribute vec3 aColor;
	attribute float aSize;
	attribute float aProgress;
	attribute float aKind;
	attribute float aSeed;
	uniform float uScale;
	uniform vec2 uResolution;
	uniform float uFocus;
	uniform float uTime;
	varying vec3 vColor;
	varying float vAlpha;
	varying float vKind;
	varying float vBlur;
	varying vec2 vAxis;
	varying float vWidth;

	void main() {
		float t = aProgress;
		vec4 viewPosition = modelViewMatrix * vec4(position, 1.);
		gl_Position = projectionMatrix * viewPosition;
		float depth = -viewPosition.z;
		float size = aSize * uScale / depth;
		float alpha;
		vColor = aColor;
		vKind = aKind;
		vBlur = 0.;
		vAxis = vec2(1., 0.);
		vWidth = 1.;

		if (aKind < ${MOTE}.5) {
			vBlur = min(abs(depth - uFocus) * .25, 2.);
			size *= (1. + vBlur * 1.5) * (1. - .4 * t);
			float shimmer = .75 + .25 * sin(uTime * 3. + aSeed * 50.);
			alpha = smoothstep(0., .15, t) * (1. - smoothstep(.6, 1., t)) * shimmer / (1. + vBlur * 1.5);
		} else if (aKind < ${SPARK}.5) {
			vec4 ahead = projectionMatrix * (viewPosition + vec4(mat3(modelViewMatrix) * aVelocity * .05, 0.));
			vec2 streak = (ahead.xy / ahead.w - gl_Position.xy / gl_Position.w) * uResolution * .5;
			float trail = min(length(streak), 160.);
			size *= 1. - .6 * t;
			vAxis = trail > .01 ? normalize(streak) : vec2(1., 0.);
			vWidth = size / (size + trail);
			size += trail;
			alpha = 1. - smoothstep(.4, 1., t);
			vColor = mix(vec3(1., .75, .75), aColor, smoothstep(0., .5, t));
		} else if (aKind < ${GLINT}.5) {
			float pulse = sin(3.1416 * t);
			float angle = aSeed + t * .6;
			vAxis = vec2(cos(angle), sin(angle));
			size *= pulse;
			alpha = pulse * pulse;
		} else {
			float angle = (aSeed - .5) * .8 + t * (aSeed - .5) * 2.;
			vAxis = vec2(cos(angle), sin(angle));
			size *= 1. - .5 * t;
			alpha = .6 * smoothstep(0., .1, t) * (1. - smoothstep(.5, 1., t));
		}

		gl_PointSize = t < 1. ? size : 0.;
		vAlpha = alpha;
	}`

const fragmentShader = /* glsl */ `
	varying vec3 vColor;
	varying float vAlpha;
	varying float vKind;
	varying float vBlur;
	varying vec2 vAxis;
	varying float vWidth;

	float dot2(vec2 v) {
		return dot(v, v);
	}

	float heart(vec2 p) {
		p.x = abs(p.x);
		if (p.y + p.x > 1.) return sqrt(dot2(p - vec2(.25, .75))) - sqrt(2.) / 4.;
		return sqrt(min(dot2(p - vec2(0., 1.)), dot2(p - .5 * max(p.x + p.y, 0.)))) * sign(p.x - p.y);
	}

	void main() {
		vec2 p = gl_PointCoord * 2. - 1.;
		p.y = -p.y;
		vec2 q = vec2(dot(p, vAxis), dot(p, vec2(-vAxis.y, vAxis.x)));
		float d = length(p);
		vec3 color;
		float alpha;

		if (vKind < ${MOTE}.5) {
			float sharp = exp(-d * d * 6.);
			float bokeh = smoothstep(1., .88, d) * (.6 + .4 * smoothstep(.5, .9, d));
			float blur = clamp(vBlur, 0., 1.);
			alpha = mix(sharp, bokeh, blur);
			color = mix(vColor, vec3(1.), sharp * (1. - blur) * .5);
		} else if (vKind < ${SPARK}.5) {
			float s = length(vec2(max(abs(q.x) - (1. - vWidth), 0.), q.y)) / vWidth;
			float head = .3 + .7 * smoothstep(-1., 1., q.x);
			alpha = exp(-s * s * 3.) * head;
			color = mix(vColor, vec3(1.), exp(-s * s * 12.) * head * .5);
		} else if (vKind < ${GLINT}.5) {
			vec2 a = abs(q);
			vec2 r = vec2(a.x + a.y, abs(a.x - a.y)) * .7071;
			float rays = exp(-a.y * 30.) * max(0., 1. - a.x) + exp(-a.x * 30.) * max(0., 1. - a.y);
			float diagonal = exp(-r.y * 40.) * max(0., 1. - r.x) * .35;
			float glow = exp(-d * d * 18.);
			alpha = min(1., rays + diagonal + glow);
			color = mix(vColor, vec3(1.), min(1., glow * 1.5 + rays * .5));
		} else {
			vec2 h = q * .6 + vec2(0., .55);
			float sdf = heart(h);
			alpha = smoothstep(.03, -.01, sdf);
			color = mix(vColor, vec3(1.), exp(-dot2(h - vec2(-.2, .75)) * 40.) * .6);
		}

		alpha *= vAlpha;
		if (alpha < .005) discard;
		gl_FragColor = vec4(color, alpha);
		#include <colorspace_fragment>
	}`

class Debris {
	#items = []
	#next = 0
	#warm = true
	#upright
	#matrix = new Matrix4()
	#spin = new Quaternion()
	#scale = new Vector3()

	constructor(geometry, material, count, upright = false) {
		this.#upright = upright
		this.mesh = new InstancedMesh(geometry, material, count)
		this.mesh.frustumCulled = false
		const hidden = new Matrix4().makeScale(0, 0, 0)
		for (let i = 0; i < count; i++) {
			this.mesh.setMatrixAt(i, hidden)
			this.mesh.setColorAt(i, FOIL[0])
			this.#items.push({
				progress: 1,
				life: 1,
				position: new Vector3(),
				velocity: new Vector3(),
				quaternion: new Quaternion(),
				axis: new Vector3(),
				spin: 0,
				size: new Vector3(),
				gravity: 0,
				drag: 0,
			})
		}
	}

	spawn(position, velocity, { size, life, gravity, drag, spin }, color, scale) {
		const item = this.#items[this.#next]
		this.mesh.setColorAt(this.#next, color)
		this.mesh.instanceColor.needsUpdate = true
		this.#next = (this.#next + 1) % this.#items.length
		item.position.copy(position)
		item.velocity.copy(velocity)
		if (this.#upright) {
			item.quaternion.identity()
			item.axis.set(MathUtils.randFloatSpread(0.6), 1, MathUtils.randFloatSpread(0.6)).normalize()
			item.size.setScalar(MathUtils.randFloat(0.7, 1.3))
		} else {
			item.quaternion.random()
			item.axis.randomDirection()
			item.size.set(
				MathUtils.randFloat(0.6, 1.4),
				MathUtils.randFloat(0.4, 1),
				MathUtils.randFloat(0.6, 1.2),
			)
		}
		item.size.multiplyScalar(size * scale)
		item.spin = spin * MathUtils.randFloat(0.5, 1.5) * (Math.random() < 0.5 ? -1 : 1)
		item.life = life * MathUtils.randFloat(0.7, 1.2)
		item.progress = 0
		item.gravity = gravity * scale
		item.drag = drag
	}

	update(delta) {
		let alive = false
		this.#items.forEach((item, i) => {
			if (item.progress >= 1) return
			alive = true
			item.progress = Math.min(1, item.progress + delta / item.life)
			item.velocity.y += item.gravity * delta
			item.velocity.multiplyScalar(Math.exp(-item.drag * delta))
			item.position.addScaledVector(item.velocity, delta)
			item.quaternion.multiply(this.#spin.setFromAxisAngle(item.axis, item.spin * delta))
			const t = item.progress
			const grow = Math.min(t / 0.04, 1) * (1 - MathUtils.smoothstep(t, 0.75, 1))
			this.#scale.copy(item.size).multiplyScalar(grow)
			this.mesh.setMatrixAt(i, this.#matrix.compose(item.position, item.quaternion, this.#scale))
		})
		this.mesh.instanceMatrix.needsUpdate = alive
		this.mesh.visible = alive || this.#warm
		this.#warm = false
	}
}

export default class Particles {
	#next = 0
	#life = new Float32Array(COUNT)
	#gravity = new Float32Array(COUNT)
	#drag = new Float32Array(COUNT)
	#velocity = new Vector3()
	#offset = new Vector3()

	constructor() {
		this.experience = new Experience()
		const { scene, world } = this.experience
		const geometry = new BufferGeometry()
		const attribute = (name, size, fill = 0) => {
			const buffer = new BufferAttribute(new Float32Array(COUNT * size).fill(fill), size)
			geometry.setAttribute(name, buffer.setUsage(DynamicDrawUsage))
			return buffer
		}
		this.position = attribute('position', 3)
		this.velocity = attribute('aVelocity', 3)
		this.color = attribute('aColor', 3)
		this.size = attribute('aSize', 1)
		this.progress = attribute('aProgress', 1, 1)
		this.kind = attribute('aKind', 1)
		this.seed = attribute('aSeed', 1)

		this.material = new ShaderMaterial({
			uniforms: {
				uScale: { value: 1 },
				uResolution: { value: new Vector2() },
				uFocus: { value: 7 },
				uTime: { value: 0 },
			},
			vertexShader,
			fragmentShader,
			transparent: true,
			depthWrite: false,
		})
		this.points = new Points(geometry, this.material)
		this.points.frustumCulled = false
		scene.add(this.points)

		const crystal = new MeshStandardMaterial({
			metalness: 0.5,
			roughness: 0.08,
			emissive: 0x8a1c2a,
			emissiveIntensity: 0.6,
			envMapIntensity: 2.2,
		})
		const foil = new MeshStandardMaterial({
			metalness: 1,
			roughness: 0.35,
			emissive: 0x7a1020,
			emissiveIntensity: 0.5,
			envMap: world.environment.studio,
			side: DoubleSide,
		})
		const outline = new Shape()
			.moveTo(0, -1)
			.bezierCurveTo(-0.9, -0.35, -1.1, 0.15, -0.95, 0.45)
			.bezierCurveTo(-0.75, 0.95, -0.15, 0.95, 0, 0.55)
			.bezierCurveTo(0.15, 0.95, 0.75, 0.95, 0.95, 0.45)
			.bezierCurveTo(1.1, 0.15, 0.9, -0.35, 0, -1)
		const extruded = new ExtrudeGeometry(outline, {
			depth: 0.1,
			bevelThickness: 0.3,
			bevelSize: 0.22,
			bevelSegments: 6,
			curveSegments: 16,
		})
			.deleteAttribute('normal')
			.deleteAttribute('uv')
			.center()
		const heart = mergeVertices(extruded)
		heart.computeVertexNormals()
		this.debris = {
			shards: new Debris(new OctahedronGeometry(1), crystal, 100),
			gems: new Debris(heart, crystal, 40, true),
			flakes: new Debris(new CircleGeometry(1, 3), foil, 100),
		}
		for (const { mesh } of Object.values(this.debris)) scene.add(mesh)
	}

	burst(origin, emitters, scale = 1) {
		for (const [count, options] of emitters) this.emit(origin, count, options, scale)
	}

	emit(origin, count, options, scale = 1) {
		const { kind, mesh, palette, speed, size, life, gravity, drag, spread = 0, up = 0 } = options
		for (let n = Math.floor(count + Math.random()); n > 0; n--) {
			const color = palette[Math.floor(Math.random() * palette.length)]
			const position = this.#offset
				.randomDirection()
				.multiplyScalar(spread * scale * Math.cbrt(Math.random()))
				.add(origin)
			const velocity = this.#velocity
				.randomDirection()
				.multiplyScalar(speed * scale * MathUtils.randFloat(0.3, 1))
			velocity.y += up * scale
			velocity.z = Math.abs(velocity.z)
			if (mesh) {
				this.debris[mesh].spawn(position, velocity, options, color, scale)
				continue
			}
			const i = this.#next
			this.#next = (i + 1) % COUNT
			this.position.setXYZ(i, position.x, position.y, position.z)
			this.velocity.setXYZ(i, velocity.x, velocity.y, velocity.z)
			this.color.setXYZ(i, color.r, color.g, color.b)
			this.size.setX(i, size * scale * MathUtils.randFloat(0.5, 1.5))
			this.progress.setX(i, 0)
			this.kind.setX(i, kind)
			this.seed.setX(i, Math.random())
			this.#life[i] = life * MathUtils.randFloat(0.6, 1.2)
			this.#gravity[i] = gravity * scale
			this.#drag[i] = drag
		}
		this.color.needsUpdate =
			this.size.needsUpdate =
			this.kind.needsUpdate =
			this.seed.needsUpdate =
				true
	}

	update(delta) {
		const position = this.position.array
		const velocity = this.velocity.array
		const progress = this.progress.array
		for (let i = 0; i < COUNT; i++) {
			if (progress[i] >= 1) continue
			velocity[i * 3 + 1] += this.#gravity[i] * delta
			const damping = Math.exp(-this.#drag[i] * delta)
			for (let k = i * 3; k < i * 3 + 3; k++) {
				velocity[k] *= damping
				position[k] += velocity[k] * delta
			}
			progress[i] = Math.min(1, progress[i] + delta / this.#life[i])
		}
		this.position.needsUpdate = this.velocity.needsUpdate = this.progress.needsUpdate = true
		for (const debris of Object.values(this.debris)) debris.update(delta)

		const { sizes, camera, timer } = this.experience
		const { uScale, uResolution, uFocus, uTime } = this.material.uniforms
		const height = sizes.height * sizes.pixelRatio
		uScale.value = height / (2 * Math.tan(MathUtils.degToRad(camera.instance.fov / 2)))
		uResolution.value.set(sizes.width * sizes.pixelRatio, height)
		uFocus.value = camera.instance.position.z
		uTime.value = timer.getElapsed()
	}
}

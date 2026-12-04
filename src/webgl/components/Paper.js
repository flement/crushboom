import addObjectDebug from '@/webgl/utils/addObjectDebug'
import { extendMaterial, getUniform, setUniform } from '@/webgl/utils/extendMaterial'
import Experience from 'core/Experience.js'
import {
	BackSide,
	Box3,
	CanvasTexture,
	Color,
	Euler,
	Mesh,
	MeshBasicMaterial,
	MeshStandardMaterial,
	PlaneGeometry,
	Quaternion,
	Shape,
	ShapeGeometry,
	SRGBColorSpace,
	Vector3,
} from 'three'
import gsap from 'gsap'
import { RepeatWrapping } from 'three'
import { displayPaperText, paperBackgrounds, paperStyle } from '@/script.js'
import { play } from '@/scripts/sound.js'
import wordWrapper from 'word-wrapper'
import createOrigami, { paperPlane } from '@/webgl/utils/origami.js'

export default class Paper {
	constructor(parent) {
		this.experience = new Experience()
		this.scene = this.experience.scene
		this.resources = this.scene.resources
		this.parent = parent

		this.#createModel()
		// The recipient sees the envelope in the sender's colour from the start.
		this.tintEnvelope(0)
		window.tintEnvelope = this.tintEnvelope
		// this.#createMaterial()
		if (this.experience.debug.active) this.#createDebug()
	}

	#createModel() {
		this.model = this.resources.items.paperModel.scene.children[0].clone()
		this.model.name = 'paper'
		this.model.class = this
		// Pocket side out (hidden in the heart anyway), so play() lands it pocket side
		// after exactly one turn.
		this.model.rotation.y = -Math.PI / 2
		this.model.position.set(0, 2.1, 0)

		this.#createFlap()
		this.parent.model.add(this.model)
	}

	#createFlap() {
		// letter.glb bakes the sealing flap into the envelope mesh. Split its
		// triangles (their UV island, top right of the texture) into their own mesh.
		const geometry = this.model.geometry.clone()
		geometry.computeBoundingBox()
		const index = geometry.index.array
		const uv = geometry.attributes.uv
		const position = geometry.attributes.position
		const body = []
		const flap = []
		let pivotY = Infinity
		for (let i = 0; i < index.length; i += 3) {
			const tri = [index[i], index[i + 1], index[i + 2]]
			const u = (uv.getX(tri[0]) + uv.getX(tri[1]) + uv.getX(tri[2])) / 3
			const v = (uv.getY(tri[0]) + uv.getY(tri[1]) + uv.getY(tri[2])) / 3
			const minY = Math.min(...tri.map((j) => position.getY(j)))
			if (u > 0.69 && u < 0.84 && v < 0.5) flap.push(...tri)
			// The thin strip closing the top edge is the fold between back panel and
			// flap: it opens with the flap, and its back edge is the real hinge.
			else if (minY > geometry.boundingBox.max.y - 0.005) {
				flap.push(...tri)
				pivotY = Math.min(pivotY, minY)
			} else body.push(...tri)
		}
		geometry.setIndex(body)
		this.model.geometry = geometry

		let top = -Infinity
		let bottom = Infinity
		for (const i of flap) {
			top = Math.max(top, position.getY(i))
			bottom = Math.min(bottom, position.getY(i))
		}
		this.flapHeight = top - bottom

		// Hinge on the back panel's top edge, like a real envelope: the strip + flap
		// stay attached to the back panel while opening (no see-through slit), and
		// once open they sit behind it, so the card passes in front.
		const pivotX = geometry.boundingBox.min.x

		const flapGeometry = geometry.clone()
		flapGeometry.setIndex(flap)
		flapGeometry.translate(-pivotX, -pivotY, 0)

		this.flap = new Mesh(flapGeometry, this.model.material)
		// The flap is decorative; keep it out of the click raycast so it cannot
		// block the heart.
		this.flap.raycast = () => {}
		this.flap.position.set(pivotX, pivotY, 0)
		this.model.add(this.flap)
	}

	#createMaterial() {
		const vatTexture = this.resources.items.paperPositionTexture
		const normalsTexture = this.resources.items.paperNormalsTexture
		const colorTexture = this.resources.items.paperColorTexture
		const normalMapTexture = this.resources.items.paperNormalMapTexture
		normalMapTexture.repeat.set(2, 1)
		normalMapTexture.wrapS = normalMapTexture.wrapT = RepeatWrapping
		const roughnessTexture = this.resources.items.paperRoughnessTexture

		const canvasTexture = new CanvasTexture(document.getElementById('paper'))
		canvasTexture.flipY = false
		window.canvasTexture = canvasTexture
		this.material = extendMaterial(
			new MeshStandardMaterial({
				side: 2,
				map: colorTexture,
				color: 0xffffff,
				normalMap: normalMapTexture,
				roughnessMap: roughnessTexture,
			}),
			{
				defines: { USE_UV: '' },
				uniforms: {
					uTime: { value: 0.3 },
					posTexture: { value: vatTexture },
					normalsTexture: { value: normalsTexture },
					totalFrames: { value: 130 },
					fps: { value: 60 },
					textTexture: { value: canvasTexture },
				},
				vertexShader: {
					common: `
                    #include <common>
                    attribute vec2 uv1;
                    uniform float uTime;
                    uniform float totalFrames;
                    uniform float fps;
                    uniform sampler2D posTexture;
                    uniform sampler2D normalsTexture;
                `,
					project_vertex: `
                    float frame = mod(uTime * fps, totalFrames) / totalFrames ;

                    // get the position from the texture
                    float numWraps = 2.;
                    vec4 texturePos = texture(posTexture, vec2(uv1.x, 1. - uv1.y + (1. - frame) / numWraps));
                    vec4 textureNormal = texture(normalsTexture, vec2(uv1.x, 1. - uv1.y + (1. - frame) / numWraps)) * 2.0 - 1.0;
					vNormal = textureNormal.xzy;
                    // translate the position
                    vec4 translated = vec4(position + texturePos.xzy, 1.0);
                    vec4 mvPosition = modelViewMatrix * translated;
                    gl_Position = projectionMatrix * mvPosition;
                `,
				},
				fragmentShader: {
					common: `
					#include <common>
					uniform sampler2D textTexture;
				`,
					dithering_fragment: `
					#include <dithering_fragment>
					vec4 textColor = texture(textTexture, vUv);
					gl_FragColor.rgb *= (1. - textColor.rgb *0.9);
				`,
				},
			},
		)

		this.model.traverseVisible((child) => {
			if (child.isMesh) {
				child.material = this.material
			}
		})
	}

	#createDebug() {
		const debugFolder = addObjectDebug(this.experience.debug.ui, this.model)
	}

	play() {
		play('paper', { rate: 0.95 })
		let z = 0
		if (this.experience.sizes.width < 768) {
			z = this.experience.camera.instance.position.z - 6
		} else {
			z = this.experience.camera.instance.position.z - 2
		}
		this.scene.attach(this.model)
		gsap.to(this.model.position, {
			duration: 2,
			ease: 'power2.inOut',
			z,
			x: 0,
			y: -0.25,
			onComplete: () => {
				this.letter()
			},
		})

		// Split the start orientation into a yaw (twist around the vertical) and the
		// heart's tilt (swing). Ease the tilt out while the yaw makes one full turn
		// to pocket side toward the camera. Tweening Euler angles tumbled (gimbal
		// lock at y = ±π/2 after attach()), and a single slerp flips the envelope
		// around a diagonal axis.
		const up = new Vector3(0, 1, 0)
		const start = this.model.quaternion.clone()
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
				this.model.quaternion
					.slerpQuaternions(tilt, upright, turn.t)
					.multiply(yawStep.setFromAxisAngle(up, yaw + spin * turn.t)),
		})
	}

	letter() {
		play('page')
		const letterBbox = new Box3().setFromObject(this.model)
		// const letterShape = new Shape()
		const size = letterBbox.getSize(new Vector3()).addScalar(-0.1)
		// const radius = 0.02
		//
		// letterShape.moveTo(-size.x / 2 + radius, -size.y / 2)
		// letterShape.lineTo(size.x / 2 - radius, -size.y / 2)
		// letterShape.quadraticCurveTo(size.x / 2, -size.y / 2, size.x / 2, -size.y / 2 + radius)
		// letterShape.lineTo(size.x / 2, size.y / 2 - radius)
		// letterShape.quadraticCurveTo(size.x / 2, size.y / 2, size.x / 2 - radius, size.y / 2)
		// letterShape.lineTo(-size.x / 2 + radius, size.y / 2)
		// letterShape.quadraticCurveTo(-size.x / 2, size.y / 2, -size.x / 2, size.y / 2 - radius)
		// letterShape.lineTo(-size.x / 2, -size.y / 2 + radius)
		// letterShape.quadraticCurveTo(-size.x / 2, -size.y / 2, -size.x / 2 + radius, -size.y / 2)

		// const letterGeometry = new ShapeGeometry(letterShape)
		const letterGeometry = new PlaneGeometry(size.x, size.y)
		// const canvas = document.createElement('canvas')
		// const context = canvas.getContext('2d')
		// canvas.width = size.x * 1024
		// canvas.height = size.y * 1024
		// context.fillStyle = 'white'
		// context.fillRect(0, 0, canvas.width, canvas.height)
		// context.fillStyle = 'black'
		// context.font = 'italic 48px Pangaia'
		// context.textAlign = 'center'
		// context.textBaseline = 'middle'
		//
		// const text = wordWrapper("Love isn't something you find, it's something that finds you.", {
		// 	width: 32,
		// })
		//
		// const lines = text.split('\n')
		// const lineHeight = 48
		// const totalTextHeight = lines.length * lineHeight
		// const startY = (canvas.height - totalTextHeight) / 2 + lineHeight / 2
		// lines.forEach((line, index) => {
		// 	context.fillText(line, canvas.width / 2, startY + index * lineHeight)
		// })
		const canvasTexture = new CanvasTexture(document.getElementById('paper'))
		// canvasTexture.flipY = false
		// The canvas holds sRGB colours; without this the paper colours render washed out.
		canvasTexture.colorSpace = SRGBColorSpace
		window.canvasTexture = canvasTexture

		// document.body.appendChild(canvas)
		// canvas.style.position = 'absolute'
		// canvas.style.zIndex = 1000

		const letterMaterial = new MeshBasicMaterial({
			map: canvasTexture,
			// Show the paper colours exactly as in the picker, not dimmed by the scene's tone mapping.
			toneMapped: false,
		})
		const centerY = this.model.position.y
		// Lower the envelope while the flap opens so the open flap stays in frame.
		const drop = this.flapHeight / 2
		this.letterMesh = new Mesh(letterGeometry, letterMaterial)
		this.letterMesh.position.copy(this.model.position)
		// Inside the envelope: midway between the back panel (x ≈ -0.027) and the
		// pocket (x ≈ -0.020), in front of the open flap.
		this.letterMesh.position.z -= 0.0235
		this.scene.add(this.letterMesh)

		gsap.to([this.model.position, this.letterMesh.position], {
			y: `-=${drop}`,
			duration: 1.1,
			delay: 0.2,
			ease: 'power2.inOut',
		})
		// Positive angle swings the flap toward the camera, then up behind the card.
		gsap.to(this.flap.rotation, {
			z: Math.PI,
			duration: 1.1,
			delay: 0.2,
			ease: 'power2.inOut',
			onComplete: () => {
				displayPaperText()

				// Pull the card halfway out, hold, then drop the envelope away so the
				// whole card is readable for writing and signing.
				gsap.timeline()
					.to(this.letterMesh.position, { y: '+=0.3', duration: 0.9, ease: 'power2.out' })
					.to(this.model.position, { y: -4, duration: 2, ease: 'power2.in' }, '+=0.8')
					.to(this.letterMesh.position, { y: centerY, duration: 1.2, ease: 'power2.inOut' }, '<')
				window.foldLetter = this.fold
				window.flyLetter = this.fly
			},
		})
		// gsap.to(this.letterMesh.position, {
		// 	z: '+=1',
		// 	duration: 1,
		// 	delay: 1.5,
		// 	ease: 'power2.inOut',
		// })
	}

	tintEnvelope = (duration = 1) => {
		const color = new Color(paperBackgrounds[paperStyle.background].envelope)
		gsap.to(this.model.material.color, { r: color.r, g: color.g, b: color.b, duration, ease: 'power2.inOut' })
	}

	// Folds the signed card into a paper plane, then calls onReady.
	fold = (onReady) => {
		const update = this.#crease()
		const mesh = this.letterMesh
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
			onComplete: onReady,
		})
		const step = (name, duration, rate, position, ease = 'power2.inOut') => {
			state[name] = 0
			timeline
				.call(() => play('paper', { rate }), null, position)
				.to(state, { [name]: 1, duration, ease }, '<')
		}

		step('corners', 0.4, 1.2)
		step('edges', 0.4, 1.3)
		step('half', 0.45, 1)
		timeline
			.to(state, { pose: 1, duration: 0.8, ease: 'power2.inOut' }, '<')
			.to(mesh.position, { y: '-=0.1', z: '-=0.5', duration: 0.8, ease: 'power2.inOut' }, '<')
		step('wings', 0.35, 1.4, '-=0.35', 'back.out(1.6)')
	}

	fly = () => {
		const { position, quaternion, rotation } = this.letterMesh
		const nose = new Vector3(1, 0, 0).applyQuaternion(quaternion)
		const pull = position.clone().addScaledVector(nose, -0.15)
		const target = position.clone().addScaledVector(nose, 12).add(new Vector3(0, 1.5, 0))

		gsap.timeline()
			.to(position, { x: pull.x, y: pull.y, z: pull.z, duration: 0.35, ease: 'power2.out' })
			.call(() => play('whoosh'))
			.to(position, { x: target.x, y: target.y, z: target.z, duration: 1.8, ease: 'power2.in' })
			.to(rotation, { x: '-=0.3', duration: 1.8, ease: 'power1.in' }, '<')
			.call(() => window.air(), null, '-=0.9')
	}

	// Swaps the flat card for a pre-creased copy and returns its fold(state) updater.
	#crease() {
		const mesh = this.letterMesh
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
	const { bg, ink } = paperBackgrounds[paperStyle.background]
	context.fillStyle = bg
	context.fillRect(0, 0, canvas.width, canvas.height)
	context.strokeStyle = `rgba(${ink}, 0.35)`
	context.lineWidth = 6
	context.strokeRect(0, 0, canvas.width, canvas.height)
	const texture = new CanvasTexture(canvas)
	texture.colorSpace = SRGBColorSpace
	return texture
}

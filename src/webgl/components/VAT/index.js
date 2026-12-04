import addObjectDebug from '@/webgl/utils/addObjectDebug'
import { extendMaterial, getUniform } from '@/webgl/utils/extendMaterial'
import RAPIER from '@dimforge/rapier3d-compat'
import Experience from 'core/Experience.js'
import {
	Group,
	LinearFilter,
	Mesh,
	MeshPhysicalMaterial,
	MeshStandardMaterial,
	Quaternion,
	RepeatWrapping,
	Vector2,
	Vector3,
} from 'three'
import { breakMode, setShatterProgress } from '@/scripts/ui'
import { toggleHoverCursor } from '@/scripts/cursor'
import { play } from '@/scripts/sound.js'
import gsap from 'gsap'

// Gold shatter bake: one column per vertex, one row per frame, intact wreath first.
function createShatterMaterial(material, positionTexture) {
	positionTexture.minFilter = LinearFilter
	positionTexture.magFilter = LinearFilter
	positionTexture.generateMipmaps = false

	return extendMaterial(material, {
		uniforms: {
			uShatter: { value: 0 },
			posTexture: { value: positionTexture },
			totalFrames: { value: 30 },
			texHeight: { value: 30 },
			fps: { value: 30 },
		},
		vertexShader: {
			common: `
			#include <common>
			attribute vec2 uv1;
			uniform float uShatter;
			uniform float totalFrames;
			uniform float texHeight;
			uniform float fps;
			uniform sampler2D posTexture;
		`,
			begin_vertex: `
			#include <begin_vertex>
			float frame = mod(uShatter * fps, totalFrames);
			vec2 vatUv = vec2(uv1.x, (totalFrames - 0.5 - frame) / texHeight);
			vec4 vatOffset = texture2D(posTexture, vatUv);
			transformed = position + vatOffset.xzy;
		`,
		},
	})
}

// Track A export (wrap NONE, offsets, EXR positions + PNG normals): one column
// per baked vertex, one row per frame, last frame at row 0.
function createVatMaterial(material, positionTexture, normalTexture) {
	normalTexture.minFilter = LinearFilter
	normalTexture.magFilter = LinearFilter
	normalTexture.generateMipmaps = false

	return extendMaterial(material, {
		uniforms: {
			uTime: { value: 0 },
			posTexture: { value: positionTexture },
			normalTexture: { value: normalTexture },
			totalFrames: { value: 30 },
			texHeight: { value: 30 },
			// Baked at 60 fps, played at 30 fps to keep the 1s reveal timing.
			fps: { value: 30 },
		},
		vertexShader: {
			common: `
			#include <common>
			attribute vec2 uv1;
			uniform float uTime;
			uniform float totalFrames;
			uniform float texHeight;
			uniform float fps;
			uniform sampler2D posTexture;
			uniform sampler2D normalTexture;
		`,
			beginnormal_vertex: `
			#include <beginnormal_vertex>
			float frame = mod(uTime * fps, totalFrames);
			vec2 vatUv = vec2(uv1.x, (totalFrames - 0.5 - frame) / texHeight);
			vec4 vatOffset = texture2D(posTexture, vatUv);
			vec4 vatNormal = texture2D(normalTexture, vec2(vatUv.x, 1. - vatUv.y)) * 2. - 1.;
			objectNormal = normalize(vatNormal.xzy);
		`,
			begin_vertex: `
			#include <begin_vertex>
			transformed = position + vatOffset.xzy;
		`,
		},
	})
}

export default class VAT {
	constructor() {
		this.experience = new Experience()
		this.scene = this.experience.scene
		this.resources = this.scene.resources

		this.#createModel()
		this.#createMaterial()
		this.#createInteraction()
		this.#createPhysics()
		if (this.experience.debug.active) this.#createDebug()
	}

	#createModel() {
		this.model = new Group()
		this.heartModel = this.resources.items.heartModel.scene.children[0].clone()
		this.heartModel.name = 'heart'
		this.heartModel.rotation.y = Math.PI / 2
		this.heartModel.position.set(0, 0.2, 0)
		this.model.add(this.heartModel)

		this.armaModel = this.resources.items.armaModel.scene.clone()
		this.model.add(this.armaModel)
		this.armaModel.name = 'arma'
		this.armaModel.rotation.y = Math.PI / 2
		this.armaModel.position.set(0, 0.2, 0)
		this.armaModel.traverse((child) => {
			if (child.isMesh && child.geometry.index && !child.geometry.attributes.tangent) {
				child.geometry.computeTangents()
			}
		})

		// The baked shatter replaces the clean shards for the duration of the break.
		this.armaShatterModel = this.resources.items.armaVatModel.scene.clone()
		this.armaShatterModel.visible = false
		this.armaModel.add(this.armaShatterModel)

		// this.holder = this.resources.items.holderModel.scene.clone()
		// this.model.add(this.holder)

		/**
		 * @type {Mesh}
		 */
		this.wireModel = this.resources.items.wireModel.scene.children[0]
		this.wireModel.rotateZ(Math.PI)
		this.scene.add(this.model, this.wireModel)
	}

	#createMaterial() {
		this.material = createVatMaterial(
			new MeshPhysicalMaterial({
				side: 2,
				color: 0xff6e72,
				transmission: 1,
				opacity: 1,
				metalness: 0.4,
				roughness: 0.1,
				ior: 1.5,
				thickness: 0.4,
				dispersion: 0.5,
				clearcoat: 1,
				clearcoatRoughness: 0.08,
				envMapIntensity: 1.5,
				flatShading: true,
			}),
			this.resources.items.heartPositionTexture,
			this.resources.items.heartNormalsTexture,
		)
		const armaRoughnessTexture = this.resources.items.goldRoughnessTexture
		const armaBumpTexture = this.resources.items.goldBumpTexture
		const armaColorTexture = this.resources.items.goldColorTexture

		for (const texture of [armaColorTexture, armaBumpTexture, armaRoughnessTexture]) {
			texture.wrapS = texture.wrapT = RepeatWrapping
			texture.repeat.set(2, 2)
		}
		armaBumpTexture.center.set(0.5, 0.5)
		armaBumpTexture.rotation = Math.PI / 2

		this.armaMaterial = new MeshPhysicalMaterial({
			map: armaColorTexture,
			color: 0xffb84d,
			bumpMap: armaBumpTexture,
			bumpScale: 0.08,
			roughnessMap: armaRoughnessTexture,
			metalness: 1,
			side: 2,
			anisotropy: 0.6,
			envMapIntensity: 1.4,
		})

		const holderNormalTexture = this.resources.items.holderNormalTexture
		const holderRoughnessTexture = this.resources.items.holderRoughnessTexture

		const holderMaterial = new MeshStandardMaterial({
			color: 0xffd700,
			metalness: 1,
			normalMap: holderNormalTexture,
			side: 2,
			roughnessMap: holderRoughnessTexture,
		})

		this.model.traverse((child) => {
			if (child.isMesh) {
				if (child.name === 'heart') {
					child.material = this.material
				} else if (child.name === 'gold_mesh') {
					child.material = holderMaterial
				}
			}
		})

		this.armaModel.traverse((child) => {
			if (child.isMesh) child.material = this.armaMaterial
		})

		this.armaShatterMaterial = createShatterMaterial(
			this.armaMaterial.clone(),
			this.resources.items.armaPositionTexture,
		)
		this.armaShatterModel.traverse((child) => {
			if (child.isMesh) child.material = this.armaShatterMaterial
		})

		const wireColorTexture = this.resources.items.wireColorTexture
		const wireNormalTexture = this.resources.items.wireNormalTexture
		const wireRoughnessTexture = this.resources.items.wireRoughnessTexture
		const wireMetallicTexture = this.resources.items.wireMetallicTexture

		const wireMaterial = new MeshStandardMaterial({
			// map: wireColorTexture,
			color: 0xff0000,
			normalMap: wireNormalTexture,
			roughnessMap: wireRoughnessTexture,
			metalnessMap: wireMetallicTexture,
		})

		this.wireModel.traverseVisible((child) => {
			if (child.isMesh) {
				child.material = wireMaterial
			}
		})
	}

	#createInteraction() {
		let breakCount = 0
		this.experience.interactionManager.addInteractiveObject(this.model)
		this.model.addEventListener('click', () => {
			play('heartbeat', { volume: 0.3 + breakCount * 0.1, rate: 0.95 + breakCount * 0.04 })
			this.modelBody.applyImpulse(new RAPIER.Vector3(0, 0, -5), true)
			if (!breakMode) return
			breakCount++
			setShatterProgress(breakCount)
			//radial gradient in center increasing
			if (breakCount === 1) {
				gsap.to(document.body, {
					duration: 1,
					background: 'radial-gradient(circle, rgb(255, 50, 50) -100%, rgb(255, 255, 255) 80%)',
				})
			}
			if (breakCount === 2) {
				gsap.to(document.body, {
					duration: 1,
					background: 'radial-gradient(circle,rgb(255, 50, 50) 0%, rgb(255, 255, 255) 80%)',
				})
			}
			if (breakCount === 3) {
				gsap.to(document.body, {
					duration: 1,
					background: 'radial-gradient(circle, rgb(255, 50, 50) 5%, rgb(255, 255, 255) 80%)',
				})
				this.#playAnim()
				play('shatter')
				gsap.to(document.body, {
					delay: 2,
					duration: 4,
					background: 'radial-gradient(circle,rgb(255, 50, 50) -100%, rgb(255, 255, 255) 80%)',
				})
			}
		})
		this.model.addEventListener('mouseenter', () => {
			if (!breakMode) return
			toggleHoverCursor(true)
		})
		this.model.addEventListener('mouseleave', () => {
			toggleHoverCursor(false)
		})
	}

	#playAnim = () => {
		this.model.removeEventListener('click', this.#playAnim)

		const paper = this.scene.getObjectByName('paper')
		// paper.position.copy(this.model.position)
		// paper.quaternion.copy(this.model.quaternion)
		paper.class.play()

		this.scene.attach(this.heartModel)
		this.scene.attach(this.armaModel)
		// this.heartModel.rotation.set(0, 0, 0)
		// this.armaModel.rotation.set(0, 0, 0)

		gsap.to([this.heartModel.rotation, this.armaModel.rotation], {
			x: 0,
			z: 0,
			duration: 0.75,
		})
		gsap.to([this.heartModel.position, this.armaModel.position], {
			y: '-=1',
			duration: 1,
		})

		this.modelBody.setEnabledRotations(false, true, true)

		const totalFrames = getUniform(this.material, 'totalFrames').value - 1
		const fps = getUniform(this.material, 'fps').value

		const duration = totalFrames / fps

		gsap.to(getUniform(this.material, 'uTime'), {
			value: duration,
			ease: 'none',
			duration: 1,
			onComplete: () => {
				//delete arma model and heart model
				this.scene.remove(this.heartModel)
				this.scene.remove(this.armaModel)
			},
		})

		this.armaShatterModel.visible = true
		this.armaModel.children.forEach((child) => {
			if (child !== this.armaShatterModel) child.visible = false
		})
		// Frame 0 is the intact wreath; the baked explosion ends on frame 29.
		const shatter = { value: 0 }
		gsap.to(shatter, {
			value: 29 / 30,
			duration: 1,
			ease: 'none',
			onUpdate: () => {
				const shader = this.armaShatterMaterial.userData.shader
				if (shader) shader.uniforms.uShatter.value = shatter.value
			},
		})

		const value = this.baseBody.translation()
		gsap.to(value, {
			y: '+=2',
			duration: 5,
			delay: 2,
			ease: 'power2.inOut',
			onUpdate: () => {
				this.baseBody.setTranslation(value)
			},
			onComplete: () => {
				this.scene.enablePhysics = false
			},
		})
	}

	#createPhysics() {
		this.baseBody = this.scene.physicsWorld.createRigidBody(
			RAPIER.RigidBodyDesc.fixed().setTranslation(0, 3, 0),
		)

		this.wireBody = this.scene.physicsWorld.createRigidBody(
			RAPIER.RigidBodyDesc.dynamic()
				.setRotation({
					x: this.wireModel.quaternion.x,
					y: this.wireModel.quaternion.y,
					z: this.wireModel.quaternion.z,
					w: this.wireModel.quaternion.w,
				})
				.setTranslation(0, 3, 0)
				.setCanSleep(false),
		)
		const wireShape = RAPIER.ColliderDesc.cuboid(0.3, 0.5, 0.1)
			.setRotation({
				x: this.wireModel.quaternion.x,
				y: this.wireModel.quaternion.y,
				z: this.wireModel.quaternion.z,
				w: this.wireModel.quaternion.w,
			})
			.setTranslation(0, 1, 0)
			.setMass(1)

		this.scene.physicsWorld.createCollider(wireShape, this.wireBody)
		this.scene.dynamicBodies.set(this.wireModel, this.wireBody)

		const lastBone = this.wireModel.getObjectByName('Bone005')
		const lastBoneQuat = new Quaternion()
		lastBone.getWorldQuaternion(lastBoneQuat)

		const lastBoneBody = this.scene.physicsWorld.createRigidBody(
			RAPIER.RigidBodyDesc.dynamic()
				.setRotation({
					x: lastBoneQuat.x,
					y: lastBoneQuat.y,
					z: lastBoneQuat.z,
					w: lastBoneQuat.w,
				})
				.setTranslation(2, 2, 0)
				.setCanSleep(false),
		)

		const lastBoneShape = RAPIER.ColliderDesc.cuboid(0.3, 0.2, 0.1)
			.setRotation({
				x: lastBoneQuat.x,
				y: lastBoneQuat.y,
				z: lastBoneQuat.z,
				w: lastBoneQuat.w,
			})
			.setMass(1)

		this.scene.physicsWorld.createCollider(lastBoneShape, lastBoneBody)
		this.scene.dynamicBodies.set(lastBone, lastBoneBody)
		// Capabilities, not the UA: a desktop browser can spoof a mobile UA.
		const isMobile =
			navigator.maxTouchPoints > 0 && matchMedia('(pointer: coarse)').matches

		/**
		 * @type {RAPIER.RigidBody} modelBody - The created dynamic rigid body.
		 */
		this.modelBody = this.scene.physicsWorld.createRigidBody(
			isMobile
				? RAPIER.RigidBodyDesc.dynamic().setCanSleep(false)
				: RAPIER.RigidBodyDesc.dynamic()
						.setTranslation(2, 2, 0)
						.setRotation({ x: 0, y: 0, z: 0.8, w: 0.6 })
						.setCanSleep(false),
		)
		const geometry = this.heartModel.geometry.clone()
		geometry.rotateY(Math.PI / 2)

		const modelShape = RAPIER.ColliderDesc.convexHull(geometry.attributes.position.array)
			.setTranslation(0, 0.2, 0)
			.setMass(1)
		// .setRotation(new Quaternion().setFromEuler(new Euler(0, Math.PI / 2, 0)))
		/**
		 * @type {RAPIER.Collider}
		 */
		this.modelCollider = this.scene.physicsWorld.createCollider(modelShape, this.modelBody)
		this.scene.dynamicBodies.set(this.model, this.modelBody)

		//joints
		this.baseJoint = RAPIER.JointData.revolute(
			{ x: 0, y: 0.5, z: 0 },
			{ x: 0, y: 0, z: 0 },
			{ x: 0, y: 0, z: 1 },
		)

		this.baseImp = this.scene.physicsWorld.createImpulseJoint(
			this.baseJoint,
			this.baseBody,
			this.wireBody,
		)

		const boneJoint = RAPIER.JointData.revolute(
			{ x: 0, y: 1.4, z: 0 },
			{ x: 0, y: -0.6, z: 0 },
			{ x: 0, y: 0, z: 1 },
		)
		const wireImp = this.scene.physicsWorld.createImpulseJoint(
			boneJoint,
			this.wireBody,
			lastBoneBody,
		)

		const ballJoint = RAPIER.JointData.revolute(
			{ x: 0, y: 0.6, z: 0 },
			{ x: 0, y: 3.14, z: 0 },
			{ x: 0, y: 0, z: 1 },
		)
		const ballImp = this.scene.physicsWorld.createImpulseJoint(
			ballJoint,
			lastBoneBody,
			this.modelBody,
		)

		this.baseImp.configureMotorVelocity(0, 1e2)
		// wireImp.configureMotorVelocity(0, 1e2)
		wireImp.setLimits(-1, 1)
		ballImp.configureMotorVelocity(0, 1e1)

		const bounds = new Vector2()
		this.experience.camera.instance.getViewSize(8, bounds)

		if (isMobile) {
			// create wall collider
			const wallBody = this.scene.physicsWorld.createRigidBody(
				RAPIER.RigidBodyDesc.fixed().setTranslation(-bounds.x / 2 - 3, 0, 0),
			)
			const wallShape = RAPIER.ColliderDesc.cuboid(1, 10, 1).setTranslation(0, 0, 0)
			this.scene.physicsWorld.createCollider(wallShape, wallBody)
			const wallBody2 = this.scene.physicsWorld.createRigidBody(
				RAPIER.RigidBodyDesc.fixed().setTranslation(bounds.x / 2 + 3, 0, 0),
			)
			const wallShape2 = RAPIER.ColliderDesc.cuboid(1, 10, 1).setTranslation(0, 0, 0)
			this.scene.physicsWorld.createCollider(wallShape2, wallBody2)

			return
		}

		const mouseBody = this.scene.physicsWorld.createRigidBody(RAPIER.RigidBodyDesc.fixed())
		const mouseShape = RAPIER.ColliderDesc.ball(0.1).setTranslation(0, 0.2, 0)
		this.mouseCollider = this.scene.physicsWorld.createCollider(mouseShape, mouseBody)
		this.mouseCollider.setEnabled(false)

		// addEventListener('mousedown', (event) => {
		// 	//enable mouse physics
		// 	mouseCollider.setEnabled(true)
		// })

		// addEventListener('mouseup', (event) => {
		// 	mouseCollider.setEnabled(false)
		// })
		addEventListener('mousemove', (event) => {
			if (breakMode) {
				this.mouseCollider.setEnabled(false)
				return
			}

			// this.mouseCollider.setEnabled(true)
			const x = (event.clientX / window.innerWidth) * 2 - 1
			const y = -(event.clientY / window.innerHeight) * 2 + 1

			const distance = this.experience.camera.instance.position.z - this.model.position.z
			this.experience.camera.instance.getViewSize(distance, bounds)
			const vector = new Vector3(
				x * (bounds.x / 2),
				this.experience.camera.options.target.y + y * (bounds.y / 2) - 0.2,
				this.model.position.z,
			)

			mouseBody.setTranslation(vector, true)
		})
	}

	#createDebug() {
		const debugFolder = addObjectDebug(this.experience.debug.ui, this.model)
	}

	update() {
		// if (!this.material.userData.shader) return
		// setUniform(this.material, 'uTime', this.experience.time.elapsed / 1000)
	}
}

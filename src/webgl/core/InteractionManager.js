import { Raycaster, Vector2 } from 'three'
import Experience from 'core/Experience.js'

// Capabilities, not the UA: a desktop browser can spoof a mobile UA.
export const isTouch = navigator.maxTouchPoints > 0 && matchMedia('(pointer: coarse)').matches

/** Dispatches click, mouseenter and mouseleave on registered objects hit under the pointer. */
export default class InteractionManager {
	raycaster = new Raycaster()
	pointer = new Vector2()
	objects = []
	hovered = []
	hits = []
	needsUpdate = false

	constructor(camera) {
		this.camera = camera
		const { sizes } = new Experience()

		const move = (event) => {
			const { clientX, clientY } = event.touches?.[0] ?? event
			this.pointer.set((clientX / sizes.width) * 2 - 1, -(clientY / sizes.height) * 2 + 1)
			this.needsUpdate = true
		}
		addEventListener(isTouch ? 'touchmove' : 'mousemove', move)
		addEventListener(isTouch ? 'touchstart' : 'click', (event) => {
			move(event)
			this.update()
			for (const object of this.hovered) {
				const hit = this.hits.find(({ object: hit }) => object.getObjectById(hit.id))
				object.dispatchEvent({ type: 'click', point: hit?.point })
			}
		})
	}

	add(object) {
		if (!this.objects.includes(object)) this.objects.push(object)
	}

	remove(object) {
		this.objects = this.objects.filter((other) => other !== object)
	}

	// Raycasts only after the pointer moved: the wreath alone is ~16k triangles.
	update() {
		if (!this.needsUpdate) return
		this.needsUpdate = false

		this.raycaster.setFromCamera(this.pointer, this.camera)
		const hits = (this.hits = this.raycaster.intersectObjects(this.objects))
		const hovered = this.objects.filter((object) =>
			hits.some(({ object: hit }) => object.getObjectById(hit.id)),
		)

		for (const object of hovered)
			if (!this.hovered.includes(object)) object.dispatchEvent({ type: 'mouseenter' })
		for (const object of this.hovered)
			if (!hovered.includes(object)) object.dispatchEvent({ type: 'mouseleave' })
		this.hovered = hovered
	}
}

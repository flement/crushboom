import gsap from 'gsap'
import { CanvasTexture, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, Vector2 } from 'three'
import wordWrapper from 'word-wrapper'
import Experience from 'core/Experience.js'

const HIGHLIGHT_COLOR = '#e23b3b'
const SIZE = 2048
const LINE_HEIGHT = 200

/** Big quote behind the heart; swaps its text by leaving through the top and coming back from the bottom. */
export default class Text {
	constructor() {
		this.experience = new Experience()

		this.canvas = document.createElement('canvas')
		this.canvas.width = this.canvas.height = SIZE
		this.context = this.canvas.getContext('2d')
		this.texture = new CanvasTexture(this.canvas)
		// Keep the highlight red identical to the start screen instead of mapping it to pink.
		this.texture.colorSpace = SRGBColorSpace
		this.#draw("Love isn't something you find, it's something that finds you.", ['love'])

		const min = new Vector2()
		const max = new Vector2()
		this.experience.camera.instance.getViewBounds(this.experience.camera.instance.position.z + 1, min, max)
		const width = max.x - min.x
		this.model = new Mesh(
			new PlaneGeometry(width, width),
			new MeshBasicMaterial({
				map: this.texture,
				toneMapped: false,
				// alphaTest keeps the plane in the opaque pass, which is what the
				// transmission pass samples. transparent: true would hide it behind the heart.
				alphaTest: 0.5,
				alphaToCoverage: true,
			}),
		)
		this.model.name = 'text'
		this.model.position.z = -1
		this.experience.scene.add(this.model)
		this.experience.debug?.addObject(this.model)
	}

	#draw(text, highlights) {
		const { context } = this
		context.clearRect(0, 0, SIZE, SIZE)
		context.font = 'italic 200px Pangaia'
		context.textBaseline = 'middle'
		context.textAlign = 'left'

		const lines = wordWrapper(text, { width: 24 }).split('\n')
		const startY = (SIZE - lines.length * LINE_HEIGHT) / 2 + LINE_HEIGHT / 2
		const spaceWidth = context.measureText(' ').width
		lines.forEach((line, index) => {
			const words = line.split(' ')
			const widths = words.map((word) => context.measureText(word).width)
			let x = SIZE / 2 - (widths.reduce((sum, width) => sum + width, 0) + spaceWidth * (words.length - 1)) / 2
			words.forEach((word, i) => {
				context.fillStyle = highlights.includes(word.replace(/[^a-z]/gi, '').toLowerCase()) ? HIGHLIGHT_COLOR : 'black'
				context.fillText(word, x, startY + index * LINE_HEIGHT)
				x += widths[i] + spaceWidth
			})
		})
		this.texture.needsUpdate = true
	}

	leave() {
		gsap.to(this.model.rotation, { z: Math.PI / 12, duration: 1, ease: 'power2.in' })
		return gsap.to(this.model.position, { y: 4, duration: 1, ease: 'power2.in' }).then()
	}

	/** @param {string[]} highlights Lowercase words drawn in red. */
	async swap(text, highlights, y = 0) {
		await this.leave()
		this.#draw(text, highlights)
		gsap.set(this.model.position, { y: -4 })
		gsap.set(this.model.rotation, { z: -Math.PI / 12 })
		gsap.to(this.model.position, { y, duration: 1, ease: 'power2.out' })
		gsap.to(this.model.rotation, { z: 0, duration: 1, ease: 'power2.out' })
	}
}

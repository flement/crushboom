import addObjectDebug from '@/webgl/utils/addObjectDebug'
import Experience from 'core/Experience.js'
import { CanvasTexture, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, Vector2 } from 'three'
import wordWrapper from 'word-wrapper'
import { play } from '@/scripts/sound.js'
import gsap from 'gsap'

const HIGHLIGHT_COLOR = '#e23b3b'

let canvas = null
let context = null
export default class Text {
	constructor() {
		this.experience = new Experience()
		this.scene = this.experience.scene
		this.resources = this.scene.resources

		this.#createMaterial()
		this.#createModel()
		if (this.experience.debug.active) this.#createDebug()
		window.shatter = this.shatter
		window.promptShare = this.promptShare
		window.air = this.air
	}

	#createModel() {
		const min = new Vector2()
		const max = new Vector2()
		const distance = this.experience.camera.instance.position.z + 1
		this.experience.camera.instance.getViewBounds(distance, min, max)
		const geometry = new PlaneGeometry(max.x - min.x, max.x - min.x)

		this.model = new Mesh(geometry, this.material)
		this.model.name = 'text'
		this.model.position.set(0, 0, -1)
		this.scene.add(this.model)
	}

	#generateTextTexture(prop, highlights = []) {
		if (!canvas) {
			canvas = document.createElement('canvas')
			context = canvas.getContext('2d')
			canvas.width = 2048
			canvas.height = 2048
		}
		context.clearRect(0, 0, canvas.width, canvas.height)
		context.font = 'italic 200px Pangaia'
		context.textBaseline = 'middle'
		// context.letterSpacing = '-2px'

		const text = wordWrapper(prop, {
			width: 24,
		})

		const lines = text.split('\n')
		const lineHeight = 200
		const totalTextHeight = lines.length * lineHeight
		const startY = (canvas.height - totalTextHeight) / 2 + lineHeight / 2
		lines.forEach((line, index) => {
			this.#drawLine(line, startY + index * lineHeight, highlights)
		})
		return canvas
	}

	#drawLine(line, y, highlights) {
		const words = line.split(' ')
		const spaceWidth = context.measureText(' ').width
		const lineWidth =
			words.reduce((width, word) => width + context.measureText(word).width, 0) +
			spaceWidth * (words.length - 1)
		let x = canvas.width / 2 - lineWidth / 2
		context.textAlign = 'left'

		words.forEach((word) => {
			const normalized = word.replace(/[^a-z]/gi, '').toLowerCase()
			context.fillStyle = highlights.includes(normalized) ? HIGHLIGHT_COLOR : 'black'
			context.fillText(word, x, y)
			x += context.measureText(word).width + spaceWidth
		})
	}

	#createTexture(text, highlights) {
		const texture = new CanvasTexture(this.#generateTextTexture(text, highlights))
		// Keep the highlight red identical to the start screen instead of mapping it to pink.
		texture.colorSpace = SRGBColorSpace
		return texture
	}

	#createMaterial() {
		// canvas 2d with a text

		const texture = this.#createTexture(
			"Love isn't something you find, it's something that finds you.",
			['love'],
		)

		this.material = new MeshBasicMaterial({
			map: texture,
			toneMapped: false,
			// alphaTest keeps the plane in the opaque pass, which is what the
			// transmission pass samples. transparent: true would hide it behind the heart.
			alphaTest: 0.5,
		})
	}

	shatter = () => this.#swap('Shatter the Heart to uncover a Mystery..', ['shatter'])

	// Raised so the folded plane in the middle of the screen does not hide it.
	promptShare = () => this.#swap('Now, send it to your... crush !', ['crush'], 0.8)

	// The text leaves through the top and comes back from the bottom with the new message.
	#swap(text, highlights, y = 0) {
		gsap.to(this.model.position, {
			y: 4,
			duration: 1,
			ease: 'power2.in',
			onComplete: () => {
				this.material.map = this.#createTexture(text, highlights)
				gsap.set(this.model.position, {
					y: -4,
				})
				gsap.set(this.model.rotation, {
					z: -Math.PI / 12,
				})
				gsap.to(this.model.position, {
					y,
					duration: 1,
					ease: 'power2.out',
				})
				gsap.to(this.model.rotation, {
					z: 0,
					duration: 1,
					ease: 'power2.out',
				})
			},
		})

		gsap.to(this.model.rotation, {
			z: Math.PI / 12,
			duration: 1,
			ease: 'power2.in',
		})
	}

	air = () => {
		gsap.to(this.model.position, {
			y: 4,
			duration: 1,
			ease: 'power2.in',
			onComplete: () => {
				play('success')
				gsap.to('.finish', {
					autoAlpha: 1,
					duration: 1,
				})
			},
		})

		gsap.to(this.model.rotation, {
			z: Math.PI / 12,
			duration: 1,
			ease: 'power2.in',
		})
	}

	#createDebug() {
		const debugFolder = addObjectDebug(this.experience.debug.ui, this.model)
	}
}

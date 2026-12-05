import { Scene, Timer } from 'three'
import Camera from 'core/Camera.js'
import InteractionManager from 'core/InteractionManager.js'
import Renderer from 'core/Renderer.js'
import Gimbal from 'utils/Gimbal.js'
import World from 'webgl/World.js'

let instance = null

export default class Experience {
	/**
	 * @param {HTMLCanvasElement} canvas
	 * @param {typeof import('core/Debug.js').default} [Debug] Loaded only with #debug, to keep Tweakpane out of the main bundle.
	 */
	constructor(canvas, Debug) {
		if (instance) return instance
		instance = this

		this.canvas = canvas
		this.sizes = {}
		this.#measure()
		this.timer = new Timer()
		this.timer.connect(document)
		this.scene = new Scene()
		this.debug = Debug ? new Debug() : null
		this.camera = new Camera()
		this.renderer = new Renderer()
		this.interactionManager = new InteractionManager(this.camera.instance)
		this.gimbal = new Gimbal()
		this.world = new World()

		addEventListener('resize', () => {
			this.#measure()
			this.camera.resize()
			this.renderer.resize()
			this.#fitKeyboard()
		})
		// Mobile keyboards shrink the visual viewport only, frame by frame as they slide in.
		// Resizing the canvas reallocates its GPU buffers each time, so only the buttons and the card move.
		visualViewport.addEventListener('resize', () => this.#fitKeyboard())
		this.#fitKeyboard()
		this.renderer.instance.setAnimationLoop((time) => this.update(time))
	}

	#measure() {
		this.sizes.width = innerWidth
		this.sizes.height = innerHeight
		// 3x drew 2.25 times the pixels of 2x, twice over with the crystal's transmission pass.
		// The text is MSDF now, so it stays smooth when a 3x screen upscales a 2x canvas.
		this.sizes.pixelRatio = Math.min(devicePixelRatio, 2)
	}

	#fitKeyboard() {
		// Height left above the keyboard; scale cancels pinch zoom.
		const visible = Math.min(innerHeight, Math.round(visualViewport.height * visualViewport.scale))
		document.documentElement.style.setProperty('--keyboard', `${innerHeight - visible}px`)
		document.documentElement.classList.toggle('short-screen', visible < 600)
		this.world.paper?.refit()
	}

	update(time) {
		this.timer.update(time)
		this.gimbal.update()
		this.world.update(this.timer.getDelta())
		this.interactionManager.update()
		this.renderer.update()
		this.debug?.update()
	}
}

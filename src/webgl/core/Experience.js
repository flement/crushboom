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
		})
		this.renderer.instance.setAnimationLoop((time) => this.update(time))
	}

	#measure() {
		this.sizes.width = innerWidth
		this.sizes.height = innerHeight
		this.sizes.pixelRatio = Math.min(devicePixelRatio, 2)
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

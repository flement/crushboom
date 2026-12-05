import { NeutralToneMapping, WebGLRenderer } from 'three'
import Experience from 'core/Experience.js'

export default class Renderer {
	constructor() {
		this.experience = new Experience()

		this.instance = new WebGLRenderer({
			canvas: this.experience.canvas,
			powerPreference: 'high-performance',
			alpha: true,
			// At 2x and up the edges are already fine; 4x MSAA there costs the most fill on phones.
			antialias: devicePixelRatio < 2,
		})
		// The crystal (roughness 0.1) already samples the transmission target around mip 1, so half
		// resolution barely shows and quarters the cost of re-rendering the scene behind it.
		this.instance.transmissionResolutionScale = 0.5
		// Neutral keeps the gold and paper hues true to their base colours, where Cineon shifted them.
		this.instance.toneMapping = NeutralToneMapping
		this.instance.setClearColor('#fff', 0)
		this.resize()
	}

	resize() {
		const { width, height, pixelRatio } = this.experience.sizes
		this.instance.setSize(width, height)
		this.instance.setPixelRatio(pixelRatio)
	}

	update() {
		this.instance.render(this.experience.scene, this.experience.camera.instance)
	}
}

import Environment from 'components/Environment.js'
import Heart from 'components/Heart.js'
import Paper from 'components/Paper.js'
import Particles from 'components/Particles.js'
import Sky from 'components/Sky.js'
import Text from 'components/Text.js'
import Experience from 'core/Experience.js'
import loadResources from 'core/loadResources.js'
import Physics from 'core/Physics.js'
import { setProgress } from '@/scripts/ui.js'
import sources from './sources.json'

export default class World {
	constructor() {
		this.experience = new Experience()
		this.ready = this.#init()
	}

	async #init() {
		const resources = await loadResources(sources, setProgress)
		this.physics = new Physics()
		this.environment = new Environment(resources)
		this.heart = new Heart(resources, this.physics)
		this.paper = new Paper(resources, this.heart)
		this.text = new Text(resources)
		this.sky = new Sky()
		this.particles = new Particles()
		await this.#compile()
	}

	// Compiles every shader up front, the hidden shatter included, so the break does not stutter.
	async #compile() {
		const { renderer, scene, camera } = this.experience
		this.heart.shatterModel.visible = true
		await renderer.instance.compileAsync(scene, camera.instance)
		this.heart.shatterModel.visible = false
	}

	update(delta) {
		if (!this.physics) return
		const { gimbal } = this.experience
		if (gimbal.isEnable) this.physics.gravity.x = -gimbal.yaw * 5
		this.physics.update(delta)
		this.heart.update(delta)
		this.sky.update(delta)
		this.particles.update(delta)
	}
}

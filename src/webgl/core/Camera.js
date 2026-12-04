import { PerspectiveCamera, Vector3 } from 'three'
import Experience from 'core/Experience.js'

export default class Camera {
	target = new Vector3(0, -0.25, 0)

	constructor() {
		this.experience = new Experience()
		const { width, height } = this.experience.sizes

		this.instance = new PerspectiveCamera(30, width / height, 1, 20)
		this.instance.position.set(0, -0.25, 7)
		this.instance.lookAt(this.target)
	}

	resize() {
		const { width, height } = this.experience.sizes
		this.instance.aspect = width / height
		this.instance.updateProjectionMatrix()
	}
}

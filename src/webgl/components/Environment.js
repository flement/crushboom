import Experience from 'core/Experience.js'
import { DirectionalLight, EquirectangularReflectionMapping, PMREMGenerator } from 'three'
import addObjectDebug from 'utils/addObjectDebug.js'

export default class Environment {
	constructor() {
		this.experience = new Experience()
		this.scene = this.experience.scene
		this.resources = this.scene.resources
		this.debug = this.experience.debug

		// Debug
		if (this.debug.active) {
			this.environmentDebugFolder = this.debug.ui.addFolder({
				title: 'environment',
				expanded: false,
			})
		}

		this.setKeyLights()
		this.setEnvironmentMap()
	}

	setKeyLights() {
		this.keyLight = new DirectionalLight(0xfff1e6, 1.8)
		this.keyLight.position.set(4, 6, 5)
		this.keyLight.name = 'keyLight'
		this.scene.add(this.keyLight)

		this.rimLight = new DirectionalLight(0xff5a7a, 0.8)
		this.rimLight.position.set(-4, 2, -5)
		this.rimLight.name = 'rimLight'
		this.scene.add(this.rimLight)

		if (this.debug.active) {
			addObjectDebug(this.environmentDebugFolder, this.keyLight)
			addObjectDebug(this.environmentDebugFolder, this.rimLight)
		}
	}

	setEnvironmentMap() {
		this.environmentMap = {}
		this.environmentMap.texture = this.resources.items.environmentMapTexture
		this.environmentMap.texture.mapping = EquirectangularReflectionMapping

		const pmremGenerator = new PMREMGenerator(this.experience.renderer.instance)
		const envMap = pmremGenerator.fromEquirectangular(this.environmentMap.texture).texture
		pmremGenerator.compileEquirectangularShader()

		this.scene.environment = envMap
		this.scene.environmentIntensity = 0.65
	}
}

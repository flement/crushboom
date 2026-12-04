import {
	Color,
	DirectionalLight,
	DoubleSide,
	EquirectangularReflectionMapping,
	Mesh,
	MeshBasicMaterial,
	PlaneGeometry,
	PMREMGenerator,
	Scene,
} from 'three'
import Experience from 'core/Experience.js'

export default class Environment {
	constructor(resources) {
		this.experience = new Experience()
		const { scene, renderer, debug } = this.experience

		this.keyLight = new DirectionalLight(0xfff1e6, 1.8)
		this.keyLight.name = 'keyLight'
		this.keyLight.position.set(4, 6, 5)
		this.rimLight = new DirectionalLight(0xff5a7a, 0.8)
		this.rimLight.name = 'rimLight'
		this.rimLight.position.set(-4, 2, -5)
		scene.add(this.keyLight, this.rimLight)

		const map = resources.environmentMap
		map.mapping = EquirectangularReflectionMapping
		const pmrem = new PMREMGenerator(renderer.instance)
		scene.environment = pmrem.fromEquirectangular(map).texture
		scene.environmentIntensity = 0.65
		/** Reflections for the gold. */
		this.studio = pmrem.fromScene(createStudio(), 0.03).texture
		pmrem.dispose()
		map.dispose()

		debug?.addObject(this.keyLight)
		debug?.addObject(this.rimLight)
	}
}

// Dim room with soft boxes. Polished metal only reads as metal with bright-edged, dark-gapped
// reflections; in the venue HDR the gold mirrored brown wood and looked olive.
function createStudio() {
	const studio = new Scene()
	studio.background = new Color(0.25, 0.23, 0.22)
	const panel = (color, intensity, width, height, position) => {
		const mesh = new Mesh(
			new PlaneGeometry(width, height),
			new MeshBasicMaterial({ color: new Color(color).multiplyScalar(intensity), side: DoubleSide }),
		)
		mesh.position.set(...position)
		mesh.lookAt(0, 0, 0)
		studio.add(mesh)
	}
	const warm = 0xfff0dd
	panel(warm, 14, 5, 2.5, [1.5, 4, 4])
	panel(warm, 7, 1.2, 7, [-5, 0.5, 2])
	panel(warm, 7, 1.2, 7, [5, 0.5, 2])
	panel(warm, 2, 14, 14, [0, 7, 0])
	panel(0x1a1410, 1, 14, 14, [0, -7, 0])
	// Pink bounce from behind, like the page glow.
	panel(0xff9aa8, 2, 7, 2, [0, -1, -6])
	return studio
}

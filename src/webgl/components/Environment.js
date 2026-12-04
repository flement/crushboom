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

// Bright cream room cut by black flags. Polished gold reads as metal through hard bright/dark edges;
// a dark room left most of the wreath mirroring black, and the venue HDR's brown wood made it olive.
function createStudio() {
	const studio = new Scene()
	studio.background = new Color(0xffeadb).multiplyScalar(0.5)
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
	const black = 0x000000
	panel(warm, 8, 5, 2.5, [1.5, 4, 4])
	panel(warm, 4, 1.5, 7, [-5, 0.5, 2])
	panel(warm, 4, 1.5, 7, [5, 0.5, 2])
	panel(black, 1, 1.6, 12, [-2.8, 0, 5])
	panel(black, 1, 1.6, 12, [2.8, 0, 5])
	panel(black, 1, 14, 2, [0, 0.5, -6])
	panel(black, 1, 14, 1, [0, 1.2, 5])
	panel(0x3a2418, 1, 14, 14, [0, -7, 0])
	// Pink bounce from behind, like the page glow.
	panel(0xff9aa8, 3, 7, 2, [0, -1.5, -5.5])
	return studio
}

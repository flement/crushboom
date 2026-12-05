import gsap from 'gsap'
import {
	BufferGeometry,
	Color,
	CustomBlending,
	Float32BufferAttribute,
	LinearFilter,
	Mesh,
	MeshBasicMaterial,
	OneFactor,
	Vector2,
} from 'three'
import wordWrapper from 'word-wrapper'
import Experience from 'core/Experience.js'

const INK = new Color('black')
const HIGHLIGHT = new Color('#e23b3b')
// Line height as a share of the view width.
const LINE_HEIGHT = 200 / 2048

/**
 * Big quote behind the heart; swaps its text by leaving through the top and coming back from the bottom.
 * Glyphs come from an MSDF atlas, so edges stay sharp at any screen size. Regenerate the atlas with:
 * msdf-bmfont PPPangaia-MediumItalic.otf -f json -s 128 -r 8 -m 1024,1024 --pot --smart-size -t msdf -i <charset>
 * Below 128 px the hairlines of r, n, a and c drop under one texel and render as dashes.
 */
export default class Text {
	constructor({ titleFont, titleAtlas }) {
		this.experience = new Experience()
		this.font = titleFont
		this.glyphs = new Map(titleFont.chars.map((glyph) => [glyph.char, glyph]))

		const { camera } = this.experience
		const min = new Vector2()
		const max = new Vector2()
		camera.instance.getViewBounds(camera.instance.position.z + 1, min, max)
		this.viewWidth = max.x - min.x

		titleAtlas.minFilter = LinearFilter
		titleAtlas.generateMipmaps = false
		const material = new MeshBasicMaterial({
			map: titleAtlas,
			vertexColors: true,
			toneMapped: false,
			// Not transparent, to stay in the opaque pass that the heart's transmission samples,
			// but blended so the edges are smooth. NormalBlending would be dropped in that pass.
			blending: CustomBlending,
			blendSrcAlpha: OneFactor,
			depthWrite: false,
		})
		material.onBeforeCompile = (shader) => {
			shader.uniforms.distanceRange = { value: titleFont.distanceField.distanceRange }
			shader.fragmentShader = shader.fragmentShader
				.replace('#include <map_pars_fragment>', '#include <map_pars_fragment>\nuniform float distanceRange;')
				.replace(
					'#include <map_fragment>',
					/* glsl */ `
					vec3 msdf = texture2D( map, vMapUv ).rgb;
					float signedDistance = max( min( msdf.r, msdf.g ), min( max( msdf.r, msdf.g ), msdf.b ) ) - 0.5;
					// The atlas distance range in screen pixels, for a one pixel soft edge at any size.
					float screenRange = max( 0.5 * dot( distanceRange / vec2( textureSize( map, 0 ) ), 1.0 / fwidth( vMapUv ) ), 1.0 );
					diffuseColor.a *= clamp( screenRange * signedDistance + 0.5, 0.0, 1.0 );`,
				)
		}

		this.model = new Mesh(new BufferGeometry(), material)
		// Drawn after the other opaque objects: without depth writes, it blends over what lies behind.
		this.model.renderOrder = 1
		this.model.name = 'text'
		this.model.position.z = -1
		this.#draw("Love isn't something you find, it's something that finds you.", ['love'])
		this.experience.scene.add(this.model)
		this.experience.debug?.addObject(this.model)
	}

	#draw(text, highlights) {
		const { info, common } = this.font
		const glyph = (char) => this.glyphs.get(char) ?? this.glyphs.get('?')
		const advance = (word) => Array.from(word).reduce((sum, char) => sum + glyph(char).xadvance, 0)
		const space = glyph(' ').xadvance
		const positions = []
		const uvs = []
		const colors = []
		const indices = []

		const lines = wordWrapper(text, { width: 24 })
			.split('\n')
			.map((line) => ({ words: line.split(' '), lineWidth: advance(line) }))
		// Shrinks the text when its widest line would run off the sides, as on portrait screens.
		const scale = Math.min(
			(this.viewWidth * LINE_HEIGHT) / info.size,
			(this.viewWidth * 0.9) / Math.max(...lines.map(({ lineWidth }) => lineWidth)),
		)
		const lineHeight = info.size * scale
		lines.forEach(({ words, lineWidth }, row) => {
			const top = ((lines.length - 1) / 2 - row) * lineHeight + (common.lineHeight / 2) * scale
			let x = (-lineWidth * scale) / 2
			for (const word of words) {
				const color = highlights.includes(word.replace(/[^a-z]/gi, '').toLowerCase()) ? HIGHLIGHT : INK
				for (const char of word) {
					const { x: atlasX, y: atlasY, width, height, xoffset, yoffset, xadvance } = glyph(char)
					const left = x + xoffset * scale
					const right = left + width * scale
					const glyphTop = top - yoffset * scale
					const bottom = glyphTop - height * scale
					const u0 = atlasX / common.scaleW
					const u1 = (atlasX + width) / common.scaleW
					const v0 = 1 - atlasY / common.scaleH
					const v1 = 1 - (atlasY + height) / common.scaleH
					const first = positions.length / 3
					positions.push(left, glyphTop, 0, right, glyphTop, 0, right, bottom, 0, left, bottom, 0)
					uvs.push(u0, v0, u1, v0, u1, v1, u0, v1)
					for (let corner = 0; corner < 4; corner++) colors.push(color.r, color.g, color.b)
					indices.push(first, first + 3, first + 1, first + 1, first + 3, first + 2)
					x += xadvance * scale
				}
				x += space * scale
			}
		})

		const geometry = new BufferGeometry()
		geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
		geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
		geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
		geometry.setIndex(indices)
		this.model.geometry.dispose()
		this.model.geometry = geometry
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

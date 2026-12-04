import { Vector2 } from 'three'

/** Uniforms for addHeartTail: progress 0..1 and the folded plane's back x and half span. */
export const createHeartTail = () => ({ uTail: { value: 0 }, uTailBounds: { value: new Vector2() } })

/**
 * Cuts the back of a folded paper plane into the two lobes of a heart, seen from above.
 * Works in the plane's local space (nose on +x, span along y), so it holds for instances too.
 */
export default function addHeartTail(material, uniforms) {
	material.onBeforeCompile = (shader) => {
		Object.assign(shader.uniforms, uniforms)
		shader.vertexShader = shader.vertexShader
			.replace('#include <common>', '#include <common>\nvarying vec2 vPlan;')
			.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlan = position.xy;')
		shader.fragmentShader = shader.fragmentShader
			.replace(
				'#include <common>',
				'#include <common>\nvarying vec2 vPlan;\nuniform float uTail;\nuniform vec2 uTailBounds;',
			)
			.replace(
				'void main() {',
				`void main() {
				float lobe = uTailBounds.y * .5;
				vec2 center = vec2(uTailBounds.x + lobe, lobe);
				vec2 plan = vec2(vPlan.x, abs(vPlan.y));
				// At uTail = 0 the radius covers the whole sheet, so the flat card is never cut.
				if (plan.x < center.x && distance(plan, center) > lobe + (1. - uTail) * uTailBounds.y * 2.) discard;`,
			)
	}
}

import { MathUtils } from 'three'

const cursor = document.querySelector('.cursor-container')
const SPEED = 0.1

/** Custom cursor that trails the mouse and shrinks while moving fast. */
export default function createCursor() {
	let mouseX = 0
	let mouseY = 0
	let x = 0
	let y = 0
	let last = performance.now()

	addEventListener('mousemove', (event) => {
		if (!cursor.classList.contains('is-visible')) {
			x = event.clientX
			y = event.clientY
			cursor.classList.add('is-visible')
		}
		mouseX = event.clientX
		mouseY = event.clientY
	})

	const animate = (now) => {
		requestAnimationFrame(animate)
		const delta = (now - last) / 10
		last = now
		if (Math.abs(mouseX - x) + Math.abs(mouseY - y) < 0.1) return
		x += (mouseX - x) * SPEED * delta
		y += (mouseY - y) * SPEED * delta
		const scale = MathUtils.clamp(1 - (Math.abs(x - mouseX) / 1000) * delta * 2, 0.75, 1)
		cursor.style.transform = `translate(${x}px, ${y}px)`
		for (const child of cursor.children) child.style.transform = `scale(${scale})`
	}
	requestAnimationFrame(animate)
}

export function toggleHoverCursor(hover = false) {
	cursor.classList.toggle('hover', hover)
}

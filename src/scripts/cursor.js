import { MathUtils } from 'three'

let cursor = document.querySelector('.cursor-container')
export default function createCursor() {
	cursorLerp(cursor)
}

function cursorLerp(cursor) {
	let mouseX = 0,
		mouseY = 0,
		cursorX = 0,
		cursorY = 0
	let hasMoved = false
	const speed = 0.1

	addEventListener('mousemove', (event) => {
		mouseX = event.clientX
		mouseY = event.clientY

		if (!hasMoved) {
			hasMoved = true
			cursorX = mouseX
			cursorY = mouseY
			cursor.classList.add('is-visible')
		}
	})

	let last = performance.now()

	function animate() {
		const now = performance.now()
		const delta = (now - last) / 10
		last = now
		cursorX += (mouseX - cursorX) * speed * delta
		cursorY += (mouseY - cursorY) * speed * delta
		const scale = MathUtils.clamp(1 - (Math.abs(cursorX - mouseX) / 1000) * delta * 2, 0.75, 1)
		cursor.style.transform = `translate(${cursorX}px, ${cursorY}px)`
		Array.from(cursor.children).forEach((child) => (child.style.transform = `scale(${scale})`))
		requestAnimationFrame(animate)
	}

	animate()
}

export function toggleHoverCursor(hoverCursor = false) {
	if (hoverCursor) {
		cursor.classList.add('hover')
	} else {
		cursor.classList.remove('hover')
	}
}

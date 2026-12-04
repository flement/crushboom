import gsap from 'gsap'
import { toggleHoverCursor } from '@/scripts/cursor.js'

const bigTitleElement = document.querySelector('.big-title')
const skipButton = document.querySelector('.title-skip')
const titlesContainer = document.querySelector('.big-title .titles')
const titles = Array.from(titlesContainer.children)
titles.forEach((title) => {
	const words = title.textContent.split(' ')
	title.innerHTML = ''
	words.forEach((word, index) => {
		const wordElement = document.createElement('span')
		wordElement.className = 'word'
		for (const letter of word) {
			const span = document.createElement('span')
			span.className = 'char'
			span.textContent = letter
			wordElement.appendChild(span)
		}
		title.appendChild(wordElement)
		if (index < words.length - 1) title.appendChild(document.createTextNode(' '))
	})
})

const statusElement = document.querySelector('.status')

function delay(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms))
}
let step = 0
let started = false
let skipped = false
let finished = false
export async function createTitle() {
	if (started) return
	started = true

	setupSkipButton()

	await delay(400)
	if (skipped) return
	const reverseAnim1 = animateTitle(step)
	animateStatus(step)
	step++
	await delay(1500)
	if (skipped) return
	await reverseAnim1.play()
	if (skipped) return
	const reverseAnim2 = animateTitle(step)
	animateStatus(step)
	step++
	await delay(1500)
	if (skipped) return
	await reverseAnim2.play()
	if (skipped) return
	const reverseAnim3 = animateTitle(step)
	animateStatus(step)
	await delay(1500)
	if (skipped) return
	reverseAnim3.play()
	await delay(1000)
	if (skipped) return

	await finishTitle()
}

function setupSkipButton() {
	if (!skipButton) return

	skipButton.hidden = false
	skipButton.addEventListener('mouseenter', () => toggleHoverCursor(true))
	skipButton.addEventListener('mouseleave', () => toggleHoverCursor(false))
	skipButton.addEventListener(
		'click',
		() => {
			if (skipped) return
			skipped = true
			toggleHoverCursor(false)
			skipButton.remove()
			finishTitle()
		},
		{ once: true },
	)
}

async function finishTitle() {
	if (finished) return
	finished = true

	animateClipPath()
	await delay(1000)
	window.experience.scene.enablePhysics = true
	await delay(2000)
	window.experience.scene.enableMouseCollider()
}

function animateClipPath() {
	gsap.set(bigTitleElement, {
		pointerEvents: 'none',
	})
	gsap.fromTo(
		bigTitleElement,
		{
			maskSize: '.1%',
		},
		{
			maskSize: '200%',
			duration: 2,
			ease: 'power2.in',
			onComplete: () => {
				gsap.set(bigTitleElement, {
					display: 'none',
				})
			},
		},
	)
}

function animateStatus(index) {
	const status = statusElement.children[index]
	gsap.to(statusElement.children, {
		width: 40,
		duration: 0.5,
	})
	gsap.to(status, {
		width: 60,
		duration: 0.5,
	})
}

function animateTitle(index) {
	const title = titles[index]
	const letters = title.querySelectorAll('.char')
	gsap.fromTo(
		letters,
		{
			y: 50,
			opacity: 0,
		},
		{
			opacity: 1,
			y: 0,
			stagger: 0.02,
		},
	)

	return gsap
		.to(letters, {
			opacity: 0,
			y: -50,
			stagger: 0.02,
			onComplete: () => {
				// gsap.set(title, {
				// 	visibility: 'hidden',
				// })
			},
		})
		.pause()
}

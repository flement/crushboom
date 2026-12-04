import gsap from 'gsap'
import { toggleHoverCursor } from './cursor.js'
import { chime, play } from './sound.js'
import { hoverCursorOn } from './ui.js'

const bigTitle = document.querySelector('.big-title')
const skipButton = document.querySelector('.title-skip')
const titles = Array.from(document.querySelectorAll('.big-title .title'))
// E5, A5, C6: climbing the music's A minor chord, one per title.
const TITLE_NOTES = [659.25, 880, 1046.5]
const statusMarks = document.querySelector('.big-title .status').children

// Split each title into word and letter spans so letters can stagger in.
for (const title of titles) {
	const words = title.textContent.split(' ')
	title.replaceChildren()
	words.forEach((word, index) => {
		const wordElement = document.createElement('span')
		wordElement.className = 'word'
		for (const letter of word) {
			const char = document.createElement('span')
			char.className = 'char'
			char.textContent = letter
			wordElement.append(char)
		}
		title.append(wordElement)
		if (index < words.length - 1) title.append(' ')
	})
}

const wait = (seconds) => new Promise((resolve) => setTimeout(resolve, seconds * 1000))

/** Plays the three intro titles (skippable) and resolves as the scene starts showing through. */
export function playIntro() {
	return new Promise((resolve) => {
		let done = false
		const reveal = () => {
			if (done) return
			done = true
			// Removing the hovered button never fires its mouseleave.
			toggleHoverCursor(false)
			skipButton.remove()
			gsap.set(bigTitle, { pointerEvents: 'none' })
			// The whoosh peaks about 1 s in; delay it onto the end of the 2 s mask opening.
			play('whoosh', { delay: 0.85, volume: 0.3 })
			gsap.fromTo(
				bigTitle,
				{ maskSize: '.1%' },
				{ maskSize: '200%', duration: 2, ease: 'power2.in', onComplete: () => gsap.set(bigTitle, { display: 'none' }) },
			)
			resolve()
		}

		skipButton.hidden = false
		hoverCursorOn(skipButton)
		skipButton.addEventListener('click', reveal, { once: true })

		const sequence = async () => {
			await wait(0.4)
			for (const [index, title] of titles.entries()) {
				if (done) return
				const exit = showTitle(title, index)
				await wait(1.5)
				if (done) return
				if (index < titles.length - 1) await exit.play()
				else {
					exit.play()
					await wait(1)
				}
			}
			reveal()
		}
		sequence()
	})
}

// Letters rise in; returns their paused exit.
function showTitle(title, index) {
	gsap.to(statusMarks, { width: 40, duration: 0.5 })
	gsap.to(statusMarks[index], { width: 60, duration: 0.5 })
	chime(TITLE_NOTES[index], { volume: 0.08, decay: 2.8 })
	const letters = title.querySelectorAll('.char')
	gsap.fromTo(letters, { y: 50, opacity: 0 }, { y: 0, opacity: 1, stagger: 0.02 })
	return gsap.to(letters, { y: -50, opacity: 0, stagger: 0.02 }).pause()
}

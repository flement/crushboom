import gsap from 'gsap'
import { lerp } from 'three/src/math/MathUtils.js'
import { toggleHoverCursor } from './cursor.js'
import { isSoundEnabled, play, setSoundEnabled } from './sound.js'

const primaryButton = document.querySelector('.primary-button')
const music = document.getElementById('music_audio')
const musicButton = document.getElementById('music_button')
const shatterHint = document.querySelector('.shatter-hint')
const startScreen = document.querySelector('.start-screen')
const wave = document.querySelector('.wave')

const MUSIC_VOLUME = 0.35
let loadProgress = 0
let musicStarted = false
let shatterStep = 0

export default function createUi() {
	document.addEventListener('click', (event) => event.target.closest('button') && play('click'), true)
	for (const button of document.querySelectorAll('.primary-button, .start-screen button')) hoverCursorOn(button)
	setupMusicButton()
	startLoaderWave()
}

export function hoverCursorOn(element) {
	element.addEventListener('mouseenter', () => toggleHoverCursor(true))
	element.addEventListener('mouseleave', () => toggleHoverCursor(false))
}

export function startMusic() {
	if (musicStarted || !isSoundEnabled()) return
	musicStarted = true
	music.volume = 0
	music
		.play()
		.then(() => gsap.to(music, { volume: MUSIC_VOLUME, duration: 2 }))
		.catch(() => (musicStarted = false))
}

function stopMusic(duration) {
	gsap.to(music, { volume: 0, duration, onComplete: () => music.pause() })
}

function setupMusicButton() {
	music.addEventListener('play', () => {
		musicButton.classList.add('is-playing')
		musicButton.setAttribute('aria-pressed', 'true')
	})
	music.addEventListener('pause', () => {
		musicButton.classList.remove('is-playing')
		musicButton.setAttribute('aria-pressed', 'false')
	})
	musicButton.addEventListener('click', () => {
		setSoundEnabled(music.paused)
		if (music.paused) {
			musicStarted = true
			music.volume = 0
			music
				.play()
				.then(() => gsap.to(music, { volume: MUSIC_VOLUME, duration: 1 }))
				.catch(() => {})
		} else stopMusic(0.5)
		gsap.fromTo(musicButton, { scale: 0.9 }, { scale: 1, duration: 0.4, ease: 'back.out(2)' })
	})
}

/** Resolves once the visitor picks "with sound" or "in silence" on the start screen. */
export function chooseSound() {
	return new Promise((resolve) => {
		startScreen.addEventListener('click', function onClick(event) {
			const button = event.target.closest('button')
			if (!button) return
			startScreen.removeEventListener('click', onClick)

			setSoundEnabled(button.dataset.sound === 'on')
			if (isSoundEnabled()) startMusic()
			else if (!music.paused) stopMusic(0.3)

			gsap.set(startScreen, { pointerEvents: 'none' })
			gsap.to(startScreen, { autoAlpha: 0, duration: 0.5, onComplete: () => (startScreen.style.display = 'none') })
			resolve()
		})
	})
}

/**
 * Shows the primary button and resolves once it is clicked and faded out.
 * onClick runs inside the click, so focus() there still opens mobile keyboards.
 * @param {string | null} label Null keeps the current label.
 */
export function ask(label, { delay = 0, onClick } = {}) {
	if (label) primaryButton.innerText = label
	return new Promise((resolve) => {
		gsap.to(primaryButton, {
			autoAlpha: 1,
			delay,
			onComplete: () =>
				primaryButton.addEventListener(
					'click',
					() => {
						onClick?.()
						gsap.to(primaryButton, { autoAlpha: 0, onComplete: resolve })
					},
					{ once: true },
				),
		})
	})
}

/**
 * Primary button that shares the link, or copies it where the share sheet is missing.
 * Resolves with 'shared' or 'copied'; a dismissed share sheet lets the visitor try again.
 */
export function shareLink(url) {
	primaryButton.innerText = navigator.share ? 'Gather your courage & send it!' : 'Copy your love link!'
	gsap.to(primaryButton, { autoAlpha: 1 })

	return new Promise((resolve) => {
		let sending = false
		const send = () => {
			if (sending) return
			sending = true
			sendLink(url)
				.then((how) => {
					primaryButton.removeEventListener('click', send)
					play('successDing')
					gsap.to(primaryButton, { autoAlpha: 0, onComplete: () => resolve(how) })
				})
				.catch(() => (sending = false))
		}
		primaryButton.addEventListener('click', send)
	})
}

/** Resolves with 'shared' or 'copied'; rejects when the share sheet is dismissed. */
function sendLink(url) {
	// Last resort when the clipboard is blocked: the visitor copies it by hand.
	const copy = () =>
		navigator.clipboard.writeText(url).then(
			() => 'copied',
			() => (prompt('Copy your love link:', url), 'copied'),
		)
	// share() must run synchronously in the click to keep the user activation.
	return navigator.share
		? navigator
				.share({ title: 'Crushboom', text: 'Someone wrote you a love letter', url })
				.then(
					() => 'shared',
					(error) => (error.name === 'AbortError' ? Promise.reject(error) : copy()),
				)
		: copy()
}

export function showShatterHint() {
	if (shatterStep >= 3) return
	shatterHint.hidden = false
	gsap.fromTo(shatterHint, { autoAlpha: 0, y: 12 }, { autoAlpha: 1, y: 0, duration: 0.6, ease: 'power2.out' })
}

export function setShatterProgress(step) {
	shatterStep = step
	shatterHint.querySelectorAll('img').forEach((heart, index) => heart.classList.toggle('is-filled', index < step))
	if (step < 3) return
	gsap.to(shatterHint, { autoAlpha: 0, y: -10, duration: 0.4, onComplete: () => (shatterHint.hidden = true) })
}

const glow = (inner) => `radial-gradient(circle, rgb(255, 50, 50) ${inner}%, rgb(255, 255, 255) 80%)`

/** Red glow behind the heart that grows with each tap, flares on the break, then settles. */
export function setGlow(step) {
	if (step === 0) return gsap.set(document.body, { background: glow(-200) })
	gsap.to(document.body, { duration: 1, background: glow([-100, 0, 5][step - 1]) })
	if (step === 3) gsap.to(document.body, { delay: 2, duration: 4, background: glow(-100) })
}

/** url feeds the "send it again" link, for when the first share did not go through. */
export function showFinish(how, url) {
	if (how === 'shared') document.querySelector('.finish .sent-how').textContent = 'Your letter is on its way.'
	const reshare = document.querySelector('.finish .reshare')
	const label = navigator.share ? "Didn't go through? Send it again" : 'Copy the link again'
	reshare.textContent = label
	reshare.hidden = false
	hoverCursorOn(reshare)
	reshare.addEventListener('click', () =>
		sendLink(url)
			.then((sent) => {
				play('successDing')
				reshare.textContent = sent === 'shared' ? 'Sent!' : 'Link copied!'
				gsap.delayedCall(2, () => (reshare.textContent = label))
			})
			.catch(() => {}),
	)
	gsap.to('.finish', { autoAlpha: 1, duration: 1 })
}

export function setProgress(progress) {
	loadProgress = progress
}

// The short delay lets the loader wave finish filling.
export function hideLoader() {
	gsap.to('.loader-container', { autoAlpha: 0, duration: 1, delay: 0.5, ease: 'power1.in' })
}

function startLoaderWave() {
	const tick = () => {
		const current = parseFloat(wave.style.getPropertyValue('--wave-progress')) || 0
		const progress = lerp(current, loadProgress, 0.1)
		wave.style.setProperty('--wave-progress', progress)
		if (progress < 0.99) return requestAnimationFrame(tick)

		document.querySelector('.loader-svg').classList.add('rotate-anim')
		gsap.to(['.star3', '.star2', '.star1'], { keyframes: { autoAlpha: [0, 1, 0] }, stagger: 0.1 })
	}
	requestAnimationFrame(tick)
}

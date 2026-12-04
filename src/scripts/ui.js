import gsap from 'gsap'
import { lerp } from 'three/src/math/MathUtils'
import { toggleHoverCursor } from '@/scripts/cursor.js'
import { isSoundEnabled, play, setSoundEnabled } from '@/scripts/sound.js'
import { createTitle } from '@/scripts/title.js'

export let breakMode = false

const shatterHint = document.querySelector('.shatter-hint')
let shatterStep = 0

export default function createUi() {
	document.addEventListener(
		'click',
		(event) => {
			if (event.target.closest('button')) play('click')
		},
		true,
	)

	setupPrimaryButton()
	setupMusicButton()
	setupStartScreen()
	startLoaderWave()
}

let musicStarted = false

function startMusic() {
	const audio = document.getElementById('music_audio')
	if (!audio || musicStarted || !isSoundEnabled()) return

	musicStarted = true
	audio.volume = 0
	audio.play()
		.then(() => {
			gsap.to(audio, { volume: 0.35, duration: 2 })
		})
		.catch(() => {
			musicStarted = false
		})
}

function setupPrimaryButton() {
	const primaryButton = document.querySelector('.primary-button')
	if (!primaryButton) return

	primaryButton.addEventListener('mouseenter', () => toggleHoverCursor(true))
	primaryButton.addEventListener('mouseleave', () => toggleHoverCursor(false))

	const open = () => {
		// The button sits behind the start screen; ignore clicks until the scene is ready.
		if (!window.shatter || !startScreenDismissed) return
		primaryButton.removeEventListener('click', open)
		startMusic()
		gsap.to(primaryButton, {
			autoAlpha: 0,
			duration: 0.5,
			onComplete: () => {
				breakMode = true
				window.shatter()
				play('open')
				gsap.delayedCall(2.1, showShatterHint)
			},
		})
	}

	primaryButton.addEventListener('click', open)
}

function showShatterHint() {
	if (!shatterHint || shatterStep >= 3) return

	shatterHint.hidden = false
	gsap.fromTo(
		shatterHint,
		{ autoAlpha: 0, y: 12 },
		{ autoAlpha: 1, y: 0, duration: 0.6, ease: 'power2.out' },
	)
}

export function setShatterProgress(step) {
	shatterStep = step
	if (!shatterHint) return

	shatterHint.querySelectorAll('img').forEach((heart, index) => {
		heart.classList.toggle('is-filled', index < step)
	})

	if (step < 3) return

	gsap.to(shatterHint, {
		autoAlpha: 0,
		y: -10,
		duration: 0.4,
		onComplete: () => {
			shatterHint.hidden = true
		},
	})
}

function setupMusicButton() {
	const button = document.getElementById('music_button')
	const audio = document.getElementById('music_audio')
	if (!button) return

	if (audio) {
		audio.addEventListener('play', () => {
			button.classList.add('is-playing')
			button.setAttribute('aria-pressed', 'true')
		})
		audio.addEventListener('pause', () => {
			button.classList.remove('is-playing')
			button.setAttribute('aria-pressed', 'false')
		})
	}

	button.addEventListener('click', () => {
		if (audio) {
			if (audio.paused) {
				setSoundEnabled(true)
				musicStarted = true
				audio.volume = 0
				audio
					.play()
					.then(() => gsap.to(audio, { volume: 0.35, duration: 1 }))
					.catch(() => {})
			} else {
				setSoundEnabled(false)
				gsap.to(audio, {
					volume: 0,
					duration: 0.5,
					onComplete: () => audio.pause(),
				})
			}
		}

		gsap.fromTo(button, { scale: 0.9 }, { scale: 1, duration: 0.4, ease: 'back.out(2)' })
	})
}

let startScreenDismissed = false

function setupStartScreen() {
	const element = document.querySelector('.start-screen')
	if (!element) return

	element.querySelectorAll('button').forEach((button) => {
		button.addEventListener('mouseenter', () => toggleHoverCursor(true))
		button.addEventListener('mouseleave', () => toggleHoverCursor(false))
	})

	element.addEventListener('click', (event) => {
		const button = event.target.closest('button')
		if (!button || !window.shatter) return

		const withSound = button.dataset.sound === 'on'
		setSoundEnabled(withSound)

		const audio = document.getElementById('music_audio')
		if (withSound) {
			startMusic()
		} else if (audio && !audio.paused) {
			gsap.to(audio, {
				volume: 0,
				duration: 0.3,
				onComplete: () => audio.pause(),
			})
		}

		hideStartScreen()
		createTitle()
	})
}

export function hideStartScreen() {
	startScreenDismissed = true

	const element = document.querySelector('.start-screen')
	if (!element) return

	gsap.killTweensOf(element)
	gsap.set(element, { pointerEvents: 'none' })
	gsap.to(element, {
		autoAlpha: 0,
		duration: 0.5,
		onComplete: () => {
			element.style.display = 'none'
		},
	})
}

const waveElement = document.querySelector('.wave')
const loaderSvgElement = document.querySelector('.loader-svg')
let targetWaveProgress = 0

export function setProgress(progress) {
	targetWaveProgress = progress
}

function startLoaderWave() {
	if (!waveElement) return

	const tick = () => {
		const current = parseFloat(waveElement.style.getPropertyValue('--wave-progress')) || 0
		const progress = lerp(current, targetWaveProgress, 0.1)
		waveElement.style.setProperty('--wave-progress', progress)

		if (progress < 0.99) {
			requestAnimationFrame(tick)
			return
		}

		loaderSvgElement.classList.add('rotate-anim')
		gsap.to(['.star3', '.star2', '.star1'], {
			keyframes: { autoAlpha: [0, 1, 0] },
			stagger: 0.1,
		})
	}

	requestAnimationFrame(tick)
}

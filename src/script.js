import Experience from 'core/Experience.js'
import createCursor, { toggleHoverCursor } from './scripts/cursor'
import createUi from './scripts/ui'
import { play } from './scripts/sound.js'
import wordWrapper from 'word-wrapper'
import gsap from 'gsap'

const encodeParam = (text) =>
	btoa(String.fromCharCode(...new TextEncoder().encode(text)))
		.replace(/\+/g, '-')
		.replace(/\//g, '_')
		.replace(/=+$/, '')

const decodeParam = (text) => {
	if (!text) return ''
	try {
		let base64 = text.replace(/ /g, '+').replace(/-/g, '+').replace(/_/g, '/')
		base64 = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
		const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
		return new TextDecoder().decode(bytes)
	} catch {
		return ''
	}
}

setTimeout(() => {
	const experience = new Experience(document.querySelector('canvas#webgl'))

	createCursor()
	createUi()
	// createTitle()

	const permissionButton = document.querySelector('.permission')
	if (permissionButton) {
		permissionButton.addEventListener('click', () => {
			experience.gimbal.enable()
			permissionButton.remove()
			document.querySelector('.permission-container').remove()
		})
	}
})

gsap.set(document.body, {
	background: 'radial-gradient(circle, rgb(255, 50, 50) -200%, rgb(255, 255, 255) 80%)',
})
const paperContent = document.querySelector('.paper .content')
const paperAuthor = document.querySelector('.paper .author')
//
// if (paperContent && paperAuthor) {
// }
//
// /**
//  * @type {HTMLCanvasElement}
//  */
const paperCanvas = document.querySelector('#paper')
const paperWidth = 1000 * 1.538869258
const paperHeight = 1000
paperCanvas.width = paperWidth * 2
paperCanvas.height = paperHeight * 2
const paperContext = paperCanvas.getContext('2d')
paperContext.scale(2, 2)
// paperContext.textAlign = 'center'
// paperContext.textBaseline = 'middle'
let textareaPaperText = "Happy Valentine's Day!"
let inputPaperText = 'Cupidon'
const url = new URL(location.href)
const message = url.searchParams.get('m')
const author = url.searchParams.get('a')
if (message && author) {
	textareaPaperText = decodeParam(message)
	inputPaperText = decodeParam(author)
	document.title = `A love letter from ${inputPaperText || 'someone'} - Crushboom`
}

const fontSize = 64

// Letter customisation, shared through the link (?b=&d=) so the crush sees the same letter.
export const paperBackgrounds = {
	white: { bg: '#ffffff', ink: [0, 0, 0], accent: [255, 50, 50], envelope: '#ffffff' },
	cream: { bg: '#fbf0de', ink: [74, 42, 28], accent: [222, 70, 50], envelope: '#ffe2bd' },
	pink: { bg: '#ffd6de', ink: [96, 14, 36], accent: [241, 0, 0], envelope: '#ffadbe' },
	red: { bg: '#c8101e', ink: [255, 255, 255], accent: [255, 196, 202], envelope: '#d8222f' },
	night: { bg: '#1c1b29', ink: [255, 242, 236], accent: [255, 80, 80], envelope: '#3d3b55' },
}
const paperDesigns = ['plain', 'frame', 'hearts', 'lines']
export const paperStyle = { background: 'white', design: 'plain' }
if (Object.hasOwn(paperBackgrounds, url.searchParams.get('b'))) paperStyle.background = url.searchParams.get('b')
if (paperDesigns.includes(url.searchParams.get('d'))) paperStyle.design = url.searchParams.get('d')
// On a change, the new style is revealed from the centre of the card over the previous one.
const previousPaperStyle = { ...paperStyle }
const styleReveal = { progress: 1 }

// Same heart as the hover cursor, centred on its 31x27 box.
const heartPath = new Path2D(
	'M15.6364 26.9974C-0.535457 20.604 0.709671 9.78597 0.709671 8.61774C0.709671 7.44857 1.17734 0.121796 7.80261 0.121796C11.5122 0.121796 14.1146 1.92906 15.6364 3.64624C17.1582 1.92906 19.7605 0.121796 23.4701 0.121796C30.0954 0.121796 30.5631 7.44857 30.5631 8.61774C30.5631 9.78597 31.8082 20.604 15.6364 26.9974Z',
)
// [x, y, scale, rotation], kept clear of the message and the bottom-right signature.
const decorationHearts = [
	[90, 90, 2.6, -0.35],
	[210, 165, 1.2, 0.3],
	[paperWidth - 130, 85, 3, 0.3],
	[paperWidth - 255, 175, 1.1, -0.25],
	[95, paperHeight - 150, 2, 0.4],
	[225, paperHeight - 80, 1, -0.2],
]

// detailScale enlarges strokes and hearts so they survive in the small design previews.
function drawPaperBackground(context, style, textStartY, detailScale = 1) {
	const { bg, accent } = paperBackgrounds[style.background]
	context.save()
	context.fillStyle = bg
	context.fillRect(0, 0, paperWidth, paperHeight)
	context.strokeStyle = context.fillStyle = `rgb(${accent})`

	if (style.design === 'frame') {
		context.lineWidth = 5 * detailScale
		context.strokeRect(40, 40, paperWidth - 80, paperHeight - 80)
		context.lineWidth = 2 * detailScale
		context.strokeRect(58, 58, paperWidth - 116, paperHeight - 116)
	} else if (style.design === 'hearts') {
		context.globalAlpha = 0.22
		for (const [x, y, scale, rotation] of decorationHearts) {
			context.save()
			context.translate(x, y)
			context.rotate(rotation)
			context.scale(scale * detailScale, scale * detailScale)
			context.translate(-15.6, -13.5)
			context.fill(heartPath)
			context.restore()
		}
	} else if (style.design === 'lines') {
		// Ruled lines follow the message baselines, which move as the text grows.
		context.globalAlpha = 0.3
		context.lineWidth = 2 * detailScale
		context.beginPath()
		for (let y = (textStartY % fontSize) + 14; y < paperHeight - 110; y += fontSize) {
			if (y < 80) continue
			context.moveTo(90, y)
			context.lineTo(paperWidth - 90, y)
		}
		context.stroke()
	}
	context.restore()
}

const letterStyle = document.querySelector('.letter-style')
const designPreviews = []
for (const row of letterStyle.querySelectorAll('[data-option]')) {
	const option = row.dataset.option
	const values = option === 'background' ? Object.keys(paperBackgrounds) : paperDesigns
	for (const value of values) {
		const button = document.createElement('button')
		button.type = 'button'
		button.dataset.value = value
		button.setAttribute('aria-label', value)
		button.title = value[0].toUpperCase() + value.slice(1)
		if (option === 'background') button.style.setProperty('--swatch', paperBackgrounds[value].bg)
		else {
			const preview = document.createElement('canvas')
			preview.width = 128
			preview.height = Math.round(128 / (paperWidth / paperHeight))
			preview.getContext('2d').scale(preview.width / paperWidth, preview.height / paperHeight)
			designPreviews.push([preview, value])
			button.append(preview)
		}
		button.addEventListener('mouseenter', () => toggleHoverCursor(true))
		button.addEventListener('mouseleave', () => toggleHoverCursor(false))
		row.append(button)
	}
}

function syncLetterStyle() {
	letterStyle.querySelectorAll('button').forEach((button) => {
		button.setAttribute('aria-pressed', paperStyle[button.parentElement.dataset.option] === button.dataset.value)
	})
	// Previews show each design on the current paper colour.
	const { ink } = paperBackgrounds[paperStyle.background]
	for (const [preview, design] of designPreviews) {
		const context = preview.getContext('2d')
		drawPaperBackground(context, { background: paperStyle.background, design }, 468, 3)
		// Two strokes standing in for the message, sitting on the ruled lines.
		context.fillStyle = `rgb(${ink})`
		context.globalAlpha = 0.55
		context.fillRect(paperWidth * 0.27, 436, paperWidth * 0.46, 34)
		context.fillRect(paperWidth * 0.35, 500, paperWidth * 0.3, 34)
		context.globalAlpha = 1
	}
}
syncLetterStyle()

// Keep focus in the textarea/input so typing (and the mobile keyboard) carries on after a pick.
letterStyle.addEventListener('mousedown', (event) => event.preventDefault())
letterStyle.addEventListener('click', (event) => {
	const button = event.target.closest('button')
	const option = button?.parentElement.dataset.option
	if (!button || paperStyle[option] === button.dataset.value) return
	Object.assign(previousPaperStyle, paperStyle)
	paperStyle[option] = button.dataset.value
	syncLetterStyle()
	window.tintEnvelope?.()
	gsap.fromTo(
		styleReveal,
		{ progress: 0 },
		{ progress: 1, duration: 0.9, ease: 'power2.inOut', onUpdate: updatePaperCanvas },
	)
})

// Card shown inside the envelope before the text appears.
drawPaperBackground(paperContext, paperStyle, paperHeight / 2)

/**
 * @type {HTMLInputElement}
 */
let lastKeyTime = 0
function playKey() {
	const now = performance.now()
	if (now - lastKeyTime < 40) return
	lastKeyTime = now
	play('key', { rate: 0.88 + Math.random() * 0.18 })
}

const textareaPaperElement = document.querySelector('.paper-canvas textarea')
// textareaPaperElement.value = textareaPaperText
textareaPaperElement.addEventListener('input', (event) => {
	textareaPaperText = event.target.value
	playKey()
	updatePaperCanvas()
})

const inputPaperElement = document.querySelector('.paper-canvas input')
// inputPaperElement.value = inputPaperText
inputPaperElement.addEventListener('input', (event) => {
	inputPaperText = event.target.value
	playKey()
	updatePaperCanvas()
})

let cursorVisible = true
// setInterval(() => {
// 	cursorVisible = !cursorVisible
// 	// updatePaperCanvas()
// }, 500)

function drawCursor(context, x, y, height) {
	if (cursorVisible) {
		context.fillRect(x, y - height, 4, height)
	}
}
let cursorTextareaActive = false
export function displayCursorTextarea(bool = true) {
	cursorTextareaActive = bool
}

let cursorInputActive = false
export function displayCursorInput(bool = true) {
	cursorInputActive = bool
}

let paperTextActive = false
let cursorInterval = null
export function displayPaperText(bool = true) {
	paperTextActive = bool
	updatePaperCanvas()
	if (!cursorInterval) {
		const button = document.querySelector('.primary-button')
		button.innerText = 'Write a message !'
		gsap.to(button, {
			autoAlpha: 1,
			duration: 0.5,
		})
		button.addEventListener(
			'click',
			() => {
				// Keep focus in the click handler so mobile keyboards still open.
				textareaPaperElement.style.display = 'block'
				textareaPaperElement.value = ''
				textareaPaperElement.focus()
				flyAway(fadingText, textareaPaperText)
				letterStyle.hidden = false
				gsap.fromTo(letterStyle, { autoAlpha: 0, y: -16 }, { autoAlpha: 1, y: 0, duration: 0.6, ease: 'power3.out' })
				gsap.fromTo(
					letterStyle.querySelectorAll('button'),
					{ autoAlpha: 0, y: 10 },
					{ autoAlpha: 1, y: 0, duration: 0.5, stagger: 0.04, delay: 0.15, ease: 'back.out(2)' },
				)
				gsap.to(button, {
					autoAlpha: 0,
					onComplete: () => {
						textareaPaperText = textareaPaperElement.value
						displayCursorTextarea()
						updatePaperCanvas()
						button.innerText = 'Sign !'
						gsap.to(button, {
							autoAlpha: 1,
							delay: 1,
							onComplete: () => {
								button.addEventListener(
									'click',
									() => {
										textareaPaperElement.style.display = ''
										inputPaperElement.style.display = 'block'
										inputPaperElement.value = ''
										inputPaperElement.focus()
										flyAway(fadingAuthor, inputPaperText)
										gsap.to(button, {
											autoAlpha: 0,
											onComplete: () => {
												displayCursorTextarea(false)
												inputPaperText = inputPaperElement.value
												displayCursorInput()
												updatePaperCanvas()
												button.innerText = 'Fold it with love'
												gsap.to(button, {
													autoAlpha: 1,
													delay: 1,
													onComplete: () => {
														button.addEventListener(
															'click',
															() => {
																inputPaperElement.style.display = ''
																gsap.to(letterStyle, {
																	autoAlpha: 0,
																	y: -16,
																	onComplete: () => (letterStyle.hidden = true),
																})
																gsap.to(button, {
																	autoAlpha: 0,
																	onComplete: () => {
																		clearInterval(cursorInterval)
																		cursorInterval = null
																		displayCursorInput(false)
																		updatePaperCanvas()
																		window.promptShare()
																		window.foldLetter(() => showSendButton(button))
																	},
																})
															},
															{ once: true },
														)
													},
												})
											},
										})
									},
									{ once: true },
								)
							},
						})
					},
				})
			},
			{ once: true },
		)
		cursorInterval = setInterval(() => {
			cursorVisible = !cursorVisible
			updatePaperCanvas()
		}, 500)
	}
}
// The folded letter leaves only once the link is shared (or copied where the share sheet is missing).
function showSendButton(button) {
	const url = `${location.origin}?m=${encodeParam(textareaPaperText)}&a=${encodeParam(inputPaperText)}&b=${paperStyle.background}&d=${paperStyle.design}`
	const copy = () => navigator.clipboard.writeText(url).then(() => 'copied')
	let sending = false
	const send = () => {
		if (sending) return
		sending = true
		// share() must run synchronously in the click to keep the user activation.
		const sent = navigator.share
			? navigator
					.share({ title: 'Crushboom', text: 'Someone wrote you a love letter', url })
					.then(
						() => 'shared',
						(error) => (error.name === 'AbortError' ? Promise.reject(error) : copy()),
					)
			: copy()
		sent
			.then((how) => {
				button.removeEventListener('click', send)
				play('successDing')
				if (how === 'shared') document.querySelector('.finish .sent-how').textContent = 'on its way'
				gsap.to(button, { autoAlpha: 0, onComplete: () => window.flyLetter() })
			})
			.catch(() => (sending = false))
	}
	button.innerText = navigator.share ? 'Gather your courage & send it!' : 'Copy your love link!'
	button.addEventListener('click', send)
	gsap.to(button, { autoAlpha: 1 })
}

// Old message / signature flying away letter by letter when the user starts writing their own.
const fadingText = { text: null, seeds: [], progress: 0 }
const fadingAuthor = { text: null, seeds: [], progress: 0 }

function flyAway(fading, text) {
	fading.text = text
	fading.seeds = Array.from(text, () => Math.random() * 2 - 1)
	gsap.fromTo(
		fading,
		{ progress: 0 },
		{
			progress: 1,
			duration: 1.6,
			ease: 'none',
			onUpdate: updatePaperCanvas,
			onComplete: () => {
				fading.text = null
				updatePaperCanvas()
			},
		},
	)
}

// align: 0.5 = centered on anchorX, 1 = right-aligned on anchorX
function drawFadingText(fading, { ink, accent }, lines, anchorX, startY, lineHeight, align) {
	let index = 0
	const total = Math.max(1, lines.join('').length)
	lines.forEach((line, lineIndex) => {
		const lineStart = anchorX - paperContext.measureText(line).width * align
		const y = startY + lineIndex * lineHeight
		Array.from(line).forEach((char, charIndex) => {
			const delay = (index / total) * 0.6
			const t = Math.min(1, Math.max(0, (fading.progress - delay) / 0.4))
			const eased = 1 - (1 - t) ** 3
			const seed = fading.seeds[index++] ?? 0
			const x =
				lineStart +
				paperContext.measureText(line.slice(0, charIndex)).width +
				paperContext.measureText(char).width / 2

			paperContext.save()
			paperContext.textAlign = 'center'
			paperContext.globalAlpha = 1 - t
			paperContext.fillStyle = `rgb(${ink.map((c, i) => c + (accent[i] - c) * eased)})`
			paperContext.translate(x + seed * 14 * eased, y - (40 + Math.abs(seed) * 30) * eased)
			paperContext.rotate(seed * 0.5 * eased)
			paperContext.scale(1 - eased * 0.3, 1 - eased * 0.3)
			paperContext.fillText(char, 0, 0)
			paperContext.restore()
		})
	})
}

export function updatePaperCanvas() {
	if (!paperTextActive) return
	if (styleReveal.progress >= 1) drawLetter(paperStyle)
	else {
		drawLetter(previousPaperStyle)
		const radius = (styleReveal.progress * Math.hypot(paperWidth, paperHeight)) / 2
		const revealCircle = () => {
			paperContext.beginPath()
			paperContext.arc(paperWidth / 2, paperHeight / 2, radius, 0, Math.PI * 2)
		}
		paperContext.save()
		revealCircle()
		paperContext.clip()
		drawLetter(paperStyle)
		paperContext.restore()
		// Fading ring on the reveal edge, like ink spreading through the paper.
		paperContext.save()
		revealCircle()
		paperContext.strokeStyle = `rgb(${paperBackgrounds[paperStyle.background].accent})`
		paperContext.globalAlpha = 0.6 * (1 - styleReveal.progress)
		paperContext.lineWidth = 8
		paperContext.stroke()
		paperContext.restore()
	}
	window.canvasTexture.needsUpdate = true
}

function drawLetter(style) {
	const theme = paperBackgrounds[style.background]
	paperContext.font = `italic ${fontSize}px Pangaia`
	paperContext.textAlign = 'center'
	const textareaText = wordWrapper(fadingText.text ?? textareaPaperText, { width: 45 })

	const textareaLines = textareaText.split('\n')

	const lineHeight = fontSize
	const totalTextHeight = textareaLines.length * lineHeight
	const startY = (paperHeight - totalTextHeight) / 2 + lineHeight / 2

	drawPaperBackground(paperContext, style, startY)
	paperContext.fillStyle = `rgb(${theme.ink})`

	if (fadingText.text !== null)
		drawFadingText(fadingText, theme, textareaLines, paperWidth / 2, startY, lineHeight, 0.5)
	else
		textareaLines.forEach((line, index) => {
			paperContext.fillText(line, paperWidth / 2, startY + index * lineHeight)
		})

	const lastLine = textareaLines[textareaLines.length - 1]
	const lastLineWidth = paperContext.measureText(lastLine).width
	const cursorX = paperWidth / 2 + lastLineWidth / 2 + 10
	const cursorY = startY + (textareaLines.length - 1) * lineHeight

	if (cursorTextareaActive && fadingText.text === null) {
		drawCursor(paperContext, cursorX, cursorY, fontSize)
	}

	paperContext.font = '48px Pangaia'
	paperContext.textAlign = 'end'

	if (fadingAuthor.text !== null)
		drawFadingText(fadingAuthor, theme, [fadingAuthor.text], paperWidth - 100, paperHeight - 75, 0, 1)
	else paperContext.fillText(inputPaperText, paperWidth - 100, paperHeight - 75)
	if (cursorInputActive && fadingAuthor.text === null) {
		drawCursor(paperContext, paperWidth - 100, paperHeight - 75, 64)
	}
}

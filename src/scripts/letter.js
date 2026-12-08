import gsap from 'gsap'
import { CanvasTexture, SRGBColorSpace } from 'three'
import wordWrapper from 'word-wrapper'
import { isTouch } from 'core/InteractionManager.js'
import { toggleHoverCursor } from './cursor.js'
import { packLetter, unpackLetter } from './link.js'
import { play } from './sound.js'

// Same aspect as the card mesh cut from the envelope.
const WIDTH = 1000 * 1.538869258
const HEIGHT = 1000
const FONT_SIZE = 64

// Letter customisation, shared through the link so the crush sees the same letter.
export const themes = {
	white: { bg: '#ffffff', ink: [0, 0, 0], accent: [255, 50, 50], envelope: '#ffffff' },
	cream: { bg: '#fbf0de', ink: [74, 42, 28], accent: [222, 70, 50], envelope: '#ffe2bd' },
	pink: { bg: '#ffd6de', ink: [96, 14, 36], accent: [241, 0, 0], envelope: '#ffadbe' },
	red: { bg: '#c8101e', ink: [255, 255, 255], accent: [255, 196, 202], envelope: '#d8222f' },
	night: { bg: '#1c1b29', ink: [255, 242, 236], accent: [255, 80, 80], envelope: '#3d3b55' },
}
const designs = ['plain', 'frame', 'hearts', 'lines']

const params = new URLSearchParams(location.search)
// ?m=&a=&b=&d= is the format of links shared before ?l=.
// The server inlines the meta for short links (/<id>).
const shared = unpackLetter(
	params.get('l') ?? document.querySelector('meta[name="letter"]')?.content,
) ?? {
	background: params.get('b'),
	design: params.get('d'),
	author: decodeParam(params.get('a') ?? ''),
	message: decodeParam(params.get('m') ?? ''),
}
export const style = {
	background: Object.hasOwn(themes, shared.background) ? shared.background : 'white',
	design: designs.includes(shared.design) ? shared.design : 'plain',
}
const letter = { message: "Happy Valentine's Day!", author: 'Cupidon' }
export const received = Boolean(shared.message && shared.author)
if (received) {
	letter.message = shared.message
	letter.author = shared.author
	document.title = `A love letter from ${letter.author || 'someone'} - Crushboom`
}

// Every keystroke, caret blink and fly-away frame re-uploads the whole canvas: 24 MB at 2x,
// right as the phone keyboard opens. A phone shows the card under 1x anyway.
const RESOLUTION = isTouch ? 1 : 2
const canvas = document.createElement('canvas')
canvas.width = WIDTH * RESOLUTION
canvas.height = HEIGHT * RESOLUTION
const context = canvas.getContext('2d')
context.scale(RESOLUTION, RESOLUTION)
export const letterTexture = new CanvasTexture(canvas)
// The canvas holds sRGB colours; without this the paper colours render washed out.
letterTexture.colorSpace = SRGBColorSpace

const messageField = document.querySelector('.paper-canvas textarea')
const authorField = document.querySelector('.paper-canvas input')
const picker = document.querySelector('.letter-style')

let textVisible = false
/** @type {'message' | 'author' | null} */
let caret = null
let caretOn = true
let caretBlink = null
// On a change, the new style is revealed from the centre of the card over the previous one.
const previousStyle = { ...style }
const reveal = { progress: 1 }
// Old message and signature flying away letter by letter when the user starts writing their own.
const fadingMessage = { text: null, seeds: [], progress: 0 }
const fadingAuthor = { text: null, seeds: [], progress: 0 }

// Same heart as the hover cursor, centred on its 31x27 box.
const heartPath = new Path2D(
	'M15.6364 26.9974C-0.535457 20.604 0.709671 9.78597 0.709671 8.61774C0.709671 7.44857 1.17734 0.121796 7.80261 0.121796C11.5122 0.121796 14.1146 1.92906 15.6364 3.64624C17.1582 1.92906 19.7605 0.121796 23.4701 0.121796C30.0954 0.121796 30.5631 7.44857 30.5631 8.61774C30.5631 9.78597 31.8082 20.604 15.6364 26.9974Z',
)
// [x, y, scale, rotation], kept clear of the message and the bottom-right signature.
const decorationHearts = [
	[90, 90, 2.6, -0.35],
	[210, 165, 1.2, 0.3],
	[WIDTH - 130, 85, 3, 0.3],
	[WIDTH - 255, 175, 1.1, -0.25],
	[95, HEIGHT - 150, 2, 0.4],
	[225, HEIGHT - 80, 1, -0.2],
]

// detailScale enlarges strokes and hearts so they survive in the small design previews.
function drawBackground(context, { background, design }, textStartY, detailScale = 1) {
	const { bg, accent } = themes[background]
	context.save()
	context.fillStyle = bg
	context.fillRect(0, 0, WIDTH, HEIGHT)
	context.strokeStyle = context.fillStyle = `rgb(${accent})`

	if (design === 'frame') {
		context.lineWidth = 5 * detailScale
		context.strokeRect(40, 40, WIDTH - 80, HEIGHT - 80)
		context.lineWidth = 2 * detailScale
		context.strokeRect(58, 58, WIDTH - 116, HEIGHT - 116)
	} else if (design === 'hearts') {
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
	} else if (design === 'lines') {
		// Ruled lines follow the message baselines, which move as the text grows.
		context.globalAlpha = 0.3
		context.lineWidth = 2 * detailScale
		context.beginPath()
		for (let y = (textStartY % FONT_SIZE) + 14; y < HEIGHT - 110; y += FONT_SIZE) {
			if (y < 80) continue
			context.moveTo(90, y)
			context.lineTo(WIDTH - 90, y)
		}
		context.stroke()
	}
	context.restore()
}

// align: 0.5 = centred on anchorX, 1 = right-aligned on anchorX
function drawFadingText(fading, { ink, accent }, lines, anchorX, startY, lineHeight, align) {
	let index = 0
	const total = Math.max(1, lines.join('').length)
	lines.forEach((line, lineIndex) => {
		const lineStart = anchorX - context.measureText(line).width * align
		const y = startY + lineIndex * lineHeight
		Array.from(line).forEach((char, charIndex) => {
			const delay = (index / total) * 0.6
			const t = Math.min(1, Math.max(0, (fading.progress - delay) / 0.4))
			const eased = 1 - (1 - t) ** 3
			const seed = fading.seeds[index++] ?? 0
			const x = lineStart + context.measureText(line.slice(0, charIndex)).width + context.measureText(char).width / 2

			context.save()
			context.textAlign = 'center'
			context.globalAlpha = 1 - t
			context.fillStyle = `rgb(${ink.map((c, i) => c + (accent[i] - c) * eased)})`
			context.translate(x + seed * 14 * eased, y - (40 + Math.abs(seed) * 30) * eased)
			context.rotate(seed * 0.5 * eased)
			context.scale(1 - eased * 0.3, 1 - eased * 0.3)
			context.fillText(char, 0, 0)
			context.restore()
		})
	})
}

// Where each field's text sits on the card, kept from the last draw for the selection and mouse picking.
const layouts = { message: null, author: null }

function lineX(layout, line, index) {
	const { text, ranges, anchorX, align } = layout
	const { start, end } = ranges[line]
	const left = anchorX - context.measureText(text.slice(start, end)).width * align
	return left + context.measureText(text.slice(start, Math.min(index, end))).width
}
const lineTop = ({ startY, lineHeight }, line) => startY + line * lineHeight - 52

// Mirrors the hidden field's selection and caret position onto the canvas text.
function drawSelection(field, layout, accent) {
	const { selectionStart, selectionEnd } = field
	const lineAt = (index) => layout.ranges.findLastIndex(({ start }) => start <= index)

	if (selectionStart === selectionEnd) {
		if (!caretOn) return
		const line = lineAt(selectionStart)
		context.fillRect(lineX(layout, line, selectionStart) + 2, lineTop(layout, line), 4, 64)
		return
	}
	context.save()
	context.fillStyle = `rgba(${accent}, 0.3)`
	for (let line = lineAt(selectionStart); line <= lineAt(selectionEnd); line++) {
		const { start, end } = layout.ranges[line]
		const x = lineX(layout, line, Math.max(selectionStart, start))
		context.fillRect(
			x,
			lineTop(layout, line),
			lineX(layout, line, Math.min(selectionEnd, end)) - x,
			64,
		)
	}
	context.restore()
}

/** Text index closest to a point on the card, in canvas units. */
function indexAt(layout, x, y) {
	context.save()
	context.font = layout.font
	const { ranges, lineHeight } = layout
	const line = lineHeight
		? Math.min(ranges.length - 1, Math.max(0, Math.floor((y - lineTop(layout, 0)) / lineHeight)))
		: 0
	let best = ranges[line].start
	for (let index = best + 1; index <= ranges[line].end; index++)
		if (Math.abs(lineX(layout, line, index) - x) < Math.abs(lineX(layout, line, best) - x))
			best = index
	context.restore()
	return best
}

function drawLetter(letterStyle) {
	const theme = themes[letterStyle.background]
	const messageFont = `italic ${FONT_SIZE}px Pangaia`
	context.font = messageFont
	context.textAlign = 'center'
	const message = fadingMessage.text ?? letter.message
	const ranges = wordWrapper.lines(message, { width: 45 })
	if (!ranges.length) ranges.push({ start: 0, end: 0 })
	const lines = ranges.map(({ start, end }) => message.slice(start, end))
	const startY = (HEIGHT - lines.length * FONT_SIZE) / 2 + FONT_SIZE / 2
	layouts.message = {
		text: message,
		ranges,
		anchorX: WIDTH / 2,
		startY,
		lineHeight: FONT_SIZE,
		align: 0.5,
		font: messageFont,
	}

	drawBackground(context, letterStyle, startY)
	context.fillStyle = `rgb(${theme.ink})`

	if (caret === 'message' && fadingMessage.text === null)
		drawSelection(messageField, layouts.message, theme.accent)
	if (fadingMessage.text !== null)
		drawFadingText(fadingMessage, theme, lines, WIDTH / 2, startY, FONT_SIZE, 0.5)
	else lines.forEach((line, index) => context.fillText(line, WIDTH / 2, startY + index * FONT_SIZE))

	context.font = '48px Pangaia'
	context.textAlign = 'end'
	layouts.author = {
		text: letter.author,
		ranges: [{ start: 0, end: letter.author.length }],
		anchorX: WIDTH - 100,
		startY: HEIGHT - 75,
		lineHeight: 0,
		align: 1,
		font: context.font,
	}
	if (caret === 'author' && fadingAuthor.text === null)
		drawSelection(authorField, layouts.author, theme.accent)
	if (fadingAuthor.text !== null)
		drawFadingText(fadingAuthor, theme, [fadingAuthor.text], WIDTH - 100, HEIGHT - 75, 0, 1)
	else context.fillText(letter.author, WIDTH - 100, HEIGHT - 75)
}

function render() {
	if (!textVisible) return
	if (reveal.progress >= 1) drawLetter(style)
	else {
		drawLetter(previousStyle)
		const radius = (reveal.progress * Math.hypot(WIDTH, HEIGHT)) / 2
		const revealCircle = () => {
			context.beginPath()
			context.arc(WIDTH / 2, HEIGHT / 2, radius, 0, Math.PI * 2)
		}
		context.save()
		revealCircle()
		context.clip()
		drawLetter(style)
		context.restore()
		// Fading ring on the reveal edge, like ink spreading through the paper.
		context.save()
		revealCircle()
		context.strokeStyle = `rgb(${themes[style.background].accent})`
		context.globalAlpha = 0.6 * (1 - reveal.progress)
		context.lineWidth = 8
		context.stroke()
		context.restore()
	}
	letterTexture.needsUpdate = true
}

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
			onUpdate: render,
			onComplete: () => {
				fading.text = null
				render()
			},
		},
	)
}

let lastKeyTime = 0
function onType(field, key) {
	letter[key] = field.value
	const now = performance.now()
	if (now - lastKeyTime >= 40) {
		lastKeyTime = now
		play('key', { rate: 0.88 + Math.random() * 0.18 })
	}
	render()
}
messageField.addEventListener('input', () => onType(messageField, 'message'))
authorField.addEventListener('input', () => onType(authorField, 'author'))
// The keyboard's Done key folds the letter, like the button under it.
authorField.addEventListener('keydown', (event) => {
	if (event.key === 'Enter' && !event.isComposing) document.querySelector('.primary-button').click()
})
// Arrow keys, shift-select and select-all move the selection without an input event.
document.addEventListener('selectionchange', render)

/** @type {(clientX: number, clientY: number) => {x: number, y: number} | undefined} */
let pointToCard = () => undefined
/** Set by the card mesh: maps a screen point to its UV on the card, or undefined when it misses. */
export function setCardPicker(picker) {
	pointToCard = picker
}

// The hidden field's own layout does not match the text drawn on the card, so mouse
// selection is computed from the card and pushed into the field.
let dragAnchor = null
function pickIndex(event) {
	const uv = pointToCard(event.clientX, event.clientY)
	return uv && indexAt(layouts[caret], uv.x * WIDTH, (1 - uv.y) * HEIGHT)
}
function selectTo(index) {
	const field = caret === 'message' ? messageField : authorField
	field.setSelectionRange(
		Math.min(dragAnchor, index),
		Math.max(dragAnchor, index),
		index < dragAnchor ? 'backward' : 'forward',
	)
}
addEventListener('mousedown', (event) => {
	const fading = caret === 'message' ? fadingMessage : fadingAuthor
	if (
		!caret ||
		fading.text !== null ||
		event.button !== 0 ||
		event.target.closest('button, .letter-style')
	)
		return
	const index = pickIndex(event)
	if (index === undefined) return
	// Also keeps focus in the field when the click lands on the WebGL canvas.
	event.preventDefault()
	const field = caret === 'message' ? messageField : authorField
	if (event.detail >= 3) return field.select()
	if (event.detail === 2) {
		const isWord = (char) => /[\p{L}\p{N}'_-]/u.test(char ?? '')
		let start = index
		let end = index
		while (isWord(field.value[start - 1])) start--
		while (isWord(field.value[end])) end++
		return field.setSelectionRange(start, end)
	}
	dragAnchor = event.shiftKey ? field.selectionStart : index
	selectTo(index)
})
addEventListener('mousemove', (event) => {
	if (dragAnchor === null) return
	const index = pickIndex(event)
	if (index !== undefined) selectTo(index)
})
addEventListener('mouseup', () => (dragAnchor = null))

/** Builds the paper and design buttons; onChange runs after the user picks a new style. */
export function createStylePicker(onChange) {
	const previews = []
	for (const row of picker.querySelectorAll('[data-option]')) {
		const option = row.dataset.option
		for (const value of option === 'background' ? Object.keys(themes) : designs) {
			const button = document.createElement('button')
			button.type = 'button'
			button.dataset.value = value
			button.setAttribute('aria-label', value)
			button.title = value[0].toUpperCase() + value.slice(1)
			if (option === 'background') button.style.setProperty('--swatch', themes[value].bg)
			else {
				const preview = document.createElement('canvas')
				preview.width = 128
				preview.height = Math.round(128 / (WIDTH / HEIGHT))
				preview.getContext('2d').scale(preview.width / WIDTH, preview.height / HEIGHT)
				previews.push([preview, value])
				button.append(preview)
			}
			button.addEventListener('mouseenter', () => toggleHoverCursor(true))
			button.addEventListener('mouseleave', () => toggleHoverCursor(false))
			row.append(button)
		}
	}

	const sync = () => {
		for (const button of picker.querySelectorAll('button'))
			button.setAttribute(
				'aria-pressed',
				style[button.parentElement.dataset.option] === button.dataset.value,
			)
		// Previews show each design on the current paper colour.
		const { ink } = themes[style.background]
		for (const [preview, design] of previews) {
			const previewContext = preview.getContext('2d')
			drawBackground(previewContext, { background: style.background, design }, 468, 3)
			// Two strokes standing in for the message, sitting on the ruled lines.
			previewContext.fillStyle = `rgb(${ink})`
			previewContext.globalAlpha = 0.55
			previewContext.fillRect(WIDTH * 0.27, 436, WIDTH * 0.46, 34)
			previewContext.fillRect(WIDTH * 0.35, 500, WIDTH * 0.3, 34)
			previewContext.globalAlpha = 1
		}
	}
	sync()

	// Keep focus in the textarea/input so typing (and the mobile keyboard) carries on after a pick.
	picker.addEventListener('mousedown', (event) => event.preventDefault())
	picker.addEventListener('click', (event) => {
		const button = event.target.closest('button')
		const option = button?.parentElement.dataset.option
		if (!button || style[option] === button.dataset.value) return
		Object.assign(previousStyle, style)
		style[option] = button.dataset.value
		sync()
		onChange()
		gsap.fromTo(
			reveal,
			{ progress: 0 },
			{ progress: 1, duration: 0.9, ease: 'power2.inOut', onUpdate: render },
		)
	})

	// Card shown inside the envelope before the text appears.
	drawBackground(context, style, HEIGHT / 2)
}

export function showLetterText() {
	textVisible = true
	render()
	caretBlink = setInterval(() => {
		caretOn = !caretOn
		render()
	}, 500)
}

/** @param {'message' | 'author' | null} field Which field shows the blinking caret; null stops it. */
export function setCaret(field) {
	caret = field
	if (!field) clearInterval(caretBlink)
	render()
}

// The edit* functions run inside the click so focus() still opens mobile keyboards.
export function editMessage() {
	messageField.style.display = 'block'
	messageField.value = ''
	messageField.focus()
	flyAway(fadingMessage, letter.message)
	letter.message = ''
	picker.hidden = false
	gsap.fromTo(
		picker,
		{ autoAlpha: 0, y: -16 },
		{ autoAlpha: 1, y: 0, duration: 0.6, ease: 'power3.out' },
	)
	gsap.fromTo(
		picker.querySelectorAll('button'),
		{ autoAlpha: 0, y: 10 },
		{ autoAlpha: 1, y: 0, duration: 0.5, stagger: 0.04, delay: 0.15, ease: 'back.out(2)' },
	)
}

export function editAuthor() {
	messageField.style.display = ''
	authorField.style.display = 'block'
	authorField.value = ''
	authorField.focus()
	flyAway(fadingAuthor, letter.author)
	letter.author = ''
}

export function closeEditor() {
	authorField.style.display = ''
	gsap.to(picker, { autoAlpha: 0, y: -16, onComplete: () => (picker.hidden = true) })
}

/** Screen band, in CSS px, left to the card between the style picker and the buttons. */
export function cardBand() {
	// Measured even while hidden, so the card does not jump when the picker shows.
	const { hidden } = picker
	picker.hidden = false
	const top = picker.offsetTop + picker.offsetHeight
	picker.hidden = hidden
	const bottom = document.querySelector('.buttons-container').getBoundingClientRect().top
	return { top: top + 16, bottom: bottom - 16 }
}

// Falls back to the long link when the server cannot store the letter (vite dev, rate limit, outage).
export async function letterUrl() {
	const packed = packLetter({ ...style, ...letter })
	const response = await fetch('/api/letter', { method: 'POST', body: packed }).catch(() => null)
	if (response?.status === 201) return `${location.origin}/${await response.text()}`
	return `${location.origin}/?l=${packed}`
}

function decodeParam(text) {
	try {
		const base64 = text.replace(/ /g, '+').replace(/-/g, '+').replace(/_/g, '/')
		const bytes = Uint8Array.from(
			atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')),
			(char) => char.charCodeAt(0),
		)
		return new TextDecoder().decode(bytes)
	} catch {
		return ''
	}
}

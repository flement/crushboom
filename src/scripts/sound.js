const SOURCES = {
	open: 'open',
	heartbeat: 'heartbeat',
	shatter: 'heart-shatter',
	paper: 'paper-rustle',
	page: 'page-slide',
	whoosh: 'whoosh',
	click: 'ui-tap',
	key: 'key',
	success: 'success-chime',
	successDing: 'success-ding',
}

const VOLUMES = {
	open: 0.55,
	heartbeat: 0.45,
	shatter: 0.5,
	paper: 0.6,
	page: 0.5,
	whoosh: 0.5,
	click: 0.28,
	key: 0.18,
	success: 0.35,
	successDing: 0.3,
}

// Big moments pull the music down for a breath so they read clearly.
const DUCKS = { shatter: 0.45, success: 0.55 }

const SFX_VOLUME = 0.6
const MUSIC_VOLUME = 0.35
// music-loop.mp3 is the 98 s loop followed by its first 2 s, so looping 1 s → 99 s stays
// seamless whatever silence the browser's MP3 decoder adds at the head.
const MUSIC_LOOP = [1, 99]
// Quiet bar right after a phrase ends, so the fade-in does not open mid-swell.
const MUSIC_START = 40.1
const MUSIC_FADE_IN = 5

let context = null
let output = null
let sfx = null
let music = null
let duck = null
let enabled = true
let musicStarted = false
let musicBuffer = null
const buffers = {}

function ensureContext() {
	if (context) return
	const AudioContext = window.AudioContext || window.webkitAudioContext
	if (!AudioContext) return

	// iOS mutes Web Audio with the silent switch unless the page asks for playback.
	if (navigator.audioSession) navigator.audioSession.type = 'playback'

	context = new AudioContext()
	output = context.createGain()
	output.gain.value = enabled ? 1 : 0
	output.connect(context.destination)

	sfx = context.createGain()
	sfx.gain.value = SFX_VOLUME
	// Layered effects can overlap; keep their peaks in check.
	const compressor = context.createDynamicsCompressor()
	compressor.threshold.value = -12
	compressor.knee.value = 12
	compressor.ratio.value = 6
	compressor.attack.value = 0.003
	compressor.release.value = 0.25
	sfx.connect(compressor)
	compressor.connect(output)

	music = context.createGain()
	music.gain.value = 0
	duck = context.createGain()
	music.connect(duck)
	duck.connect(output)
}

function fetchBuffer(url) {
	return fetch(url)
		.then((response) => {
			if (!response.ok) throw new Error(`${response.status} ${response.statusText}`)
			return response.arrayBuffer()
		})
		.then((data) => context.decodeAudioData(data))
}

function load() {
	if (!context) return

	Object.entries(SOURCES).forEach(([name, file]) => {
		fetchBuffer(`/audio/sfx/${file}.mp3`)
			.then((buffer) => (buffers[name] = buffer))
			.catch((error) => console.warn(`Sound "${name}" not loaded`, error))
	})
	musicBuffer = fetchBuffer('/audio/music-loop.mp3')
	musicBuffer.catch((error) => console.warn('Music not loaded', error))
}

function unlock() {
	ensureContext()
	if (context?.state === 'suspended') context.resume()
	removeEventListener('pointerdown', unlock)
	removeEventListener('keydown', unlock)
}

/**
 * Plays a one-shot sound effect, or the slice of it from offset for duration seconds.
 * @param {keyof typeof VOLUMES} name
 * @param {{volume?: number, rate?: number, delay?: number, offset?: number, duration?: number}} options
 */
export function play(name, { volume, rate = 1, delay = 0, offset = 0, duration } = {}) {
	if (!enabled || !context || !buffers[name]) return
	if (context.state === 'suspended') context.resume()

	const source = context.createBufferSource()
	source.buffer = buffers[name]
	source.playbackRate.value = rate

	const gain = context.createGain()
	gain.gain.value = volume ?? VOLUMES[name] ?? 0.5

	const start = context.currentTime + delay
	source.connect(gain)
	gain.connect(sfx)
	source.start(start, offset)
	if (duration) {
		// Fade the cut instead of clicking.
		gain.gain.setTargetAtTime(0, start + duration - 0.06, 0.02)
		source.stop(start + duration + 0.1)
	}
	source.onended = () => {
		source.disconnect()
		gain.disconnect()
	}

	if (DUCKS[name]) {
		duck.gain.setTargetAtTime(DUCKS[name], start, 0.08)
		duck.gain.setTargetAtTime(1, start + 1.2, 0.8)
	}
}

/**
 * Soft synthesized bell, tuned to the music's A minor.
 * @param {number} frequency Hz
 */
export function chime(frequency, { volume = 0.1, delay = 0, decay = 2.2 } = {}) {
	if (!enabled || !context) return
	const start = context.currentTime + delay
	const gain = context.createGain()
	gain.gain.setValueAtTime(0, start)
	gain.gain.linearRampToValueAtTime(volume, start + 0.008)
	gain.gain.exponentialRampToValueAtTime(0.0001, start + decay)
	gain.connect(sfx)
	// Inharmonic partials make it a bell rather than an organ tone.
	for (const [ratio, level] of [
		[1, 1],
		[2.76, 0.28],
		[5.4, 0.08],
	]) {
		const oscillator = context.createOscillator()
		oscillator.frequency.value = frequency * ratio
		const partial = context.createGain()
		partial.gain.value = level
		oscillator.connect(partial)
		partial.connect(gain)
		oscillator.start(start)
		oscillator.stop(start + decay)
		oscillator.onended = () => partial.disconnect()
	}
	setTimeout(() => gain.disconnect(), (delay + decay + 0.1) * 1000)
}

/** Fades the waltz in once it is decoded; later calls do nothing. */
export function startMusic() {
	if (musicStarted || !enabled || !musicBuffer) return
	musicStarted = true
	musicBuffer.then((buffer) => {
		const source = context.createBufferSource()
		source.buffer = buffer
		source.loop = true
		;[source.loopStart, source.loopEnd] = MUSIC_LOOP
		source.connect(music)
		const now = context.currentTime
		// Squared curve: a linear amplitude ramp sounds like it jumps in at the start.
		const curve = Float32Array.from({ length: 64 }, (_, i) => MUSIC_VOLUME * (i / 63) ** 2)
		music.gain.setValueCurveAtTime(curve, now, MUSIC_FADE_IN)
		source.start(now, MUSIC_START)
	}, () => (musicStarted = false))
}

export function setSoundEnabled(value) {
	enabled = value
	if (!output) return
	if (value && context.state === 'suspended') context.resume()
	output.gain.setTargetAtTime(value ? 1 : 0, context.currentTime, 0.1)
}

export function isSoundEnabled() {
	return enabled
}

ensureContext()
load()
addEventListener('pointerdown', unlock)
addEventListener('keydown', unlock)
// Mobile browsers keep Web Audio running in the background after an app switch.
document.addEventListener('visibilitychange', () => {
	if (!context) return
	;(document.hidden ? context.suspend() : context.resume()).catch(() => {})
})

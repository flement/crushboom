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

const MASTER_VOLUME = 0.6

let context = null
let master = null
let enabled = true
const buffers = {}

function ensureContext() {
	if (context) return
	const AudioContext = window.AudioContext || window.webkitAudioContext
	if (!AudioContext) return

	context = new AudioContext()
	master = context.createGain()
	master.gain.value = enabled ? MASTER_VOLUME : 0

	// Layered effects can overlap; keep their peaks in check.
	const compressor = context.createDynamicsCompressor()
	compressor.threshold.value = -12
	compressor.knee.value = 12
	compressor.ratio.value = 6
	compressor.attack.value = 0.003
	compressor.release.value = 0.25

	master.connect(compressor)
	compressor.connect(context.destination)
}

function load() {
	if (!context) return

	Object.entries(SOURCES).forEach(([name, file]) => {
		fetch(`/audio/sfx/${file}.mp3`)
			.then((response) => {
				if (!response.ok) throw new Error(`${response.status} ${response.statusText}`)
				return response.arrayBuffer()
			})
			.then((data) => context.decodeAudioData(data))
			.then((buffer) => {
				buffers[name] = buffer
			})
			.catch((error) => console.warn(`Sound "${name}" not loaded`, error))
	})
}

function unlock() {
	ensureContext()
	if (context?.state === 'suspended') context.resume()
	removeEventListener('pointerdown', unlock)
	removeEventListener('keydown', unlock)
}

/**
 * Plays a one-shot sound effect.
 * @param {keyof typeof VOLUMES} name
 * @param {{volume?: number, rate?: number, delay?: number}} options
 */
export function play(name, { volume, rate = 1, delay = 0 } = {}) {
	if (!enabled || !context || !buffers[name]) return
	if (context.state === 'suspended') context.resume()

	const source = context.createBufferSource()
	source.buffer = buffers[name]
	source.playbackRate.value = rate

	const gain = context.createGain()
	gain.gain.value = volume ?? VOLUMES[name] ?? 0.5

	source.connect(gain)
	gain.connect(master)
	source.start(context.currentTime + delay)
	source.onended = () => {
		source.disconnect()
		gain.disconnect()
	}
}

export function setSoundEnabled(value) {
	enabled = value
	if (!master) return
	master.gain.setTargetAtTime(value ? MASTER_VOLUME : 0, context.currentTime, 0.03)
}

export function isSoundEnabled() {
	return enabled
}

ensureContext()
load()
addEventListener('pointerdown', unlock)
addEventListener('keydown', unlock)

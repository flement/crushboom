import satori from 'satori'
import { Resvg } from '@resvg/resvg-js'
import { buildCard } from './card.js'
import { unpackLetter } from '../src/scripts/link.js'

let fontsPromise

function originFrom(req) {
	const proto = req.headers['x-forwarded-proto'] || 'https'
	const host = req.headers['x-forwarded-host'] || req.headers.host
	return `${proto}://${host}`
}

function loadFonts(origin) {
	if (!fontsPromise) {
		fontsPromise = Promise.all(
			['/fonts/PPPangaia-Medium.otf', '/fonts/PPPangaia-MediumItalic.otf'].map((path) =>
				fetch(origin + path).then((response) => {
					if (!response.ok) throw new Error(`Could not load ${path}: ${response.status}`)
					return response.arrayBuffer()
				}),
			),
		)
			.then(([normal, italic]) => [
				{ name: 'Pangaia', data: normal, weight: 400, style: 'normal' },
				{ name: 'Pangaia', data: italic, weight: 400, style: 'italic' },
			])
			.catch((error) => {
				fontsPromise = null
				throw error
			})
	}
	return fontsPromise
}

function decode(value) {
	if (!value || value.length > 4096) return ''
	try {
		let base64 = value.replace(/ /g, '+').replace(/-/g, '+').replace(/_/g, '/')
		base64 = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
		if (!/^[A-Za-z0-9+/=]*$/.test(base64)) return ''
		return Buffer.from(base64, 'base64').toString('utf8')
	} catch {
		return ''
	}
}

const clamp = (value, length) =>
	[...value.replace(/[\u0000-\u001F\u007F]/g, '')].slice(0, length).join('')

export default async function handler(req, res) {
	try {
		const url = new URL(req.url, originFrom(req))
		const author = clamp(
			unpackLetter(url.searchParams.get('l'))?.author ?? decode(url.searchParams.get('a')),
			50,
		)
		const fonts = await loadFonts(originFrom(req))

		const svg = await satori(buildCard({ author }), {
			width: 1200,
			height: 630,
			fonts,
		})
		const png = new Resvg(svg).render().asPng()

		res.setHeader('Content-Type', 'image/png')
		res.setHeader(
			'Cache-Control',
			'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
		)
		res.status(200).send(png)
	} catch (error) {
		console.error(error)
		res.status(500).send('Could not render the image')
	}
}

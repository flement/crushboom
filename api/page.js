import { unpackLetter } from '../src/scripts/link.js'

export const config = { runtime: 'edge' }

const escapeHtml = (value) =>
	value.replace(
		/[&<>"']/g,
		(char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char],
	)

function decode(value) {
	if (!value || value.length > 4096) return ''
	try {
		let base64 = value.replace(/ /g, '+').replace(/-/g, '+').replace(/_/g, '/')
		base64 = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
		if (!/^[A-Za-z0-9+/=]*$/.test(base64)) return ''
		const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
		return new TextDecoder().decode(bytes)
	} catch {
		return ''
	}
}

const clamp = (value, length) =>
	[...value.replace(/[\u0000-\u001F\u007F]/g, '')].slice(0, length).join('')

function setMeta(html, attr, key, value) {
	return html.replace(
		new RegExp(`<meta ${attr}="${key}" content="[^"]*" />`),
		`<meta ${attr}="${key}" content="${escapeHtml(value)}" />`,
	)
}

// packed: a letter stored under a short link, in the ?l= format.
export default async function handler(request, packed = undefined) {
	const url = new URL(request.url)
	const letter = unpackLetter(packed ?? url.searchParams.get('l'))
	if (!letter && !url.searchParams.has('m') && !url.searchParams.has('a')) {
		return new Response('Not found', { status: 404 })
	}

	const author = clamp(letter ? letter.author : decode(url.searchParams.get('a')), 50)

	const origin = url.origin
	const pageUrl = `${origin}${url.pathname}${url.search}`
	const imageUrl = `${origin}/api/og${packed ? `?${new URLSearchParams({ l: packed })}` : url.search}`

	const title = author
		? `A love letter from ${author} - Crushboom`
		: 'Someone sent you a love letter - Crushboom'
	const ogTitle = author ? `A love letter from ${author}` : 'Someone sent you a love letter'
	const description = 'Open the link to read the love letter.'

	const shell = await fetch(new URL('/index.html', origin))
	if (!shell.ok) return new Response('Could not load the page', { status: 502 })
	let html = await shell.text()

	html = html.replace(/<title>.*?<\/title>/, `<title>${escapeHtml(title)}</title>`)
	html = setMeta(html, 'name', 'description', description)
	html = setMeta(html, 'property', 'og:title', ogTitle)
	html = setMeta(html, 'property', 'og:description', description)
	html = setMeta(html, 'property', 'og:url', pageUrl)
	html = setMeta(html, 'property', 'og:image', imageUrl)
	html = setMeta(html, 'property', 'og:image:alt', ogTitle)
	html = setMeta(html, 'name', 'twitter:title', ogTitle)
	html = setMeta(html, 'name', 'twitter:description', description)
	html = setMeta(html, 'name', 'twitter:image', imageUrl)
	if (packed)
		html = html.replace(
			'</head>',
			`<meta name="letter" content="${escapeHtml(packed)}" />\n</head>`,
		)

	return new Response(html, {
		headers: {
			'Content-Type': 'text/html; charset=utf-8',
			'Cache-Control': 'public, max-age=0, s-maxage=300, stale-while-revalidate=86400',
		},
	})
}

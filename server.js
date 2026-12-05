import { createServer } from 'node:http'
import { createReadStream } from 'node:fs'
import { readFile, readdir, stat } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { promisify } from 'node:util'
import { brotliCompress, constants } from 'node:zlib'
import letter, { findLetter, isLetterId } from './api/letter.js'
import og from './api/og.js'
import page from './api/page.js'

const root = join(import.meta.dirname, 'dist')
const port = Number(process.env.PORT) || 3000
const brotli = promisify(brotliCompress)

const types = {
	'.html': 'text/html; charset=utf-8',
	'.js': 'text/javascript',
	'.css': 'text/css',
	'.json': 'application/json',
	'.svg': 'image/svg+xml',
	'.png': 'image/png',
	'.jpg': 'image/jpeg',
	'.webp': 'image/webp',
	'.ktx2': 'image/ktx2',
	'.glb': 'model/gltf-binary',
	'.mp3': 'audio/mpeg',
	'.otf': 'font/otf',
	'.woff2': 'font/woff2',
	'.wasm': 'application/wasm',
	'.xml': 'application/xml',
	'.txt': 'text/plain',
}

const originOf = (req) =>
	`${req.headers['x-forwarded-proto'] || 'http'}://${req.headers['x-forwarded-host'] || req.headers.host}`

const compressible = new Set(['.html', '.js', '.css', '.json', '.svg', '.glb', '.hdr', '.exr', '.xml', '.txt'])
// Lets models and textures outside /assets/ revalidate with a 304 instead of downloading again.
const etagOf = (info) => `W/"${info.size}-${Math.round(info.mtimeMs)}"`
// Each file version is compressed once, keyed by its ETag so a rebuild under a running server never
// pairs a new ETag with an old body. Brotli 11 takes seconds on the bundle, hence the warm-up at boot.
const compressed = new Map()
const compress = (file, etag) => {
	const key = `${file} ${etag}`
	if (!compressed.has(key))
		compressed.set(
			key,
			readFile(file).then((data) => brotli(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } })),
		)
	return compressed.get(key)
}
readdir(root, { recursive: true })
	.then((names) =>
		names
			.filter((name) => compressible.has(extname(name)))
			.forEach((name) => stat(join(root, name)).then((info) => compress(join(root, name), etagOf(info)))),
	)
	.catch(() => {})

async function serveFile(req, res, pathname) {
	const file = normalize(join(root, decodeURIComponent(pathname)))
	if (!file.startsWith(root)) return false
	const info = await stat(file).catch(() => null)
	if (!info?.isFile()) return false
	const etag = etagOf(info)
	const headers = {
		'Content-Type': types[extname(file)] || 'application/octet-stream',
		'Cache-Control': pathname.startsWith('/assets/')
			? 'public, max-age=31536000, immutable'
			: 'public, max-age=0, must-revalidate',
		ETag: etag,
		Vary: 'Accept-Encoding',
	}
	if (req.headers['if-none-match'] === etag) {
		res.writeHead(304, headers).end()
		return true
	}
	if (compressible.has(extname(file)) && /\bbr\b/.test(req.headers['accept-encoding'] ?? '')) {
		const body = await compress(file, etag)
		res.writeHead(200, { ...headers, 'Content-Encoding': 'br', 'Content-Length': body.length })
		res.end(req.method === 'HEAD' ? undefined : body)
		return true
	}
	res.writeHead(200, { ...headers, 'Content-Length': info.size })
	if (req.method === 'HEAD') res.end()
	else createReadStream(file).pipe(res)
	return true
}

// Adapts the Vercel-style handlers in api/ to node:http.
createServer(async (req, res) => {
	try {
		const url = new URL(req.url, originOf(req))

		if (url.pathname === '/api/og') {
			res.status = (code) => ((res.statusCode = code), res)
			res.send = (body) => res.end(body)
			return await og(req, res)
		}

		if (url.pathname === '/api/letter') return await letter(req, res)

		const sendPage = async (packed) => {
			const response = await page(new Request(url), packed)
			res.writeHead(response.status, Object.fromEntries(response.headers))
			res.end(Buffer.from(await response.arrayBuffer()))
		}

		if (url.pathname === '/' && ['l', 'm', 'a'].some((key) => url.searchParams.has(key))) {
			return await sendPage()
		}

		const pathname = url.pathname.endsWith('/') ? `${url.pathname}index.html` : url.pathname
		if (await serveFile(req, res, pathname)) return
		const packed = isLetterId(url.pathname.slice(1)) && findLetter(url.pathname.slice(1))
		if (packed) return await sendPage(packed)
		res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found')
	} catch (error) {
		console.error(error)
		if (!res.headersSent) res.writeHead(500)
		res.end()
	}
}).listen(port, () => console.log(`Listening on ${port}`))

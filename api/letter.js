import { randomBytes } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { unpackLetter } from '../src/scripts/link.js'

const RETENTION_MS = 183 * 24 * 60 * 60 * 1000
const MAX_PER_MINUTE = 30

// DATA_DIR must be a persistent volume in production, or every redeploy wipes the letters.
const dir = process.env.DATA_DIR || join(import.meta.dirname, '../data')
mkdirSync(dir, { recursive: true })
const db = new DatabaseSync(join(dir, 'letters.db'))
db.exec(
	'CREATE TABLE IF NOT EXISTS letters (id TEXT PRIMARY KEY, packed TEXT NOT NULL, created INTEGER NOT NULL)',
)
db.exec('CREATE INDEX IF NOT EXISTS letters_created ON letters (created)')
const insert = db.prepare('INSERT INTO letters (id, packed, created) VALUES (?, ?, ?)')
const select = db.prepare('SELECT packed FROM letters WHERE id = ? AND created > ?')
const purge = db.prepare('DELETE FROM letters WHERE created < ?')

const sentBy = new Map()
const cleanUp = () => {
	sentBy.clear()
	purge.run(Date.now() - RETENTION_MS)
}
cleanUp()
setInterval(cleanUp, 60 * 1000).unref()

export const isLetterId = (value) => /^[\w-]{8}$/.test(value)

export const findLetter = (id) => select.get(id, Date.now() - RETENTION_MS)?.packed

// POST /api/letter with the ?l= value as body, answers the short id.
export default async function handler(req, res) {
	const ip = req.headers['x-forwarded-for']?.split(',')[0].trim() || req.socket.remoteAddress
	const count = (sentBy.get(ip) ?? 0) + 1
	sentBy.set(ip, count)
	if (req.method !== 'POST') return res.writeHead(405).end()
	if (count > MAX_PER_MINUTE) return res.writeHead(429).end()

	let packed = ''
	for await (const chunk of req) {
		packed += chunk
		if (packed.length > 4096) return res.writeHead(413).end()
	}
	if (!unpackLetter(packed)) return res.writeHead(400).end()

	const id = randomBytes(6).toString('base64url')
	insert.run(id, packed, Date.now())
	res.writeHead(201, { 'Content-Type': 'text/plain' }).end(id)
}

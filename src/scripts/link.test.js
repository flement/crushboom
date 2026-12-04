import assert from 'node:assert/strict'
import { packLetter, unpackLetter } from './link.js'

const letter = {
	background: 'pink',
	design: 'hearts',
	author: 'Léa',
	message: 'Je pense à toi tous les jours.\nVeux-tu sortir avec moi ce week-end ?',
}
assert.deepEqual(unpackLetter(packLetter(letter)), letter)
// Links already sent must keep decoding: this fails if the dictionary or format changes.
assert.deepEqual(unpackLetter('A6uDivgcXpnIBbQFnDpgiQPoQVAlACk2i_W4iErMAA'), letter)
assert.equal(unpackLetter('not a link!'), null)
assert.equal(unpackLetter(null), null)

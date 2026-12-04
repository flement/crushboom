import gsap from 'gsap'
import Experience from 'core/Experience.js'
import createCursor from './scripts/cursor.js'
import {
	closeEditor,
	createStylePicker,
	editAuthor,
	editMessage,
	letterUrl,
	setCaret,
	showLetterText,
} from './scripts/letter.js'
import { chime, play, startMusic } from './scripts/sound.js'
import { playIntro } from './scripts/title.js'
import createUi, {
	ask,
	chooseSound,
	hideLoader,
	setGlow,
	setShatterProgress,
	shareLink,
	showFinish,
	showShatterHint,
} from './scripts/ui.js'

main()

// The whole visit, in order.
async function main() {
	const Debug = location.hash === '#debug' ? (await import('core/Debug.js')).default : undefined
	const experience = new Experience(document.querySelector('canvas#webgl'), Debug)
	const { world } = experience

	createCursor()
	createUi()
	setGlow(0)

	// iOS only grants the gyroscope inside a tap, and the start screen is the first one.
	for (const button of document.querySelectorAll('.start-screen button'))
		button.addEventListener('click', () => experience.gimbal.enable().catch(() => {}))

	await world.ready
	const { heart, paper, text } = world
	createStylePicker(() => paper.tint())
	hideLoader()

	await chooseSound()
	playIntro().then(() => {
		gsap.delayedCall(1, () => (world.physics.enabled = true))
		gsap.delayedCall(1, () => heart.followPointer())
	})

	await ask(null, {
		onClick: () => {
			startMusic()
			play('open')
		},
	})
	text.swap('Shatter the Heart to uncover a Mystery..', ['shatter'])
	gsap.delayedCall(2.1, showShatterHint)
	await heart.breakOnTaps((taps) => {
		setShatterProgress(taps)
		setGlow(taps)
	})

	await paper.open()
	showLetterText()
	chime(880)
	chime(1318.5, { delay: 0.12, volume: 0.06 })
	await ask('Write a message !', { onClick: editMessage })
	setCaret('message')
	await ask('Sign !', { delay: 1, onClick: editAuthor })
	setCaret('author')
	await ask('Fold it with love', { delay: 1, onClick: closeEditor })
	setCaret(null)

	text.swap('Now, send it to your... crush !', ['crush'], 0.8)
	const link = letterUrl()
	await paper.fold()
	const url = await link
	const how = await shareLink(url)
	world.sky.show(paper.card, await paper.fly())
	text.swap("Somewhere out there, it's finding its way.", ['way'])
	play('success')
	showFinish(how, url)
}

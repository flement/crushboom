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
import { play } from './scripts/sound.js'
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
	startMusic,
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

	const permissionButton = document.querySelector('.permission')
	permissionButton.addEventListener('click', () => {
		experience.gimbal.enable().catch(console.warn)
		document.querySelector('.permission-container').remove()
	})

	await world.ready
	const { heart, paper, text } = world
	createStylePicker(() => paper.tint())
	hideLoader()

	await chooseSound()
	playIntro().then(() => {
		gsap.delayedCall(1, () => (world.physics.enabled = true))
		gsap.delayedCall(1, () => heart.followPointer())
	})

	await ask(null, { onClick: startMusic })
	text.swap('Shatter the Heart to uncover a Mystery..', ['shatter'])
	play('open')
	gsap.delayedCall(2.1, showShatterHint)
	await heart.breakOnTaps((taps) => {
		setShatterProgress(taps)
		setGlow(taps)
	})

	await paper.open()
	showLetterText()
	await ask('Write a message !', { onClick: editMessage })
	setCaret('message')
	await ask('Sign !', { delay: 1, onClick: editAuthor })
	setCaret('author')
	await ask('Fold it with love', { delay: 1, onClick: closeEditor })
	setCaret(null)

	text.swap('Now, send it to your... crush !', ['crush'], 0.8)
	await paper.fold()
	const url = letterUrl()
	const how = await shareLink(url)
	world.sky.show(paper.card, await paper.fly())
	text.swap("Somewhere out there, it's finding its way.", ['way'])
	play('success')
	showFinish(how, url)
}

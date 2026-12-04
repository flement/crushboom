const DEFAULT_MESSAGE = "Love isn't something you find, it's something that finds you."

const HEART_PATH =
	'M15.6364 26.9974C-0.535457 20.604 0.709671 9.78597 0.709671 8.61774C0.709671 7.44857 1.17734 0.121796 7.80261 0.121796C11.5122 0.121796 14.1146 1.92906 15.6364 3.64624C17.1582 1.92906 19.7605 0.121796 23.4701 0.121796C30.0954 0.121796 30.5631 7.44857 30.5631 8.61774C30.5631 9.78597 31.8082 20.604 15.6364 26.9974Z'

const heart = (size, color = '#F10000') =>
	`data:image/svg+xml;base64,${Buffer.from(
		`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32"><path fill="${color}" d="${HEART_PATH}"/></svg>`,
	).toString('base64')}`

const heartImage = (size, opacity = 1) => ({
	type: 'img',
	props: {
		src: heart(size),
		width: size,
		height: size,
		style: { opacity },
	},
})

const fontSize = (message) => {
	if (message.length <= 80) return 62
	if (message.length <= 140) return 52
	if (message.length <= 220) return 44
	return 36
}

export function buildCard({ message = '', author = '' }) {
	// Pangaia has no emoji glyphs, so they would render as black boxes.
	message = message
		.replace(/[\u{10000}-\u{10FFFF}\u200D\uFE0F\uFFFD]/gu, '')
		.replace(/\s+/g, ' ')
		.trim()
	author = author
		.replace(/[\u{10000}-\u{10FFFF}\u200D\uFE0F\uFFFD]/gu, '')
		.replace(/\s+/g, ' ')
		.trim()
	const hasMessage = message.length > 0
	const displayMessage = hasMessage ? message : DEFAULT_MESSAGE

	return {
		type: 'div',
		props: {
			style: {
				width: '1200px',
				height: '630px',
				display: 'flex',
				flexDirection: 'column',
				justifyContent: 'center',
				alignItems: 'center',
				padding: '54px 80px 44px',
				boxSizing: 'border-box',
				position: 'relative',
				overflow: 'hidden',
				background: 'linear-gradient(140deg, #FFF6F1 0%, #FFE3DD 48%, #F7C9C3 100%)',
				fontFamily: 'Pangaia',
				color: '#1D1D1D',
			},
			children: [
				{
					type: 'img',
					props: {
						src: heart(440),
						width: 440,
						height: 440,
						style: {
							position: 'absolute',
							right: '-70px',
							bottom: '-90px',
							opacity: 0.07,
							transform: 'rotate(-12deg)',
						},
					},
				},
				{
					type: 'div',
					props: {
						style: {
							display: 'flex',
							alignItems: 'center',
							gap: '14px',
							position: 'absolute',
							top: '54px',
							left: '80px',
						},
						children: [
							heartImage(32),
							{
								type: 'div',
								props: {
									style: { display: 'flex', fontSize: '30px', letterSpacing: '-0.5px' },
									children: 'Crushboom',
								},
							},
						],
					},
				},
				{
					type: 'div',
					props: {
						style: {
							display: 'flex',
							flexDirection: 'column',
							alignItems: 'center',
							justifyContent: 'center',
							textAlign: 'center',
						},
						children: [
							{
								type: 'div',
								props: {
									style: {
										display: 'flex',
										fontSize: '18px',
										letterSpacing: '5px',
										textTransform: 'uppercase',
										color: '#F10000',
										marginBottom: '26px',
									},
									children: hasMessage ? 'A message for you' : 'A love letter',
								},
							},
							{
								type: 'div',
								props: {
									style: {
										display: 'flex',
										maxWidth: '960px',
										fontSize: `${fontSize(displayMessage)}px`,
										lineHeight: 1.12,
										fontStyle: 'italic',
									},
									children: displayMessage,
								},
							},
							{
								type: 'div',
								props: {
									style: {
										display: 'flex',
										marginTop: '34px',
										fontSize: '26px',
										color: 'rgba(29, 29, 29, 0.55)',
									},
									children: author
										? `from ${author}`
										: hasMessage
											? 'from someone who likes you'
											: 'Write a love letter to your crush',
								},
							},
						],
					},
				},
				{
					type: 'div',
					props: {
						style: {
							display: 'flex',
							alignItems: 'center',
							gap: '8px',
							position: 'absolute',
							bottom: '44px',
							left: '50%',
							transform: 'translateX(-50%)',
						},
						children: [heartImage(16), heartImage(22), heartImage(28)],
					},
				},
			],
		},
	}
}

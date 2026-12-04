const HEART_PATH =
	'M15.6364 26.9974C-0.535457 20.604 0.709671 9.78597 0.709671 8.61774C0.709671 7.44857 1.17734 0.121796 7.80261 0.121796C11.5122 0.121796 14.1146 1.92906 15.6364 3.64624C17.1582 1.92906 19.7605 0.121796 23.4701 0.121796C30.0954 0.121796 30.5631 7.44857 30.5631 8.61774C30.5631 9.78597 31.8082 20.604 15.6364 26.9974Z'

const heart = (size, style) => ({
	type: 'img',
	props: {
		src: `data:image/svg+xml;base64,${Buffer.from(
			`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32"><path fill="#FFFFFF" d="${HEART_PATH}"/></svg>`,
		).toString('base64')}`,
		width: size,
		height: size,
		style,
	},
})

const nameSize = (name) => {
	if (name.length <= 12) return 128
	if (name.length <= 24) return 96
	return 64
}

export function buildCard({ author = '' }) {
	// Pangaia has no emoji glyphs, so they would render as black boxes.
	author = author
		.replace(/[\u{10000}-\u{10FFFF}\u200D\uFE0F\uFFFD]/gu, '')
		.replace(/\s+/g, ' ')
		.trim()
	const name = author || 'Someone'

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
				position: 'relative',
				overflow: 'hidden',
				background: 'radial-gradient(circle at 50% 40%, #E01B28 0%, #C8101E 55%, #9E0B16 100%)',
				fontFamily: 'Pangaia',
				color: '#FFFFFF',
			},
			children: [
				heart(900, { position: 'absolute', top: '-120px', left: '150px', opacity: 0.06 }),
				heart(56, { marginBottom: '28px' }),
				{
					type: 'div',
					props: {
						style: {
							display: 'flex',
							maxWidth: '1040px',
							textAlign: 'center',
							fontSize: `${nameSize(name)}px`,
							fontStyle: 'italic',
							lineHeight: 1,
							letterSpacing: '-2px',
						},
						children: name,
					},
				},
				{
					type: 'div',
					props: {
						style: {
							display: 'flex',
							marginTop: '26px',
							fontSize: '22px',
							letterSpacing: '6px',
							textTransform: 'uppercase',
							color: '#FFC4CA',
						},
						children: 'sent you a love letter',
					},
				},
				{
					type: 'div',
					props: {
						style: {
							display: 'flex',
							position: 'absolute',
							bottom: '36px',
							fontSize: '22px',
							letterSpacing: '1px',
							color: 'rgba(255, 255, 255, 0.6)',
						},
						children: 'crushboom',
					},
				},
			],
		},
	}
}

import { deflateSync, inflateSync } from 'three/addons/libs/fflate.module.js'

// Deflate preset dictionary: phrases a love letter is likely to reuse, so even short messages
// shrink. Later text is cheaper to reference, so the most common phrases come last.
// Any edit to it breaks every link already shared.
const dictionary = new TextEncoder().encode(
	'the and that have for not with this but from they she will one all would there their what about which when make can like time just him know take people into year your good some could them see other than then now look only come its over think also back after use two how our work first well way even new want because any these give day most \n' +
		'que de je est pas le la les et un une il elle on nous vous ils mais pour dans avec qui sur ce cette tout fait plus bien comme mon ton son mes tes ses quand aussi alors encore toujours vraiment beaucoup trop très peu chose fois jour semaine vendredi samedi dimanche soir matin verre café ciné film resto envie besoin dire parler voir \n' +
		'Would you like to go out with me this weekend? Let me take you out for dinner tonight. ' +
		"I have a crush on you and I can't stop thinking about you since the first time I saw you. " +
		'You make me so happy, your smile and your eyes are the most beautiful thing in the world. ' +
		'You mean everything to me, my heart is yours forever and always. I miss you, sweetheart, darling, babe. ' +
		'Your secret admirer. With all my love, kisses, xoxo. I want to be with you. ' +
		"Will you be my Valentine? Happy Valentine's Day! I love you so much. " +
		'Veux-tu sortir avec moi ce week-end ? On se fait un dîner en tête-à-tête ce soir, un rendez-vous ? ' +
		"J'ai un crush sur toi, je n'arrête pas de penser à toi depuis la première fois que je t'ai vu. " +
		'Tu me rends tellement heureux, heureuse, ton sourire et tes yeux sont ce que tu as de plus beau. ' +
		"Tu es la plus belle, le plus beau, mon cœur t'appartient pour toujours. Tu me manques, mon chéri, ma chérie, mon bébé. " +
		'Ton admirateur secret, ton admiratrice secrète. Avec tout mon amour, gros bisous, je veux être avec toi. ' +
		"Veux-tu être ma Valentine ? Joyeuse Saint-Valentin ! Je t'aime tellement, mon amour. " +
		'\nwhite\ncream\npink\nred\nnight\nplain\nframe\nhearts\nlines\n',
)

// Letter as one compressed, URL-safe query value: "background\ndesign\nauthor\nmessage".
export function packLetter({ background, design, author, message }) {
	const bytes = deflateSync(
		new TextEncoder().encode([background, design, author, message].join('\n')),
		{
			level: 9,
			dictionary,
		},
	)
	return btoa(String.fromCharCode(...bytes))
		.replace(/\+/g, '-')
		.replace(/\//g, '_')
		.replace(/=+$/, '')
}

export function unpackLetter(value) {
	if (!value || value.length > 4096) return null
	try {
		const base64 = value.replace(/ /g, '+').replace(/-/g, '+').replace(/_/g, '/')
		const bytes = Uint8Array.from(
			atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')),
			(char) => char.charCodeAt(0),
		)
		const [background, design, author, ...message] = new TextDecoder()
			.decode(inflateSync(bytes, { dictionary }))
			.split('\n')
		return { background, design, author, message: message.join('\n') }
	} catch {
		return null
	}
}

/** A few words that can take the shape of any room: every word is a box of its own, and the letters stretch to fill it. */

import {AIR} from './air.js';

/** Facts about the font "Anybody", as shares of the font size: the height of a capital, and where a line of height 0 puts it. */
const CAPITAL = 0.675;
const BASELINE = 0.2775;
/** Air between two words and between two lines, as a share of the height of the capitals. */
const BETWEEN_WORDS = 0.33;
const BETWEEN_LINES = 0.15;
/** The same with commas hanging below a line, and with accents standing on one. */
const WITH_COMMAS = 0.26;
const WITH_ACCENTS = 0.38;
/** The font's own curve for its weights, 100 to 900. In between, letters change in a straight line. */
const CURVE = [0, 0.1434, 0.2353, 0.4191, 0.511, 0.603, 0.7316, 0.8787, 1];
/** Steps on the way from the lightest weight we use to the heaviest. */
const HEFTS = Array.from({length: 10}, (_, i) => 0.28 + 0.08 * i);
/** Seconds it takes to leave a room. */
const LEAVE = 0.14;
/** Letters may lean on their neighbours, but heavy ones need more room to stay letters. */
const narrowest = heft => 52 + 20 * heft ** 1.5;
const WIDEST = 150;

const weightOf = heft => {
	const i = Math.min(7, CURVE.findLastIndex(value => value <= heft));
	return 100 * (1 + i + (heft - CURVE[i]) / (CURVE[i + 1] - CURVE[i]));
};
const between = (a, b, share) => a + (b - a) * share;
/** From three values at the widths 50, 100 and 150. */
const atWidth = (three, width) => (width < 100 ? between(three[0], three[1], width / 50 - 1) : between(three[1], three[2], width / 50 - 2));

/** All ways to break some words into lines. For long texts only the most even way for each number of lines. */
export function breaks(lengths) {
	const count = lengths.length;
	if (count <= 6) {
		return Array.from({length: 2 ** (count - 1)}, (_, cuts) => {
			const lines = [[0, 1]];
			for (let i = 1; i < count; i++) {
				if (cuts & (1 << (i - 1))) { lines.push([i, i + 1]); } else { lines.at(-1)[1]++; }
			}
			return lines;
		});
	}
	const all = lengths.reduce((sum, value) => sum + value + 1, 0);
	return Array.from({length: Math.min(9, count)}, (_, i) => {
		const lines = [[0, 0]];
		let used = 0;
		lengths.forEach((length, at) => {
			if (used > 0 && used + (length + 1) / 2 > (all * lines.length) / (i + 1)) { lines.push([at, at]); }
			lines.at(-1)[1]++;
			used += length + 1;
		});
		return lines;
	});
}

export class Words {
	#known = new Map();
	#boxes = [];
	#heft = {now: 0, speed: 0, goal: 0};
	#text = '';
	#gap = BETWEEN_LINES;
	#way = null;
	#home = null;
	#leaving = null;

	/** @param {HTMLElement} home a positioned element as big as the picture */
	constructor(home) {
		this.home = home;
		this.ruler = home.appendChild(Object.assign(document.createElement('span'), {className: 'ruler'}));
	}

	/** Wait for this before the first word. */
	static load() { return document.fonts.load('900 100px Anybody', 'AZ'); }

	get text() { return this.#text; }

	/** Width of a word's ink for 100 pixels of font size, at the font's six masters. */
	#measure(word) {
		if (this.#known.has(word)) { return this.#known.get(word); }
		const {ruler} = this;
		ruler.textContent = word;
		const first = AIR[word[0]];
		const last = AIR[word.at(-1)];
		const masters = [100, 900].map((weight, heavy) => [50, 100, WIDEST].map((width, i) => {
			ruler.style.fontVariationSettings = `"wdth" ${width}, "wght" ${weight}`;
			const at = 2 * (3 * heavy + i);
			return Math.max(1, ruler.getBoundingClientRect().width - (first?.[at] ?? 0) - (last?.[at + 1] ?? 0));
		}));
		ruler.textContent = '';
		// Letters the font doesn't have come from another one, which can't stretch. Those get pulled wider like rubber.
		const rubber = Math.abs(masters[0][0] - masters[0][2]) < 1;
		const ink = rubber ?
			width => masters[1][1] * width / 100 :
			(width, heft) => between(atWidth(masters[0], width), atWidth(masters[1], width), heft);
		const known = {
			ink, rubber,
			air: (width, heft) => {
				if (!first) { return 0; }
				const [thin, black] = [0, 6].map(at => atWidth([first[at], first[at + 2], first[at + 4]], width));
				return between(thin, black, heft);
			},
			least: HEFTS.map(heft => ink(narrowest(heft), heft)),
			most: HEFTS.map(heft => ink(WIDEST, heft)),
		};
		this.#known.set(word, known);
		return known;
	}

	/** New words. They show up with the next `appear`. */
	set(text) {
		const clean = text.trim().replace(/\s+/g, ' ').toLocaleUpperCase();
		if (clean === this.#text) { return; }
		this.#text = clean;
		this.words = clean.split(' ').map(word => ({word, ...this.#measure(word)}));
		this.ways = breaks(this.words.map(({word}) => word.length)).map(lines => ({lines: lines.map(([from, to]) => {
			const parts = this.words.slice(from, to);
			const add = key => HEFTS.map((_, i) => parts.reduce((sum, part) => sum + part[key][i], 0));
			return {from, to, least: add('least'), most: add('most'), gaps: 100 * CAPITAL * BETWEEN_WORDS * (to - from - 1)};
		})}));
		this.#gap = /[\u00c0-\u017f\u0386-\u03cf\u0400-\u040f\u0419\u1e00-\u1eff]/i.test(text) ? WITH_ACCENTS : /[,;]/.test(text) ? WITH_COMMAS : BETWEEN_LINES;
		this.home.setAttribute('aria-label', text.trim());
	}

	/** The best way to fill a room of so many pixels, or null when the words can't. */
	#fill(width, height, least = 0, most = Infinity, ways = this.ways) {
		let best = null;
		for (const way of ways) {
			const count = way.lines.length;
			const capital = height / (count + this.#gap * (count - 1));
			if (capital < least || capital > most) { continue; }
			// The room a line has, per 100 pixels of font size.
			const room = 100 * width * CAPITAL / capital;
			let step = HEFTS.length - 1;
			for (const line of way.lines) {
				while (step >= 0 && line.least[step] + line.gaps > room) { step--; }
			}
			if (step < 0 || way.lines.some(line => line.most[step] + line.gaps < room)) { continue; }
			const suit = 0.7 + 0.3 * step / (HEFTS.length - 1);
			if (!best || suit > best.suit) { best = {way, capital, step, suit}; }
		}
		return best;
	}

	/**
	 * How well the words would fill each size of room, 0 to 1.
	 * @param {{cols: number, rows: number, wide: number, high: number, air: number}} grid `wide` and `high` are the pixels of
	 *   one square, `air` the pixels to keep free inside a room
	 */
	suits({cols, rows, wide, high, air}) {
		const out = new Float32Array(cols * rows);
		const [least, most] = [Math.max(18, 0.036 * rows * high), 0.36 * rows * high];
		for (let h = 1; h <= rows; h++) {
			for (let w = 1; w <= cols; w++) {
				out[(h - 1) * cols + w - 1] = this.#fill(w * wide - 2 * air, h * high - 2 * air, least, most)?.suit ?? 0;
			}
		}
		return out;
	}

	/** Where each word goes in a room, in pixels. */
	#places({x, y, w, h}, ways) {
		const {way, capital, step} = this.#fill(w, h, 0, Infinity, ways);
		this.#way = way;
		const heft = HEFTS[step];
		const size = capital / CAPITAL;
		const places = [];
		way.lines.forEach((line, i) => {
			const parts = this.words.slice(line.from, line.to);
			const room = 100 * w / size - line.gaps;
			let [low, high] = [40, WIDEST];
			for (let round = 0; round < 14; round++) {
				const middle = (low + high) / 2;
				if (parts.reduce((sum, part) => sum + part.ink(middle, heft), 0) > room) { high = middle; } else { low = middle; }
			}
			const top = y + i * capital * (1 + this.#gap);
			let left = x;
			parts.forEach((part, at) => {
				const wide = part.ink(low, heft) * size / 100;
				places[line.from + at] = {left, right: left + wide, top, bottom: top + capital};
				left += wide + capital * BETWEEN_WORDS;
			});
		});
		return {places, heft};
	}

	/** The words show up in a room: narrow and thin at first, then they breathe in. */
	appear(room, still = false) {
		for (const {span} of this.#boxes) { span.remove(); }
		this.#leaving = null;
		this.#home = room;
		const {places, heft} = this.#places(room);
		this.#heft = {now: still ? heft : 0.1, speed: 0, goal: heft};
		this.#boxes = places.map((goal, i) => {
			const {word} = this.words[i];
			const span = this.home.appendChild(Object.assign(document.createElement('span'), {className: 'word', textContent: word, ariaHidden: 'true'}));
			const now = still ? {...goal} : {...goal, right: goal.left + 0.3 * (goal.right - goal.left)};
			return {span, part: this.words[i], now, speed: {left: 0, right: 0, top: 0, bottom: 0}, goal, wait: still ? 0 : 0.035 * i};
		});
		this.tick(0);
	}

	/**
	 * The same words go to another room. Next door they glide over. Further away, or when the lines have to break in other
	 * places, they fold up and open again there, because nobody wants to see letters fly across a face.
	 */
	move(room, still = false) {
		if (still) { this.appear(room, true); return; }
		const from = this.#home;
		const shared = Math.max(0, Math.min(from.x + from.w, room.x + room.w) - Math.max(from.x, room.x)) *
			Math.max(0, Math.min(from.y + from.h, room.y + room.h) - Math.max(from.y, room.y));
		if (!this.#leaving && shared > 0.2 * Math.min(from.w * from.h, room.w * room.h) && this.#fill(room.w, room.h, 0, Infinity, [this.#way])) {
			const {places, heft} = this.#places(room, [this.#way]);
			this.#heft.goal = heft;
			this.#boxes.forEach((box, i) => { box.goal = places[i]; });
			this.#home = room;
			return;
		}
		this.#leaving = {room, left: this.#leaving?.left ?? LEAVE};
		this.#heft.goal = 0;
		for (const box of this.#boxes) { box.goal = {...box.now, right: box.now.left + 0.25 * (box.now.right - box.now.left)}; }
	}

	/** Somebody pulls the words along. */
	drag(dx, dy) {
		for (const {now, goal} of this.#boxes) {
			for (const box of [now, goal]) { box.left += dx; box.right += dx; box.top += dy; box.bottom += dy; }
		}
		this.#home = {...this.#home, x: this.#home.x + dx, y: this.#home.y + dy};
	}

	/** Around all words as they are right now. */
	get outline() {
		const boxes = this.boxes;
		return {left: Math.min(...boxes.map(box => box.left)), right: Math.max(...boxes.map(box => box.right)),
			top: Math.min(...boxes.map(box => box.top)), bottom: Math.max(...boxes.map(box => box.bottom))};
	}

	/** The boxes as they are right now, for drawings of what goes on. */
	get boxes() { return this.#boxes.map(({now, part, width = 100}) => ({...now, word: part.word, width})); }

	/** One step of the animation. The edge that goes first is the stronger one, so words stretch before they follow. */
	tick(seconds) {
		if (this.#leaving && (this.#leaving.left -= seconds) <= 0) { this.appear(this.#leaving.room); return; }
		const shown = this.#leaving ? this.#leaving.left / LEAVE : 1;
		const heft = this.#heft;
		spring(heft, this.#leaving ? 400 : 90, seconds);
		for (const box of this.#boxes) {
			box.wait -= seconds;
			if (box.wait > 0) { box.span.style.opacity = 0; continue; }
			const {now, speed, goal, part, span} = box;
			for (const [low, high] of [['left', 'right'], ['top', 'bottom']]) {
				const forward = goal[low] + goal[high] > now[low] + now[high];
				for (const edge of [low, high]) {
					const leads = (edge === high) === forward;
					const one = {now: now[edge], speed: speed[edge], goal: goal[edge]};
					spring(one, leads ? 150 : 70, seconds);
					now[edge] = one.now;
					speed[edge] = one.speed;
				}
			}
			const capital = Math.max(1, now.bottom - now.top);
			const size = capital / CAPITAL;
			const wish = 100 * Math.max(1, now.right - now.left) / size;
			let [low, high] = [50, WIDEST];
			for (let round = 0; round < 12; round++) {
				const middle = (low + high) / 2;
				if (part.ink(middle, heft.now) > wish) { high = middle; } else { low = middle; }
			}
			box.width = low;
			const {style} = span;
			style.opacity = shown;
			style.fontSize = `${size.toFixed(2)}px`;
			style.fontVariationSettings = `"wdth" ${low.toFixed(1)}, "wght" ${weightOf(heft.now).toFixed(0)}`;
			style.transform = `translate(${(now.left - part.air(low, heft.now) * size / 100).toFixed(2)}px, ${(now.bottom - BASELINE * size).toFixed(2)}px)${part.rubber ? ` scaleX(${(low / 100).toFixed(3)})` : ''}`;
		}
	}
}

/** A spring that comes to rest without swinging. */
function spring(one, strength, seconds) {
	for (let left = Math.min(seconds, 0.1); left > 0; left -= 1 / 120) {
		const step = Math.min(left, 1 / 120);
		one.speed += (strength * (one.goal - one.now) - 1.9 * Math.sqrt(strength) * one.speed) * step;
		one.now += one.speed * step;
	}
}

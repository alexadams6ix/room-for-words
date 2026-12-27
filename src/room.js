/** Looks at a film, finds room for some words, and moves them there. */

import {Eye} from './eye.js';
import {bestRoom, count, judge, limitOf, quietness} from './space.js';
import {Words} from './words.js';

/** Looks per second of film. */
const LOOKS = 8;
/** Seconds the words look ahead, so that they are gone before something arrives. */
const AHEAD = 1.4;
/** How much better another room must be before the words get up from a quiet place, and from one where it got loud. */
const WORTH_IT = 1.8;
const GET_OUT = 1.15;
/** A place that stays quiet for the whole shot wins, even when it is only this good compared to the best one of the moment. */
const STAY = 0.5;
/** About this many squares on a picture of any shape. */
const SQUARES = 1300;
/** Seconds a picture needs from the film to the screen. */
const EARLY = 0.02;
/** A picture is a cut when it changed at least this much, and so many times more than the two before and the two after it. */
const CUT = 0.04;
const SPIKE = 1.8;

export class Room {
	#sights = [];
	#cuts = [];
	#given = false;
	#moving = false;
	#live = null;
	#room = null;
	#shot = -1;
	#planned = 0;
	#last = 0;
	#near = null;
	#tint = [255, 246, 232];
	#suited = {};

	/**
	 * @param {object} parts
	 * @param {HTMLElement} parts.home the words go in here. It lies exactly on top of the film.
	 * @param {HTMLVideoElement} parts.film
	 * @param {HTMLVideoElement} parts.scout a second copy of the film that nobody sees. It runs ahead and looks at every shot
	 *   before the audience does. It can be tiny.
	 * @param {{top: number, right: number, bottom: number, left: number}} [parts.keep] pixels to keep free around the picture
	 */
	constructor({home, film, scout, keep = {top: 24, right: 24, bottom: 24, left: 24}}) {
		Object.assign(this, {home, film, scout, keep});
		this.words = new Words(home);
		/** The second of the film that people see. */
		this.clock = () => film.currentTime;
		this.script = [''];
		new ResizeObserver(() => this.#measure()).observe(home);
		this.#measure();
		requestAnimationFrame(now => this.#frame(now));
	}

	/**
	 * Words for each shot, in order. One line for the whole film works too.
	 * @param {string | string[]} script
	 * @param {{typed?: boolean}} [how] typed: somebody is writing right now, so the words stay about where they are
	 */
	say(script, {typed = false} = {}) {
		this.script = [script].flat();
		if (!this.grid || !this.ground) { return; }
		const {still} = this;
		if (typed && this.#room) {
			const {col, row, w, h} = this.#room;
			this.#near = [col + w / 2, row + h / 2];
			this.still = true;
		}
		this.#speak();
		this.still = still;
	}

	/** Pixels around the picture that belong to somebody else, such as a menu. */
	keepFree(keep) {
		this.keep = keep;
		this.#measure();
	}

	/** Call this when the film has a new source. */
	restart({cuts = [], live = null, mirrored = false} = {}) {
		this.#sights = [];
		this.#cuts = [...cuts];
		this.#given = cuts.length > 0;
		this.#live = live;
		this.mirrored = mirrored;
		this.eye?.blink();
		this.#shot = -1;
		this.#scout();
	}

	/** The words were pulled to this place, in pixels. They look for room close by until the next cut. */
	pull(x, y) {
		this.#near = [x / this.grid.wide, y / this.grid.high];
		this.#room = null;
		this.#moving = true;
		this.#plan();
		this.#moving = false;
	}

	get shot() { return this.#shot; }
	get live() { return this.#live; }
	/** How well the words of this moment would fill each size of room. */
	get suits() { return this.#suits(); }
	/** How much of the film the scout has seen, 0 to 1. */
	get read() { return this.#live ? 1 : Math.min(1, this.#sights.length / LOOKS / ((this.scout.duration || Infinity) - 0.4)); }
	get cuts() { return this.#cuts; }
	/** How many of the looks it should have taken the scout really took. */
	get looks() { return this.#sights.filter(Boolean).length; }
	/** What the words know at this moment: a number for each square, and the room they chose. */
	get view() { return this.ground && {...this.ground, ...this.grid, room: this.#room, boxes: this.words.boxes, tint: this.#tint}; }

	#measure() {
		const {width, height} = this.home.getBoundingClientRect();
		if (!width || !height) { return; }
		const side = Math.sqrt(width * height / SQUARES);
		const cols = Math.round(width / side);
		const rows = Math.round(height / side);
		// Almost squares: they fill the window without a rest.
		const [wide, high] = [width / cols, height / rows];
		const other = cols !== this.grid?.cols || rows !== this.grid?.rows;
		const {top, right, bottom, left} = this.keep;
		this.grid = {cols, rows, wide, high, width, height, air: 0.4 * side, edge: {
			top: Math.ceil(top / high), right: Math.ceil(right / wide), bottom: Math.ceil(bottom / high), left: Math.ceil(left / wide)}};
		this.#suited = {};
		this.#shot = -1;
		if (other) {
			this.eye = new Eye(cols, rows);
			this.#sights = [];
			this.#scout();
		}
	}

	/** The part of a film that shows when it covers the whole home. */
	#part(source) {
		const wide = source.videoWidth || source.naturalWidth || source.width;
		const high = source.videoHeight || source.naturalHeight || source.height;
		const scale = Math.max(this.grid.width / wide, this.grid.height / high);
		const [w, h] = [this.grid.width / scale, this.grid.height / scale];
		return {x: (wide - w) / 2, y: (high - h) / 2, w, h};
	}

	/** Sends the scout through the film once, fast. When it also has to find the cuts it takes more time, so that it knows
	 * better when they were: at high speed the picture and the clock of a video drift apart. */
	#scout() {
		const {scout} = this;
		if (!this.grid || this.#live || !scout?.src && !scout?.currentSrc) { return; }
		let last = -1;
		const recent = [];
		let looks = 0;
		let since = 0;
		const look = time => {
			const at = Math.floor(time * LOOKS);
			if (this.#sights[at] || this.#live) { return; }
			const part = this.#part(scout);
			let sight = this.eye.look(scout, part);
			const known = this.#cuts.some(cut => cut > last && cut <= time + 0.01);
			let fresh = null;
			if (known || !this.#given && sight.change > CUT) {
				// Against the last picture of another shot everything seems to move. This is the same picture without that.
				this.eye.blink();
				fresh = this.eye.look(scout, part);
			}
			if (known) { sight = fresh; }
			this.#sights[at] = sight;
			last = time;
			if (this.#given) { return; }
			recent.push({at, time, fresh, change: sight.change});
			if (recent.length > 5) { recent.shift(); }
			const [, , middle] = recent;
			if (recent.length === 5 && middle.fresh && recent.every(other => other === middle || middle.change > SPIKE * other.change)) {
				this.#sights[middle.at] = middle.fresh;
				this.#cuts = [...this.#cuts, middle.time].sort((a, b) => a - b);
			}
		};
		const run = ++this.run || (this.run = 1);
		const next = (_, frame) => {
			if (run !== this.run || scout.ended) { return; }
			look(frame.mediaTime);
			looks++;
			// Safari, and any slow computer, shows only a few pictures of a film that runs this fast. Then half the speed gives
			// twice the looks.
			const seconds = frame.mediaTime - since;
			if (scout.playbackRate > 1 && seconds > 1.5 && looks < 0.6 * seconds * LOOKS) {
				scout.playbackRate /= 2;
				since = frame.mediaTime;
				looks = 0;
			}
			scout.requestVideoFrameCallback(next);
		};
		scout.loop = false;
		scout.currentTime = 0;
		scout.playbackRate = this.#given ? 4 : 2;
		scout.requestVideoFrameCallback(next);
		scout.play().catch(() => {});
	}

	/** When this shot ends. */
	#end(time) { return this.#cuts.find(cut => cut > time) ?? (this.film.duration || Infinity); }

	/** Everything that will happen in the next seconds of this shot, laid on top of each other. */
	#ground(time, seconds) {
		const {cols, rows} = this.grid;
		if (!this.#live) {
			// Squares of time that a cut runs through show two shots at once. Those stay out.
			const from = Math.ceil((time - EARLY) * LOOKS);
			const seen = this.#sights.slice(from, Math.min(from + seconds * LOOKS, Math.floor(this.#end(time) * LOOKS))).filter(Boolean);
			if (seen.length) {
				const busy = seen[0].busy.slice();
				for (const sight of seen) { sight.busy.forEach((value, i) => { if (value > busy[i]) { busy[i] = value; } }); }
				return {...seen[0], busy, cols, rows};
			}
		}
		const source = this.#live ?? this.film;
		if ((source.readyState ?? 2) < 2) { return null; }
		const sight = this.eye.look(source, this.#part(source), this.mirrored);
		// Without a scout the words can only remember where things were a moment ago.
		const held = this.ground?.held?.length === sight.busy.length ? this.ground.held : sight.busy;
		sight.held = sight.busy.map((value, i) => Math.max(value, 0.86 * held[i]));
		return {...sight, busy: sight.held, cols, rows};
	}

	#suits() {
		return this.#suited[this.words.text] ??= this.words.suits(this.grid);
	}

	#inPixels({col, row, w, h}) {
		const {wide, high, air} = this.grid;
		return {x: col * wide + air, y: row * high + air, w: w * wide - 2 * air, h: h * high - 2 * air};
	}

	#speak() {
		const shot = Math.max(0, this.#shot);
		this.words.set(this.script[shot % this.script.length] || ' ');
		this.#room = null;
		this.#plan();
	}

	/** The ground of the next seconds, and the best room on it. */
	#survey(seconds) {
		const ground = this.#ground(this.clock() + EARLY, seconds);
		if (!ground) { return null; }
		ground.limit = limitOf(ground.busy);
		ground.quiet = quietness(ground.busy, ground.limit);
		const before = performance.now();
		const room = bestRoom(ground, this.#suits(), this.grid.edge, this.#near);
		this.effort = {rooms: count(this.grid.cols, this.grid.rows, this.grid.edge), milliseconds: performance.now() - before};
		return room && {ground, room};
	}

	#plan() {
		const soon = this.words.text && this.#survey(AHEAD);
		if (!soon) { return; }
		this.ground = soon.ground;
		const suits = this.#suits();
		if (!this.#room) {
			// A new shot, or new words. If one place stays quiet until the cut, they won't have to move at all.
			const all = !this.#live && this.#survey(60);
			const room = all && all.room.score > STAY * soon.room.score ? all.room : soon.room;
			this.#room = room;
			this.#color(room);
			this.words[this.#moving ? 'move' : 'appear'](this.#inPixels(room), this.still);
			return;
		}
		const now = judge(soon.ground, suits, this.#room);
		if (soon.room.score > (now.calm > 0.25 ? WORTH_IT : GET_OUT) * Math.max(0, now.score)) {
			this.#room = soon.room;
			this.words.move(this.#inPixels(soon.room), this.still);
		}
		this.#color(this.#room);
	}

	/** Light words on dark ground and dark ones on light ground, with a touch of the brightest colour in the shot. */
	#color(room) {
		const {light, color, cols} = this.ground;
		let sum = 0;
		for (let y = room.row; y < room.row + room.h; y++) { for (let x = room.col; x < room.col + room.w; x++) { sum += light[y * cols + x]; } }
		const dark = sum / (room.w * room.h) < 0.52;
		let total = 0;
		const glow = [0, 0, 0];
		for (let i = 0; i < light.length; i++) {
			const [r, g, b] = [color[3 * i], color[3 * i + 1], color[3 * i + 2]];
			const weight = (light[i] ** 3) * (20 + Math.max(r, g, b) - Math.min(r, g, b));
			glow[0] += r * weight; glow[1] += g * weight; glow[2] += b * weight; total += weight;
		}
		const most = Math.max(...glow, 1e-9);
		const pure = total ? glow.map(value => 255 * value / most) : [255, 255, 255];
		this.#tint = pure.map(value => Math.round(dark ? 255 - 0.2 * (255 - value) : 0.1 * value));
		this.home.style.color = `rgb(${this.#tint.join(' ')})`;
	}

	#frame(now) {
		requestAnimationFrame(time => this.#frame(time));
		const seconds = Math.min(0.05, (now - this.#last) / 1000);
		this.#last = now;
		if (!this.grid || this.asleep) { return; }
		const time = this.clock() + EARLY;
		const shot = this.#live ? 0 : this.#cuts.filter(cut => cut > 0 && cut <= time).length;
		if (shot !== this.#shot && (this.film.readyState >= 2 || this.#live)) {
			this.#shot = shot;
			this.#near = null;
			this.#speak();
			this.#planned = now;
			this.onshot?.(shot);
		} else if (now - this.#planned > 1000 / LOOKS && !this.held && (this.#live || this.#end(time) - time > 0.7)) {
			this.#planned = now;
			this.#plan();
		}
		this.words.tick(seconds);
		this.onframe?.(now);
	}
}

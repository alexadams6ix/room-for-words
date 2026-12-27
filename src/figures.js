/** The four small drawings under the film. They show what the room is doing right now. */

import {bestRoom, limitOf, quietness} from './space.js';
import {draw, outline} from './view.js';

const PAPER = '246, 239, 226';

/** @returns {Set<HTMLCanvasElement>} the drawings that are on the screen right now */
export function figures(room, film, onchange) {
	const seen = new Set();
	const watch = new IntersectionObserver(entries => {
		for (const {target, isIntersecting} of entries) { seen[isIntersecting ? 'add' : 'delete'](target); }
		onchange();
	});
	for (const canvas of document.querySelectorAll('[data-figure]')) { watch.observe(canvas); }
	setInterval(() => {
		const {view} = room;
		if (!view || document.hidden) { return; }
		for (const canvas of seen) {
			const wide = Math.round(canvas.clientWidth * Math.min(2, devicePixelRatio));
			const high = Math.round(canvas.clientHeight * wide / Math.max(1, canvas.clientWidth));
			if (canvas.width !== wide || canvas.height !== high) { canvas.width = wide; canvas.height = high; }
			drawings[canvas.dataset.figure](canvas.getContext('2d'), view, room, film);
		}
	}, 90);
	return seen;
}

/** The whole stage, small and in the middle, whatever its shape. */
function fit(pen, view) {
	const {canvas} = pen;
	const scale = Math.min(canvas.width / view.width, canvas.height / view.height);
	const small = fit.canvas ??= document.createElement('canvas');
	small.width = Math.round(view.width * scale);
	small.height = Math.round(view.height * scale);
	return {small, scale, put: () => {
		pen.setTransform(1, 0, 0, 1, 0, 0);
		pen.clearRect(0, 0, canvas.width, canvas.height);
		pen.drawImage(small, (canvas.width - small.width) / 2, (canvas.height - small.height) / 2);
	}};
}

const drawings = {
	look(pen, view) {
		const {small, put} = fit(pen, view);
		draw(small.getContext('2d'), view, 1, {room: false, boxes: false});
		put();
	},

	find(pen, view, room) {
		const {small, scale, put} = fit(pen, view);
		const ink = small.getContext('2d');
		draw(ink, view, 1, {boxes: false, room: false});
		ink.fillStyle = 'rgba(5, 7, 10, .55)';
		ink.fillRect(0, 0, view.width, view.height);
		// The best ones close to nine places: what else was on offer.
		const ground = {...view, quiet: quietness(view.busy, limitOf(view.busy))};
		const box = room => outline(view, room);
		ink.lineWidth = 1 / scale;
		for (const x of [0.2, 0.5, 0.8]) {
			for (const y of [0.2, 0.5, 0.8]) {
				const other = bestRoom(ground, room.suits, view.edge, [x * view.cols, y * view.rows]);
				ink.strokeStyle = `rgba(${PAPER}, .28)`;
				if (other) { ink.strokeRect(...box(other)); }
			}
		}
		if (view.room) {
			ink.fillStyle = 'rgba(255, 180, 107, .2)';
			ink.strokeStyle = '#ffb46b';
			ink.lineWidth = 2.5 / scale;
			ink.fillRect(...box(view.room));
			ink.strokeRect(...box(view.room));
		}
		put();
	},

	fill(pen, view) {
		const {canvas} = pen;
		pen.setTransform(1, 0, 0, 1, 0, 0);
		pen.clearRect(0, 0, canvas.width, canvas.height);
		if (!view.room) { return; }
		// Close up: only the chosen room, as big as the drawing allows.
		const [x, y, w, h] = outline(view, view.room);
		const scale = Math.min(0.88 * canvas.width / w, 0.8 * canvas.height / h);
		pen.setTransform(scale, 0, 0, scale, canvas.width / 2 - scale * (x + w / 2), canvas.height / 2 - scale * (y + h / 2));
		pen.lineWidth = 2.5 / scale;
		pen.strokeStyle = '#ffb46b';
		pen.strokeRect(x, y, w, h);
		pen.textAlign = 'center';
		pen.textBaseline = 'middle';
		for (const {left, right, top, bottom, width} of view.boxes) {
			pen.fillStyle = `rgba(${view.tint.join(', ')}, .92)`;
			pen.fillRect(left, top, right - left, bottom - top);
			const size = Math.min(0.6 * (bottom - top), 0.4 * (right - left));
			pen.fillStyle = '#05070a';
			pen.font = `700 ${size}px Anybody, sans-serif`;
			pen.fillText(Math.round(width), (left + right) / 2, (top + bottom) / 2 + 0.04 * size);
		}
	},

	ahead(pen, view, room, film) {
		const {canvas} = pen;
		const [wide, high] = [canvas.width, canvas.height];
		const unit = wide / 100;
		pen.setTransform(1, 0, 0, 1, 0, 0);
		pen.clearRect(0, 0, wide, high);
		const long = film.duration || 1;
		const ends = [0, ...room.cuts, long];
		const at = time => 6 * unit + 88 * unit * time / long;
		pen.textBaseline = 'middle';
		pen.font = `500 ${2.7 * unit}px Anybody, sans-serif`;
		[['The scout', 17, room.read * long, '#ffb46b'], ['The film', 34, room.clock(), `rgb(${PAPER})`]].forEach(([name, y, done, color]) => {
			pen.fillStyle = `rgba(${PAPER}, .7)`;
			pen.fillText(name, 6 * unit, (y - 5) * unit);
			for (let i = 1; i < ends.length; i++) {
				const [from, to] = [at(ends[i - 1]) + 0.3 * unit, at(ends[i]) - 0.3 * unit];
				pen.fillStyle = `rgba(${PAPER}, .16)`;
				pen.fillRect(from, y * unit, to - from, 5 * unit);
				pen.fillStyle = color;
				pen.fillRect(from, y * unit, Math.max(0, Math.min(to, at(done)) - from), 5 * unit);
			}
		});
		// What the words take into account at this moment: the rest of the shot, seen before you see it.
		const now = room.clock();
		const until = ends.find(end => end > now) ?? long;
		pen.strokeStyle = '#ffb46b';
		pen.lineWidth = Math.max(1, 0.35 * unit);
		pen.strokeRect(at(now), 14.6 * unit, at(until) - at(now), 9.8 * unit);
		pen.beginPath();
		pen.moveTo(at(now), 24.4 * unit);
		pen.lineTo(at(now), 34 * unit);
		pen.stroke();
	},
};

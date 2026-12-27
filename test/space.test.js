import assert from 'node:assert/strict';
import {test} from 'node:test';
import {bestRoom, count, judge, limitOf, quietness, totals, within} from '../src/space.js';
import {breaks} from '../src/words.js';

/** The same numbers on every run. */
function dice(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }

const NONE = {top: 0, right: 0, bottom: 0, left: 0};

function* rooms(cols, rows, {top, right, bottom, left}) {
	for (let row = top; row < rows - bottom; row++) {
		for (let col = left; col < cols - right; col++) {
			for (let h = 1; row + h <= rows - bottom; h++) { for (let w = 1; col + w <= cols - right; w++) { yield {col, row, w, h}; } }
		}
	}
}

test('running totals give the same sums as adding up square by square', () => {
	const roll = dice(3);
	const [cols, rows] = [9, 7];
	const values = Float32Array.from({length: cols * rows}, () => roll() * 2 - 1);
	const all = totals(values, cols, rows);
	for (const room of rooms(cols, rows, NONE)) {
		let sum = 0;
		for (let y = room.row; y < room.row + room.h; y++) { for (let x = room.col; x < room.col + room.w; x++) { sum += values[y * cols + x]; } }
		assert.ok(Math.abs(within(all, cols, room) - sum) < 1e-4);
	}
});

test('no other rectangle is better than the one it picks', () => {
	const roll = dice(11);
	for (let round = 0; round < 40; round++) {
		const [cols, rows] = [6 + Math.floor(roll() * 7), 5 + Math.floor(roll() * 6)];
		const edge = {top: Math.floor(roll() * 2), right: Math.floor(roll() * 2), bottom: Math.floor(roll() * 2), left: Math.floor(roll() * 2)};
		const quiet = Float32Array.from({length: cols * rows}, () => roll() * 2 - 1);
		const suits = Float32Array.from({length: cols * rows}, () => (roll() < 0.3 ? 0 : roll()));
		const ground = {quiet, cols, rows};
		const best = bestRoom(ground, suits, edge);
		let [most, seen] = [-Infinity, 0];
		for (const room of rooms(cols, rows, edge)) {
			seen++;
			if (suits[(room.h - 1) * cols + room.w - 1]) { most = Math.max(most, judge(ground, suits, room).score); }
		}
		assert.equal(count(cols, rows, edge), seen);
		assert.ok(Math.abs(judge(ground, suits, best).score - most) < 1e-3, `round ${round}: ${best.score} is not ${most}`);
		assert.ok(best.col >= edge.left && best.row >= edge.top && best.col + best.w <= cols - edge.right && best.row + best.h <= rows - edge.bottom);
	}
});

test('a picture with one quiet corner puts the words there', () => {
	const [cols, rows] = [32, 18];
	const busy = Float32Array.from({length: cols * rows}, (_, i) => (i % cols >= 20 && Math.floor(i / cols) < 7 ? 0.01 : 0.6));
	const quiet = quietness(busy, limitOf(busy));
	const room = bestRoom({quiet, cols, rows}, new Float32Array(cols * rows).fill(1), NONE);
	assert.deepEqual([room.col, room.row, room.w, room.h], [20, 0, 12, 7]);
	assert.ok(judge({quiet, cols, rows}, new Float32Array(cols * rows).fill(1), room).calm > 0.5);
	assert.ok(judge({quiet, cols, rows}, new Float32Array(cols * rows).fill(1), {col: 0, row: 9, w: 10, h: 6}).calm < 0);
});

test('words that are pulled look for room close by', () => {
	const [cols, rows] = [40, 20];
	const quiet = new Float32Array(cols * rows).fill(0.8);
	const suits = Float32Array.from({length: cols * rows}, (_, i) => (i % cols === 9 && Math.floor(i / cols) === 3 ? 1 : 0));
	for (const [x, y] of [[6, 4], [33, 4], [20, 16]]) {
		const room = bestRoom({quiet, cols, rows}, suits, NONE, [x, y]);
		assert.ok(Math.abs(room.col + room.w / 2 - x) <= 1 && Math.abs(room.row + room.h / 2 - y) <= 1, `${JSON.stringify(room)} for ${x}, ${y}`);
	}
});

test('every way to break the lines keeps all words in order', () => {
	for (const lengths of [[5], [6, 3, 5], [3, 5, 4, 2, 5], [3, 5, 4, 2, 5, 1, 8, 4, 4, 6, 7, 2, 3, 9]]) {
		const ways = breaks(lengths);
		if (lengths.length < 6) { assert.equal(ways.length, 2 ** (lengths.length - 1)); }
		for (const lines of ways) {
			assert.equal(lines[0][0], 0);
			assert.equal(lines.at(-1)[1], lengths.length);
			lines.forEach(([from, to], i) => { assert.ok(to > from); if (i) { assert.equal(from, lines[i - 1][1]); } });
		}
	}
});

/** Arithmetic on a grid of squares. Nothing in here knows about films or letters. */

/** How much a bigger room counts against a quieter one. At 1 only size counts, at 0 only quiet. */
const GREED = 0.6;

/** Running totals from the top left corner. The total of any rectangle then takes four reads. */
export function totals(values, cols, rows) {
	const line = cols + 1;
	const out = new Float64Array(line * (rows + 1));
	for (let row = 0; row < rows; row++) {
		let along = 0;
		for (let col = 0; col < cols; col++) {
			along += values[row * cols + col];
			out[(row + 1) * line + col + 1] = out[row * line + col + 1] + along;
		}
	}
	return out;
}

/** What stands in a rectangle, from the running totals. */
export function within(sums, cols, {col, row, w, h}) {
	const line = cols + 1;
	const top = row * line;
	const bottom = (row + h) * line;
	return sums[bottom + col + w] - sums[bottom + col] - sums[top + col + w] + sums[top + col];
}

/**
 * Turns "how much goes on here" into "how good is it for words". A quiet square gives up to 1. A busy one costs a lot more than
 * that, so that a room never covers a face to win a few squares of sky.
 */
export function quietness(busy, limit) {
	return busy.map(value => (value < limit ? 1 - 0.6 * value / limit : -Math.min(8, 1 + 9 * (value - limit) / limit)));
}

/** The busyness that divides a picture into quiet and busy squares. Half of the picture is quiet, but a storm stays a storm. */
export function limitOf(busy, share = 0.5, least = 0.07, most = 0.24) {
	const sorted = Float32Array.from(busy).sort();
	return Math.min(most, Math.max(least, sorted[Math.floor(share * (sorted.length - 1))]));
}

/**
 * Looks at every rectangle on the grid, about 400,000 of them on 48 by 27 squares, and returns the best one.
 *
 * @param {object} ground
 * @param {Float32Array} ground.quiet from `quietness`, one number for each square
 * @param {number} ground.cols
 * @param {number} ground.rows
 * @param {Float32Array} suits how well the words look in a room of w by h squares, at (h - 1) * cols + w - 1. 0 for "they can't
 *   fill it".
 * @param {{top: number, right: number, bottom: number, left: number}} edge squares to keep free around the picture
 * @param {[number, number]} [near] the square somebody pulled the words to
 */
export function bestRoom({quiet, cols, rows}, suits, edge, near) {
	const sums = totals(quiet, cols, rows);
	const line = cols + 1;
	const across = cols - edge.left - edge.right;
	const down = rows - edge.top - edge.bottom;
	const best = {col: 0, row: 0, w: 0, h: 0, score: -Infinity};
	for (let h = 1; h <= down; h++) {
		for (let w = 1; w <= across; w++) {
			const suit = suits[(h - 1) * cols + w - 1];
			if (!suit) { continue; }
			const weight = suit * (w * h) ** (GREED - 1);
			for (let row = edge.top; row + h <= rows - edge.bottom; row++) {
				const top = row * line;
				const bottom = (row + h) * line;
				for (let col = edge.left; col + w <= cols - edge.right; col++) {
					let score = weight * (sums[bottom + col + w] - sums[bottom + col] - sums[top + col + w] + sums[top + col]);
					if (score <= best.score) { continue; }
					if (near) {
						score -= 9 * Math.hypot((col + w / 2 - near[0]) / cols, (row + h / 2 - near[1]) / rows) * (w * h) ** (GREED / 2);
						if (score <= best.score) { continue; }
					}
					best.col = col; best.row = row; best.w = w; best.h = h; best.score = score;
				}
			}
		}
	}
	return best.w ? best : null;
}

/** What one room is worth on this ground, and how quiet it is on average: 1 for silence, below 0 for a crowd. */
export function judge({quiet, cols, rows}, suits, room) {
	const size = room.w * room.h;
	const sum = within(totals(quiet, cols, rows), cols, room);
	return {score: suits[(room.h - 1) * cols + room.w - 1] * size ** (GREED - 1) * sum, calm: sum / size};
}

/** How many rectangles there are inside the edges. */
export function count(cols, rows, edge) {
	const across = cols - edge.left - edge.right;
	const down = rows - edge.top - edge.bottom;
	return across * (across + 1) * down * (down + 1) / 4;
}

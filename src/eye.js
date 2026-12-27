/** Looks at a picture and says, square by square, how much goes on there. */

/** Pixels along one side of a square. */
const SIDE = 4;

export class Eye {
	#pen = document.createElement('canvas').getContext('2d', {willReadFrequently: true});
	#before = null;

	/** @param {number} cols @param {number} rows of the grid */
	constructor(cols, rows) {
		this.cols = cols;
		this.rows = rows;
		this.#pen.canvas.width = cols * SIDE;
		this.#pen.canvas.height = rows * SIDE;
	}

	/** Forgets the last picture, so that a jump in the film doesn't look like movement. */
	blink() { this.#before = null; }

	/**
	 * @param {CanvasImageSource} source
	 * @param {{x: number, y: number, w: number, h: number}} part of the source that people see
	 * @param {boolean} [mirrored]
	 * @returns {{busy: Float32Array, light: Float32Array, color: Uint8ClampedArray, change: number}} `busy` from 0 to about 1,
	 *   `light` from 0 to 1, `color` as red, green, blue for each square, `change` against the last picture from 0 to 1
	 */
	look(source, part, mirrored = false) {
		const pen = this.#pen;
		const {width, height} = pen.canvas;
		pen.setTransform(mirrored ? -1 : 1, 0, 0, 1, mirrored ? width : 0, 0);
		pen.drawImage(source, part.x, part.y, part.w, part.h, 0, 0, width, height);
		const {data} = pen.getImageData(0, 0, width, height);
		const luma = new Float32Array(width * height);
		for (let i = 0, at = 0; at < data.length; i++, at += 4) {
			luma[i] = (0.299 * data[at] + 0.587 * data[at + 1] + 0.114 * data[at + 2]) / 255;
		}

		const {cols, rows} = this;
		const cells = cols * rows;
		const light = new Float32Array(cells);
		const edges = new Float32Array(cells);
		const moves = new Float32Array(cells);
		const color = new Uint8ClampedArray(cells * 3);
		const before = this.#before;
		const share = 1 / (SIDE * SIDE);
		for (let row = 0; row < rows; row++) {
			for (let col = 0; col < cols; col++) {
				const cell = row * cols + col;
				let sum = 0; let edge = 0; let move = 0; let red = 0; let green = 0; let blue = 0;
				for (let y = row * SIDE; y < (row + 1) * SIDE; y++) {
					for (let x = col * SIDE; x < (col + 1) * SIDE; x++) {
						const i = y * width + x;
						const here = luma[i];
						sum += here;
						if (x + 1 < width) { edge += Math.abs(here - luma[i + 1]); }
						if (y + 1 < height) { edge += Math.abs(here - luma[i + width]); }
						if (before) { move += Math.abs(here - before[i]); }
						red += data[4 * i]; green += data[4 * i + 1]; blue += data[4 * i + 2];
					}
				}
				light[cell] = sum * share;
				edges[cell] = edge * share;
				moves[cell] = move * share;
				color[3 * cell] = red * share; color[3 * cell + 1] = green * share; color[3 * cell + 2] = blue * share;
			}
		}
		this.#before = luma;

		// Something bright in the dark, or dark in the light, draws the eye even where it has no edges.
		const around = blur(blur(light, cols, rows, 5), cols, rows, 5);
		const busy = new Float32Array(cells);
		let change = 0;
		for (let cell = 0; cell < cells; cell++) {
			busy[cell] = 3.4 * edges[cell] + 2.2 * moves[cell] + 1.1 * Math.max(0, Math.abs(light[cell] - around[cell]) - 0.03);
			change += moves[cell] / cells;
		}
		// Keep a square of distance from anything busy.
		return {busy: blur(widen(busy, cols, rows), cols, rows, 1), light, color, change};
	}
}

/** The average of the squares up to `reach` away. */
export function blur(values, cols, rows, reach) {
	return across(across(values, cols, rows, reach, 1, cols), rows, cols, reach, cols, 1);
}

function across(values, length, lines, reach, step, jump) {
	const out = new Float32Array(values.length);
	for (let line = 0; line < lines; line++) {
		let sum = 0; let count = 0;
		for (let i = 0; i < Math.min(length, reach); i++) { sum += values[line * jump + i * step]; count++; }
		for (let i = 0; i < length; i++) {
			if (i + reach < length) { sum += values[line * jump + (i + reach) * step]; count++; }
			if (i - reach - 1 >= 0) { sum -= values[line * jump + (i - reach - 1) * step]; count--; }
			out[line * jump + i * step] = sum / count;
		}
	}
	return out;
}

/** Each square takes on most of its busiest neighbour. */
function widen(values, cols, rows) {
	const out = new Float32Array(values.length);
	for (let row = 0; row < rows; row++) {
		for (let col = 0; col < cols; col++) {
			let most = 0;
			for (let y = Math.max(0, row - 1); y <= Math.min(rows - 1, row + 1); y++) {
				for (let x = Math.max(0, col - 1); x <= Math.min(cols - 1, col + 1); x++) { most = Math.max(most, values[y * cols + x]); }
			}
			out[row * cols + col] = Math.max(values[row * cols + col], 0.7 * most);
		}
	}
	return out;
}

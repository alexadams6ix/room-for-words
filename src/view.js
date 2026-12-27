/** Draws what the words know: dots where something goes on, nothing where it is quiet, and the room they chose. */

const NIGHT = '5, 7, 10';

/** A room in pixels: left, top, width, height. */
export const outline = ({wide, high}, {col, row, w, h}) => [col * wide, row * high, w * wide, h * high];

/**
 * @param {CanvasRenderingContext2D} pen
 * @param {object} view from `room.view`
 * @param {number} shown 0 to 1, how far this drawing has opened up
 * @param {{room?: boolean, boxes?: boolean, dots?: boolean}} [parts]
 */
export function draw(pen, view, shown, {dots = true, room = true, boxes = true} = {}) {
	const {canvas} = pen;
	const scale = canvas.width / view.width;
	pen.setTransform(scale, 0, 0, scale, 0, 0);
	pen.clearRect(0, 0, view.width, view.height);
	if (shown <= 0.002) { return; }
	const {cols, rows, wide, high, busy, color, limit} = view;
	const ink = view.tint.join(', ');
	pen.fillStyle = `rgba(${NIGHT}, ${0.9 * shown})`;
	pen.fillRect(0, 0, view.width, view.height);

	const chosen = view.room;
	const middle = chosen ? [chosen.col + chosen.w / 2, chosen.row + chosen.h / 2] : [cols / 2, rows / 2];
	const furthest = Math.hypot(cols, rows);
	if (dots) {
		for (let row = 0; row < rows; row++) {
			for (let col = 0; col < cols; col++) {
				const cell = row * cols + col;
				const near = Math.hypot(col + 0.5 - middle[0], row + 0.5 - middle[1]) / furthest;
				const open = Math.min(1, Math.max(0, 3 * (1.35 * shown - near)));
				const loud = Math.min(1, busy[cell] / (2.4 * limit));
				const quiet = busy[cell] < limit;
				const radius = quiet ? 0.7 : 0.5 * Math.min(wide, high) * (0.25 + 0.7 * loud) * open;
				const [r, g, b] = [color[3 * cell], color[3 * cell + 1], color[3 * cell + 2]];
				const lift = 235 / Math.max(90, r, g, b);
				pen.fillStyle = quiet ? `rgba(${ink}, ${0.32 * open})` : `rgb(${r * lift} ${g * lift} ${b * lift})`;
				pen.beginPath();
				pen.arc((col + 0.5) * wide, (row + 0.5) * high, Math.max(0, radius), 0, 7);
				pen.fill();
			}
		}
	}
	pen.lineWidth = 1 / Math.min(1, scale);
	if (room && chosen) {
		pen.strokeStyle = `rgba(${ink}, ${0.9 * shown})`;
		pen.strokeRect(...outline(view, chosen));
	}
	if (boxes) {
		pen.strokeStyle = `rgba(${ink}, ${0.5 * shown})`;
		for (const {left, right, top, bottom} of view.boxes) { pen.strokeRect(left, top, right - left, bottom - top); }
	}
}

/** The page around the room: the film, the keys, your own words, your own film, your camera. */

import {figures} from './figures.js';
import {Room} from './room.js';
import {draw} from './view.js';
import {Words} from './words.js';

const THAW = {
	cuts: [3.6, 7.4, 10.5, 14.1, 17.9, 21.5, 25.7, 29.3],
	script: ['Nobody for miles', 'He waits', 'The water waits longer', 'Something glows', 'He holds his breath', 'It looks back', 'Go outside', 'Listen', 'The whole lake is awake'],
};
const $ = id => document.getElementById(id);
const [stage, film, scout, still, sees, home, shots, play, own, see, camera, note] =
	['stage', 'film', 'scout', 'still', 'sees', 'home', 'shots', 'play', 'own', 'see', 'camera', 'note'].map($);
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** Phones and tablets get the small film. It loads faster, and nobody sees the difference there. */
const large = matchMedia('(min-width: 1100px) and (pointer: fine)').matches && !navigator.connection?.saveData;
function ours() {
	const {big, small, ahead} = stage.dataset;
	film.src = large ? big : small;
	scout.src = ahead;
}
ours();

await Words.load();
const room = window.room = new Room({home, film, scout});
const drawings = figures(room, film, () => rest());
let script = THAW.script;

function keepFree() {
	const side = parseFloat(getComputedStyle($('top')).paddingLeft);
	room.keepFree({top: $('top').offsetHeight - 6, right: side, bottom: $('bottom').offsetHeight - 26, left: side});
	const sharp = Math.min(devicePixelRatio, 1.5);
	sees.width = Math.round(stage.clientWidth * sharp);
	sees.height = Math.round(stage.clientHeight * sharp);
}
new ResizeObserver(keepFree).observe(stage);
keepFree();

/* Playing */

const running = on => {
	play.classList.toggle('playing', on);
	play.ariaLabel = on ? 'Pause' : 'Play';
};
film.addEventListener('play', () => running(true));
film.addEventListener('pause', () => running(false));
play.onclick = () => go(film.paused);

/** Out of sight the film stops. The drawings below go on from what the scout has seen, and that needs no film. */
let wanted = false;
let away = false;
function go(on = wanted) {
	wanted = on;
	if (wanted && !away) { film.play().catch(() => {}); } else { film.pause(); }
}
const filmTime = room.clock;
new IntersectionObserver(([{isIntersecting}]) => {
	if (away === !isIntersecting) { return; }
	away = !isIntersecting;
	if (away && wanted && !room.live && !calm.matches) {
		const from = film.currentTime - performance.now() / 1000;
		room.clock = () => (from + performance.now() / 1000) % film.duration;
	} else if (!away && room.clock !== filmTime) {
		film.currentTime = room.clock();
		room.clock = filmTime;
	}
	go();
	rest();
}).observe(stage);
const rest = () => { room.asleep = document.hidden || away && !drawings.size; };
document.addEventListener('visibilitychange', rest);

/** The scout needs a head start: the first shot, or a second and a half. */
async function start({cuts = [], live = null, mirrored = false} = {}) {
	stage.classList.toggle('mirrored', mirrored);
	room.still = calm.matches;
	room.restart({cuts, live, mirrored});
	bars();
	if (live) { return; }
	const until = performance.now() + 1500;
	const first = (cuts[0] ?? 3) / (film.duration || 30);
	while (room.read < first && performance.now() < until) { await new Promise(requestAnimationFrame); }
	go(!calm.matches);
}
const ready = media => new Promise(done => (media.readyState >= 1 ? done() : media.addEventListener('loadedmetadata', done, {once: true})));

/* The shots */

let marks = '';
function bars() {
	const ends = [0, ...room.cuts, film.duration || 0];
	marks = ends.join();
	shots.replaceChildren(...(room.live ? [] : ends.slice(1)).map((end, i) => {
		const bar = document.createElement('button');
		bar.type = 'button';
		bar.ariaLabel = `Shot ${i + 1}`;
		bar.style.flexGrow = end - ends[i];
		bar.onclick = () => { film.currentTime = ends[i] + 0.03; };
		return bar;
	}));
}

/* What it sees */

const curtain = {now: 0, goal: 0};
let pinned = false;
const peek = on => { curtain.goal = on || pinned ? 1 : 0; };
see.onclick = () => {
	pinned = !pinned;
	see.ariaPressed = pinned;
	peek(false);
};

const numbers = new Intl.NumberFormat('en');
const pen = sees.getContext('2d');
let told = 0;
room.onframe = now => {
	const step = calm.matches ? 1 : 0.1;
	curtain.now += (curtain.goal - curtain.now) * step;
	if (Math.abs(curtain.goal - curtain.now) < 0.002) { curtain.now = curtain.goal; }
	const {view} = room;
	if (view && (curtain.now > 0 || sees.dataset.drawn)) {
		draw(pen, view, curtain.now);
		sees.dataset.drawn = curtain.now > 0 ? 'yes' : '';
	}
	if ([0, ...room.cuts, film.duration || 0].join() !== marks) { bars(); }
	[...shots.children].forEach((bar, i) => {
		const from = room.cuts[i - 1] ?? 0;
		const to = room.cuts[i] ?? film.duration;
		bar.style.setProperty('--done', Math.min(1, Math.max(0, (film.currentTime - from) / (to - from))).toFixed(3));
	});
	if (view && now - told > 500) {
		told = now;
		if (curtain.goal && room.effort) {
			say(`Picked 1 of ${numbers.format(room.effort.rooms)} rectangles in ${Math.max(0.1, room.effort.milliseconds).toFixed(1)} ms.`, 'Dots are loud, empty squares are quiet.');
		} else if (note.ariaLive === 'off') { say(''); }
		if (room.effort) { $('rooms').textContent = numbers.format(room.effort.rooms); }
	}
};

/** `more` is for wide windows: on a phone the line has room for one sentence. It comes with numbers that change all the
 * time, so a screen reader does not read those out. */
function say(text, more = '') {
	if (note.firstChild?.data === text) { return; }
	note.ariaLive = more ? 'off' : 'polite';
	const rest = document.createElement('span');
	rest.textContent = more && ` ${more}`;
	const {offsetHeight} = $('bottom');
	note.replaceChildren(document.createTextNode(text), rest);
	if ($('bottom').offsetHeight !== offsetHeight) { keepFree(); }
}

/* Hold the film to see, pull the words to move them */

let pull = null;
stage.addEventListener('pointerdown', event => {
	if (event.button || event.target.closest('a, button, label, input')) { return; }
	const word = event.target.closest('.word');
	if (word) {
		event.preventDefault();
		pull = {x: event.clientX, y: event.clientY, far: 0};
		room.held = true;
		stage.classList.add('pulled');
		stage.setPointerCapture(event.pointerId);
	} else { peek(true); }
});
stage.addEventListener('pointermove', event => {
	if (!pull) { return; }
	room.words.drag(event.clientX - pull.x, event.clientY - pull.y);
	pull.far += Math.hypot(event.clientX - pull.x, event.clientY - pull.y);
	Object.assign(pull, {x: event.clientX, y: event.clientY});
});
for (const end of ['pointerup', 'pointercancel']) {
	addEventListener(end, () => {
		peek(false);
		if (!pull) { return; }
		const {left, right, top, bottom} = room.words.outline;
		room.held = false;
		stage.classList.remove('pulled');
		if (pull.far > 4) { room.pull((left + right) / 2, (top + bottom) / 2); }
		pull = null;
	});
}
addEventListener('keydown', event => {
	if (event.target.closest?.('input, pre')) { return; }
	if (event.code === 'Space' && !event.target.closest?.('button, a')) { event.preventDefault(); peek(true); }
	if (event.code === 'ArrowRight' || event.code === 'ArrowLeft') {
		event.preventDefault();
		const starts = [0, ...room.cuts];
		film.currentTime = starts[(Math.max(0, room.shot) + (event.code === 'ArrowRight' ? 1 : starts.length - 1)) % starts.length] + 0.03;
	}
});
addEventListener('keyup', event => { if (event.code === 'Space') { peek(false); } });

/* Your own words */

own.addEventListener('input', () => room.say(own.value.trim() ? [own.value] : script, {typed: true}));
own.addEventListener('keydown', event => { if (event.key === 'Enter') { own.blur(); } });

/* Your own film, picture or camera */

const both = () => Promise.all([ready(film), ready(scout)]);
let url = '';
function clear() {
	film.srcObject?.getTracks().forEach(track => track.stop());
	film.srcObject = null;
	film.onerror = null;
	film.removeAttribute('poster');
	camera.ariaPressed = false;
	still.hidden = true;
	URL.revokeObjectURL(url);
	say('');
}

/** Whoever chooses again while something still loads gets the newest choice. */
let newest = 0;
async function show(words, load, options) {
	const mine = ++newest;
	clear();
	script = words;
	room.say(own.value.trim() ? [own.value] : script);
	await load();
	if (mine !== newest) { return false; }
	still.hidden = options.live !== still;
	start(options);
	return true;
}
function open(file) {
	if (!file || !/^(video|image)\//.test(file.type)) { say('That is not a film or a picture.'); return; }
	const picture = file.type.startsWith('image/');
	show(['Room for words'], async () => {
		url = URL.createObjectURL(file);
		if (picture) {
			go(false);
			still.src = url;
			await still.decode();
		} else {
			film.onerror = () => say('This browser can’t play that film. An MP4 works everywhere.');
			film.src = scout.src = url;
			await both();
		}
	}, picture ? {live: still} : {}).catch(() => say('This browser can’t show that picture.'));
}
$('file').onchange = event => { open(event.target.files[0]); event.target.value = ''; };
for (const kind of ['dragover', 'dragleave', 'drop']) {
	stage.addEventListener(kind, event => {
		event.preventDefault();
		stage.classList.toggle('dropping', kind === 'dragover');
		if (kind === 'drop') { open(event.dataTransfer.files[0]); }
	});
}
camera.onclick = async () => {
	if (film.srcObject) {
		await show(THAW.script, () => { ours(); return both(); }, THAW);
		return;
	}
	camera.disabled = true;
	const live = await navigator.mediaDevices?.getUserMedia({video: {width: {ideal: 1280}, height: {ideal: 720}, facingMode: 'user'}}).catch(() => null);
	camera.disabled = false;
	if (!live) { say('No camera, or no permission to use it.'); return; }
	const shown = await show(['After you'], () => {
		film.srcObject = live;
		camera.ariaPressed = true;
		go(true);
		return ready(film);
	}, {live: film, mirrored: true});
	if (shown) { say('Move into the words. The picture stays in this page.'); }
};

room.say(script);
await both();
start(THAW);

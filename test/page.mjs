/** Opens the page in a real browser and uses it: node test/page.mjs chrome | firefox | webkit */

import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import playwright from 'playwright';
import {serve} from './serve.mjs';

const name = process.argv[2] ?? 'chrome';
const film = path.join(path.dirname(fileURLToPath(import.meta.url)), '../films/thaw-scout.mp4');
const server = await serve(4982);
const browser = name === 'chrome' ? await playwright.chromium.launch({channel: 'chrome'}) : await playwright[name].launch();
const page = await browser.newPage({viewport: {width: 1280, height: 760}});
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const words = () => page.evaluate(() => [...document.querySelectorAll('.word')].map(word => word.textContent).join(' ').toUpperCase());
const wait = time => page.waitForTimeout(time);

/** Letters stay in their box, words next to each other don't touch, and nothing leaves the picture. */
const tidy = () => page.evaluate(() => {
	const {boxes} = window.room.words;
	const wrong = [];
	[...document.querySelectorAll('.word')].forEach((word, i) => {
		const real = word.getBoundingClientRect();
		const box = boxes[i];
		const high = box.bottom - box.top;
		if (Math.abs(real.left - box.left) > 0.2 * high || Math.abs(real.right - box.right) > 0.2 * high) { wrong.push(`${box.word} left its box`); }
		if (box.left < 0 || box.right > innerWidth || box.top < 0 || box.bottom > innerHeight) { wrong.push(`${box.word} left the picture`); }
		for (const other of boxes.slice(i + 1)) {
			if (box.left < other.right && other.left < box.right && box.top < other.bottom - 1 && other.top < box.bottom - 1) { wrong.push(`${box.word} touches ${other.word}`); }
		}
	});
	return wrong;
});

/** On a slow computer the words may still be on their way. They get three seconds to arrive. */
const settled = async () => {
	let wrong = await tidy();
	for (let i = 0; wrong.length && i < 12; i++) { await wait(250); wrong = await tidy(); }
	return wrong;
};

const checks = {
	async 'the film plays by itself'() {
		await page.goto('http://127.0.0.1:4982/');
		await page.waitForFunction(() => window.room?.ground && !document.getElementById('film').paused, null, {timeout: 60000});
	},
	async 'the scout sees the whole film'() {
		await page.waitForFunction(() => window.room.read >= 1, null, {timeout: 90000});
		const looks = await page.evaluate(() => window.room.looks);
		console.log(`     ${looks} of 284 looks`);
		assert.ok(looks > 100); // The Macs of GitHub have no graphics card.
	},
	async 'each shot has its own words, and they are tidy'() {
		await page.evaluate(() => document.getElementById('film').pause());
		const script = ['NOBODY FOR MILES', 'HE WAITS', 'THE WATER WAITS LONGER', 'SOMETHING GLOWS', 'HE HOLDS HIS BREATH', 'IT LOOKS BACK', 'GO OUTSIDE', 'LISTEN', 'THE WHOLE LAKE IS AWAKE'];
		for (const [i, time] of [1, 5, 9, 12, 16, 19.5, 23, 27, 31].entries()) {
			await page.evaluate(time => { document.getElementById('film').currentTime = time; }, time);
			await wait(1200);
			assert.equal(await words(), script[i]);
			assert.deepEqual(await settled(), []);
		}
	},
	async 'your own words'() {
		await page.fill('#own', 'Bring the good coat, please');
		await wait(700);
		assert.equal(await words(), 'BRING THE GOOD COAT, PLEASE');
		assert.deepEqual(await settled(), []);
		await page.fill('#own', '');
	},
	async 'words follow the hand'() {
		const middle = () => page.evaluate(() => { const {left, right, top, bottom} = window.room.words.outline; return [(left + right) / 2, (top + bottom) / 2]; });
		const from = await middle();
		const goal = [from[0] > 640 ? from[0] - 250 : from[0] + 250, 400];
		await page.mouse.move(...from);
		await page.mouse.down();
		await page.mouse.move(...goal, {steps: 8});
		const there = await middle();
		await page.mouse.up();
		assert.ok(Math.hypot(there[0] - goal[0], there[1] - goal[1]) < 4, `${there} is not ${goal}`);
	},
	async 'what it sees'() {
		const drawn = () => page.evaluate(() => document.getElementById('sees').getContext('2d').getImageData(5, 300, 1, 1).data[3]);
		await page.click('#see');
		await wait(1500);
		assert.ok(await drawn() > 150);
		await page.click('#see');
		await wait(2500);
		assert.equal(await drawn(), 0);
	},
	async 'a window of another shape'() {
		await page.setViewportSize({width: 390, height: 844});
		await wait(1500);
		assert.deepEqual(await settled(), []);
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
		await page.setViewportSize({width: 1280, height: 760});
		await wait(500);
	},
	async 'out of sight the film stops, and the drawings go on'() {
		const state = () => page.evaluate(() => { const film = document.getElementById('film'); return {paused: film.paused, film: film.currentTime, clock: window.room.clock()}; });
		await page.evaluate(() => document.getElementById('film').paused && document.getElementById('play').click());
		await page.evaluate(() => scrollTo({top: 1.4 * innerHeight, behavior: 'instant'}));
		await wait(500);
		const before = await state();
		await wait(1000);
		const after = await state();
		assert.ok(before.paused && after.paused && after.film === before.film && after.clock - before.clock > 0.7, JSON.stringify([before, after]));
		await page.evaluate(() => scrollTo({top: 0, behavior: 'instant'}));
		await wait(800);
		assert.ok(!(await state()).paused);
	},
	async 'another film, where it has to find the cuts'() {
		await page.setInputFiles('#file', film);
		await page.waitForFunction(() => window.room.read >= 0.98, null, {timeout: 90000});
		const found = await page.evaluate(() => window.room.cuts);
		const real = [3.6, 7.4, 10.5, 14.1, 17.9, 21.5, 25.7, 29.3];
		const hits = real.filter(cut => found.some(time => Math.abs(time - cut) < 0.35)).length;
		console.log(`     found ${hits} of 8 cuts, and ${found.length - hits} more: ${found.map(time => time.toFixed(2)).join(' ')}`);
		assert.ok(hits >= 6 && found.length - hits <= 2);
		assert.equal(await words(), 'ROOM FOR WORDS');
	},
	async 'no errors'() { assert.deepEqual(errors, []); },
};

let failed = 0;
for (const [what, check] of Object.entries(checks)) {
	try { await check(); console.log(`ok   ${what}`); } catch (error) { failed++; console.log(`FAIL ${what}\n     ${String(error.message).split('\n').slice(0, 6).join('\n     ')}`); }
}
await page.screenshot({path: `page-${name}.png`});
await browser.close();
server.close();
console.log(`${name}: ${Object.keys(checks).length - failed} of ${Object.keys(checks).length}`);
process.exitCode = failed ? 1 : 0;

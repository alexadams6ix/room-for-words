# Room for Words

Big titles that look for the quiet part of every shot in a film, stretch to fill it, and step aside when somebody walks in.

**[Open the demo](https://alexadams6ix.github.io/room-for-words/)** and type your own words, pull them around, or try it with your own film or your camera. Hold the film (or the space key) to see what the words see.

![Titles change place from shot to shot: in the evening sky beside a hut, on a wooden wall, inside a hole in the ice](preview.webp)

There is no list of positions. The page works them out while the film plays, for the window it happens to be in. On a phone the same film gets other positions than on a wide screen.

## How it works

1. **Look.** Eight times per second of film, the picture is drawn onto a small canvas with about 1,300 squares of 4 × 4 pixels. A square is loud when its pixels differ from their neighbours, when it changed since the last look, or when it is much brighter or darker than its surroundings. ([`eye.js`](src/eye.js))
2. **Find.** Every rectangle of squares gets a score. Quiet squares add to it, loud ones take away. In a window of 1440 × 900 that is about 250,000 rectangles. A table of running totals gives the sum of any of them with four reads. ([`space.js`](src/space.js))
3. **Fill.** The typeface, [Anybody](https://github.com/Etcetera-Type-Co/Anybody), has a width axis from 50 to 150. For each size of rectangle the words try every way to break into lines, and each line gets the width that fills it from edge to edge. ([`words.js`](src/words.js))
4. **Look ahead.** A second, tiny copy of the film runs through once at four times the speed (at double speed, if it also has to find the cuts). So the words know the whole shot before you see it. If one place stays quiet until the cut, they take it and stay. If not, they leave in time. ([`room.js`](src/room.js))

On a MacBook with an M3 Pro one look takes about 1 millisecond and one search half a millisecond, in Chrome 159. With the processor slowed down four times, one picture in 541 came late.

## Use it in your page

Copy the `src` and `fonts` folders. There is nothing to install and nothing to build.

```html
<div class="stage">
	<video id="film" src="film.mp4" muted playsinline loop></video>
	<video id="scout" src="film-small.mp4" muted playsinline></video>
	<div id="home" class="home"></div>
</div>

<script type="module">
	import {Room} from './src/room.js';
	import {Words} from './src/words.js';

	await Words.load();
	const [home, film, scout] = ['home', 'film', 'scout'].map(id => document.getElementById(id));
	const room = new Room({home, film, scout});
	room.say(['Nobody for miles', 'He waits']);
	room.restart();
	film.play();
</script>
```

`home` has to lie exactly on top of the film. The few lines of CSS for that, and for the letters, are in [`style.css`](style.css) under "The film and everything on it".

| | |
|---|---|
| `room.say(text)` | One text for the whole film, or a list with one text per shot. |
| `room.restart({cuts})` | Starts again with a new film. `cuts` are the seconds where a new shot begins. Leave them out and the scout looks for them. |
| `room.restart({live})` | For a picture or a camera. There is nothing to look ahead to, so the words remember the last moments instead. |
| `room.keepFree({top, right, bottom, left})` | Pixels that belong to something else, such as a menu. |
| `room.pull(x, y)` | Asks the words to find room near this place. |
| `room.still = true` | No movement. The words change place without gliding. |
| `room.onshot` | Called with the number of each new shot. |

The scout can be the same file as the film. A small copy is kinder to the battery: `ffmpeg -i film.mp4 -vf scale=320:-2 -an film-small.mp4`.

## What it can't do

- It sees edges, movement and brightness. It doesn't know what a face is. A calm, dark face in the corner can look like a good place.
- It finds hard cuts. In our test film it found all eight. Slow fades and fast camera swings can slip through, and then the words move a moment after the cut.
- Letters that the font doesn't have come from another font and are pulled wider like rubber.
- A film from another website needs the `crossorigin` attribute and permission from that site (CORS), or the browser won't let the page look at the pixels.

## Tests

`npm test` compares the search with a slow one that tries everything. On every push, [`test/page.mjs`](test/page.mjs) uses the whole page in Chrome, Firefox and WebKit, the engine of Safari. `npm start` opens it on your computer.

## Licence

The code is MIT. It was written with AI assistance (Claude Code). The font is under the [Open Font License](fonts/OFL.txt).

The film is a cut of *The Thaw*. We made it with AI in [Imagera](https://imagera.ai), our studio for pictures, films, voices and music, and the whole minute plays on our [Longform page](https://imagera.ai/longform). You may show it together with this demo.

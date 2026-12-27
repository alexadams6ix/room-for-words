/** A small web server for this folder. Films need answers to range requests, or a browser can't jump around in them. */

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
	'.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.woff2': 'font/woff2'};

export function serve(port = 4980) {
	const server = http.createServer((request, response) => {
		const name = path.normalize(decodeURIComponent(new URL(request.url, 'http://localhost').pathname));
		const file = path.join(ROOT, name.endsWith('/') ? `${name}index.html` : name);
		const type = TYPES[path.extname(file)];
		if (!type || !fs.existsSync(file)) { response.writeHead(404).end(); return; }
		const {size} = fs.statSync(file);
		const [, from, to] = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? '') ?? [];
		const start = Number(from ?? 0);
		const end = to ? Math.min(Number(to), size - 1) : size - 1;
		response.writeHead(from ? 206 : 200, {'content-type': type, 'content-length': end - start + 1, 'accept-ranges': 'bytes',
			...(from && {'content-range': `bytes ${start}-${end}/${size}`})});
		fs.createReadStream(file, {start, end}).on('error', () => response.destroy()).pipe(response);
	});
	return new Promise(done => { server.listen(port, '127.0.0.1', () => done(server)); });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	await serve(Number(process.argv[2] ?? 4980));
	console.log('Open http://localhost:4980');
}

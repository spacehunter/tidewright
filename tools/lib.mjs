// Shared by the capture and verify scripts: a static file server and a headless Chromium.
// Playwright is not a dependency of the game. Point PLAYWRIGHT (or HARNESS_PLAYWRIGHT) at an
// installed copy, or `npm i playwright` somewhere and set NODE_PATH.
import http from 'node:http';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png', '.md': 'text/plain; charset=utf-8' };

export function serveStatic(root = ROOT) {
  const server = http.createServer(async (req, res) => {
    try {
      let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (p.endsWith('/')) p += 'index.html';
      const file = normalize(join(root, p));
      if (!file.startsWith(root)) throw new Error('outside root');
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(body);
    } catch {
      res.writeHead(404); res.end('not found');
    }
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${server.address().port}/`, close: () => new Promise((r) => server.close(r)) })));
}

export async function launch(extraArgs = []) {
  const where = process.env.PLAYWRIGHT || process.env.HARNESS_PLAYWRIGHT || 'playwright';
  const require = createRequire(import.meta.url);
  const { chromium } = require(where);
  // TW_CHROME_ARGS adds flags, e.g. "--use-angle=swiftshader" to force software GL
  const more = (process.env.TW_CHROME_ARGS || '').split(' ').filter(Boolean);
  return chromium.launch({ args: ['--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=user-gesture-required', ...more, ...extraArgs] });
}

// Which GPU is drawing, as the page sees it.
export const GL_INFO = `(() => {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return 'no webgl2';
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
})()`;

// Pack the toy into one HTML file that runs when opened on its own (no server, no network).
//   node tools/build-standalone.mjs [out.html] [--no-esbuild]      default: dist/tidewright.html
//
// By default esbuild (fetched by npx, not a dependency of the game) bundles three.js and our
// modules into one inline script: no import map, nothing for an older browser to trip on.
// With --no-esbuild, or if esbuild cannot be run, every module is embedded as a data: URL
// behind an import map instead, which needs no tool at all. The repository version stays unbuilt.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const args = process.argv.slice(2);
const out = resolve(args.find((a) => !a.startsWith('--')) || join(root, 'dist', 'tidewright.html'));
const read = (p) => readFileSync(join(root, p), 'utf8');
const dataUrl = (js) => 'data:text/javascript;base64,' + Buffer.from(js, 'utf8').toString('base64');

let html = read('index.html');
const map = /<script type="importmap">[\s\S]*?<\/script>\n?/;
const entry = /<script type="module" src="\.\/src\/main\.js"><\/script>/;
if (!map.test(html) || !entry.test(html)) throw new Error('index.html no longer has the import map or module entry this script replaces');
// the MIT licence asks that its notice travel with every copy of three.js, so it rides in a comment
const NOTE = `<!-- Tidewright, the first rock pool: a single-file build.\nIt embeds three.js r183 (https://github.com/mrdoob/three.js) under this licence:\n\n${read('vendor/three/LICENSE').trim()}\n-->\n<title>`;

function bundle() {
  if (args.includes('--no-esbuild')) return null;
  try {
    return execFileSync('npx', ['--yes', 'esbuild@0.25', 'src/main.js', '--bundle', '--format=esm', '--minify', '--target=es2020',
      '--alias:three=./vendor/three/three.module.min.js', '--legal-comments=none', '--log-level=error'],
      { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  } catch (e) {
    console.error('esbuild could not be run, embedding the modules as data: URLs instead:', String(e.message).split('\n')[0]);
    return null;
  }
}

let how;
const js = bundle();
if (js) {
  how = 'one bundled script';
  html = html.replace(map, '').replace(entry, () => `<script type="module">\n${js.replace(/<\/script/gi, '<\\/script')}</script>`);
} else {
  const imports = {};
  // three.js: its two files import each other by relative path; give the core a name instead.
  const core = read('vendor/three/three.core.min.js');
  const three = read('vendor/three/three.module.min.js').replaceAll('"./three.core.min.js"', '"three-core"');
  if (three.includes('./three.core')) throw new Error('three.module.min.js still has a relative import');
  imports['three-core'] = dataUrl(core);
  imports['three'] = dataUrl(three);
  // ours: follow the relative imports from main.js and name each module tw/<file>.
  const seen = new Map();
  const add = (file) => {
    if (seen.has(file)) return;
    seen.set(file, null);
    let src = read(join('src', file));
    src = src.replace(/(from\s*|import\s*)(['"])\.\/([\w.-]+\.js)\2/g, (_, kw, q, dep) => { add(dep); return `${kw}${q}tw/${dep}${q}`; });
    if (/['"]\.\.?\//.test(src.replace(/\/\/.*$/gm, ''))) throw new Error(`${file}: an import this script does not understand`);
    seen.set(file, src);
  };
  add('main.js');
  for (const [file, src] of seen) imports[`tw/${file}`] = dataUrl(src);
  how = `${seen.size} modules + three.js as data: URLs`;
  html = html
    .replace(map, () => `<script type="importmap">${JSON.stringify({ imports })}</script>\n`)
    .replace(entry, () => '<script type="module">import "tw/main.js";</script>');
}
html = html.replace('<title>', () => NOTE);

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html);
console.log(`${out}  ${(html.length / 1024).toFixed(0)} KB, ${how}`);

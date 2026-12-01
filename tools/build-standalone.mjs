// Pack the toy into one HTML file that runs when opened on its own (no server, no network).
//   node tools/build-standalone.mjs [out.html]      default: dist/tidewright.html
//
// No bundler: every module (three.js and ours) is embedded as a data: URL and the page's
// import map points each import at its embedded copy. The repository version stays unbuilt.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const out = resolve(process.argv[2] || join(root, 'dist', 'tidewright.html'));
const read = (p) => readFileSync(join(root, p), 'utf8');
const dataUrl = (js) => 'data:text/javascript;base64,' + Buffer.from(js, 'utf8').toString('base64');

const imports = {};

// three.js: its two files import each other by relative path; give the core a name instead.
const core = read('vendor/three/three.core.min.js');
const three = read('vendor/three/three.module.min.js').replaceAll('"./three.core.min.js"', '"three-core"');
if (three.includes('./three.core')) throw new Error('three.module.min.js still has a relative import');
imports['three-core'] = dataUrl(core);
imports['three'] = dataUrl(three);

// ours: follow the relative imports from main.js and name each module tw/<file>.
const seen = new Map();
function add(file) {
  if (seen.has(file)) return;
  seen.set(file, null);
  let src = read(join('src', file));
  src = src.replace(/(from\s*|import\s*)(['"])\.\/([\w.-]+\.js)\2/g, (_, kw, q, dep) => { add(dep); return `${kw}${q}tw/${dep}${q}`; });
  if (/['"]\.\.?\//.test(src.replace(/\/\/.*$/gm, ''))) throw new Error(`${file}: an import this script does not understand`);
  seen.set(file, src);
}
add('main.js');
for (const [file, src] of seen) imports[`tw/${file}`] = dataUrl(src);

let html = read('index.html');
const map = /<script type="importmap">[\s\S]*?<\/script>/;
const entry = /<script type="module" src="\.\/src\/main\.js"><\/script>/;
if (!map.test(html) || !entry.test(html)) throw new Error('index.html no longer has the import map or module entry this script replaces');
html = html
  .replace(map, () => `<script type="importmap">${JSON.stringify({ imports })}</script>`)
  .replace(entry, () => '<script type="module">import "tw/main.js";</script>')
  .replace('<title>', '<!-- Tidewright, the first rock pool: a single-file build. three.js r183 is embedded, MIT licence, (c) 2010-2026 three.js authors, https://github.com/mrdoob/three.js -->\n<title>');

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html);
console.log(`${out}  ${(html.length / 1024).toFixed(0)} KB, ${seen.size} modules + three.js`);

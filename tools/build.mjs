// Builds the folder to upload: dist/jam/, with index.html at its root.
//   node tools/build.mjs [--out <folder>] [--single <file.html>] [--zip <file.zip>] [--quiet]
// The source stays what it is (ES modules that run without a build step); this bundles them
// into one minified script, minifies the styles and the page, puts the fonts inside the styles and writes
// the licences. Nothing in the folder points outside it, and it opens from a file as well as
// from a server. It also writes the same game as one HTML file (dist/powder-keg-avalanche.html)
// and the folder as a ZIP (dist/powder-keg-jam.zip), and prints what the folder holds.
// Needs esbuild (`npm install`).

import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, statSync, existsSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync, deflateRawSync, crc32 } from 'node:zlib';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const arg = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const outDir = resolve(arg('--out', join(root, 'dist/jam')));
const singleFile = resolve(arg('--single', join(root, 'dist/powder-keg-avalanche.html')));
const zipFile = resolve(arg('--zip', join(root, 'dist/powder-keg-jam.zip')));
const quiet = args.includes('--quiet');
const read = (path) => readFileSync(resolve(root, path), 'utf8');

let esbuild;
try {
  esbuild = await import('esbuild');
} catch {
  console.error('The build needs esbuild: run `npm install` first.');
  process.exit(1);
}

// ---- the script: every module and three.js in one file, minified --------------------------------
const bundle = await esbuild.build({
  entryPoints: [resolve(root, 'avalanche/src/main.js')],
  bundle: true,
  format: 'iife',
  minify: true,
  target: 'es2020',
  alias: { three: resolve(root, 'vendor/three/three.module.min.js') },
  legalComments: 'none', // the licences are in LICENSES.txt, and a line at the top of the script says so
  write: false,
  metafile: true,
  logLevel: 'warning',
});
const banner = '/* Powder Keg. Includes three.js (c) 2010-2026 three.js authors, MIT licence: see LICENSES.txt */\n';
const script = banner + bundle.outputFiles[0].text;

// ---- the styles ---------------------------------------------------------------------------------------
// The three fonts go inside the stylesheet. As files of their own they are refused wherever the
// page has no origin: in a sandboxed frame (how a jam may host an entry) and from a folder opened
// straight off a disk (how it may be reviewed offline), a font file is a cross-origin request.
const FONTS = [];
let fontBytes = 0;
const cssSource = read('avalanche/style.css').replace(/url\("\.\.\/vendor\/fonts\/([^"]+\.woff2)"\)/g, (all, name) => {
  const data = readFileSync(resolve(root, 'vendor/fonts', name));
  FONTS.push(name);
  fontBytes += data.length;
  return `url("data:font/woff2;base64,${data.toString('base64')}")`;
});
if (/url\((?!"data:)/.test(cssSource)) throw new Error('avalanche/style.css points at a file the build does not know');
const css = (await esbuild.transform(cssSource, { loader: 'css', minify: true })).code;
if (/url\((?!"?data:)/.test(css)) throw new Error('the styles still point at another file');

// ---- the page -----------------------------------------------------------------------------------------
// Comments go, and so does the indentation; a line break between two tags stays one line break,
// so nothing that sits side by side in the page moves.
const squeeze = (html) => html.replace(/<!--[\s\S]*?-->\n?/g, '').replace(/>[ \t]*\n\s*</g, '>\n<').replace(/\n[ \t]+/g, '\n').trim() + '\n';
function page({ style, code }) {
  let html = read('avalanche/index.html');
  const swap = (from, to) => {
    if (!html.includes(from)) throw new Error(`avalanche/index.html no longer contains ${from}`);
    html = html.replace(from, () => to);
  };
  swap('<link rel="stylesheet" href="style.css">', style);
  swap('<script type="importmap">{ "imports": { "three": "../vendor/three/three.module.min.js" } }</script>\n', '');
  swap('<script type="module" src="src/main.js"></script>', code);
  return squeeze(html);
}
// "</script" inside the code would end the tag early
const safe = (code) => code.replace(/<\/script/gi, '<\\/script');

const html = page({
  style: '<link rel="stylesheet" href="style.css">',
  code: '<script src="game.js" defer></script>',
});
if (/(src|href)="(?!game\.js"|style\.css"|data:)/.test(html)) throw new Error('the page points at a file the build does not hold');

// ---- licences and credits -------------------------------------------------------------------------------
const { TITLE, MAKER } = await import(resolve(root, 'src/names.js'));
const rule = '='.repeat(78);
const licences = `${TITLE}
An entry for OpenGame Game Jam #1. Design, code, pictures, sound and music by ${MAKER}.

Everything the game needs is in this folder. It makes no network requests, has no accounts,
payments, advertising, tracking or keys, and loads nothing from anywhere else. All of its
pictures are geometry, small textures and vector shapes made by its own code; all of its
sound and music is synthesised in the browser as it plays. It ships no image, audio or
model files, and no image or audio generation model made anything in it.

Three works by others ship with it, each under the licence below.

${rule}
three.js r184 (inside game.js)
Copyright (c) 2010-2026 three.js authors. MIT licence.
${rule}

${read('vendor/three/LICENSE').trim()}

${rule}
Barlow Condensed, SemiBold and ExtraBold (inside style.css, Latin subsets)
Copyright 2017 The Barlow Project Authors (https://github.com/jpt/barlow)
SIL Open Font License 1.1. Used in the game under the name "PK Sign".
${rule}

${read('vendor/fonts/BarlowCondensed-OFL.txt').trim()}

${rule}
Caveat, SemiBold (inside style.css, a Latin subset)
Copyright 2014 The Caveat Project Authors (https://github.com/googlefonts/caveat)
SIL Open Font License 1.1. Used in the game under the name "PK Hand".
${rule}

${read('vendor/fonts/Caveat-OFL.txt').trim()}
`;

// ---- write the folder -------------------------------------------------------------------------------------
if (existsSync(outDir)) {
  // only ever a folder this script made
  if (!existsSync(join(outDir, 'index.html'))) throw new Error(`${outDir} exists and is not a build folder: not touching it`);
  rmSync(outDir, { recursive: true });
}
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'index.html'), html);
writeFileSync(join(outDir, 'game.js'), script);
writeFileSync(join(outDir, 'style.css'), css);
writeFileSync(join(outDir, 'LICENSES.txt'), licences);

// ---- the same game as one file ----------------------------------------------------------------------------
const single = page({ style: `<style>${css}</style>`, code: `<script>${safe(script)}</script>` });
if (/<(script|link)[^>]+(src|href)="(?!data:)/.test(single)) throw new Error('the single file still points at another file');
mkdirSync(dirname(singleFile), { recursive: true });
writeFileSync(singleFile, single);

// ---- check the folder and say what is in it ------------------------------------------------------------------
const files = [];
(function walk(dir) { for (const name of readdirSync(dir).sort()) { const p = join(dir, name); if (statSync(p).isDirectory()) walk(p); else files.push(p); } })(outDir);
const rel = (p) => relative(outDir, p).split('\\').join('/');
const stray = files.map(rel).filter((p) => !/^(index\.html|game\.js|style\.css|LICENSES\.txt)$/.test(p));
if (stray.length) throw new Error(`stray files in the build: ${stray.join(', ')}`);
for (const p of files.filter((f) => /\.(html|js|css)$/.test(f))) {
  const text = readFileSync(p, 'utf8');
  if (/sourceMappingURL/.test(text)) throw new Error(`${rel(p)} points at a source map`);
  if (/\.\.\//.test(text.replace(/https?:\/\/[^\s"'`)]+/g, '').replace(/url\("?data:[^)]*\)/g, ''))) throw new Error(`${rel(p)} reaches outside the folder (../)`);
}
// every address left in the script is text inside three.js (its warnings name documentation pages); none is requested
const hosts = [...new Set((script.match(/https?:\/\/[a-z0-9.-]+/gi) || []))].sort();
const requested = [html, css].join('\n').match(/(?:src|href|url\()\s*=?\s*["']?(?:https?:)?\/\//gi) || [];
if (requested.length) throw new Error('the page or its styles ask another host for something');

// ---- the ZIP: the folder's files at the archive's root -------------------------------------------------------
function zip(entries) {
  const parts = [];
  const central = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const packed = deflateRawSync(data, { level: 9 });
    const body = packed.length < data.length ? packed : data;
    const method = body === packed ? 8 : 0;
    const nameBytes = Buffer.from(name, 'utf8');
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x0800, 6); head.writeUInt16LE(method, 8);
    head.writeUInt16LE(0, 10); head.writeUInt16LE(0x21, 12); // a fixed date, so the same source gives the same archive
    head.writeUInt32LE(crc32(data), 14); head.writeUInt32LE(body.length, 18); head.writeUInt32LE(data.length, 22);
    head.writeUInt16LE(nameBytes.length, 26); head.writeUInt16LE(0, 28);
    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50, 0); dir.writeUInt16LE(20, 4); dir.writeUInt16LE(20, 6); dir.writeUInt16LE(0x0800, 8); dir.writeUInt16LE(method, 10);
    dir.writeUInt16LE(0, 12); dir.writeUInt16LE(0x21, 14);
    dir.writeUInt32LE(crc32(data), 16); dir.writeUInt32LE(body.length, 20); dir.writeUInt32LE(data.length, 24);
    dir.writeUInt16LE(nameBytes.length, 28); dir.writeUInt32LE(0, 30); dir.writeUInt32LE(0, 34); dir.writeUInt32LE(0, 38); dir.writeUInt32LE(offset, 42);
    parts.push(head, nameBytes, body);
    central.push(dir, nameBytes);
    offset += head.length + nameBytes.length + body.length;
  }
  const centralSize = central.reduce((a, b) => a + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, ...central, end]);
}
const archive = zip(files.map((p) => ({ name: rel(p), data: readFileSync(p) })));
mkdirSync(dirname(zipFile), { recursive: true });
writeFileSync(zipFile, archive);

const kB = (n) => `${(n / 1024).toFixed(1)} kB`;
const sizeOf = (p) => statSync(p).size;
const gz = (p) => gzipSync(readFileSync(p), { level: 9 }).length;
const total = files.reduce((a, p) => a + sizeOf(p), 0);
const before = ['index.html', 'style.css', 'game.js'].map((n) => join(outDir, n));
const report = {
  folder: relative(root, outDir),
  files: files.map((p) => ({ path: rel(p), bytes: sizeOf(p), gzip: gz(p) })),
  fileCount: files.length,
  bytes: total,
  zipBytes: archive.length,
  beforeFirstFrame: { files: before.map(rel), bytes: before.reduce((a, p) => a + sizeOf(p), 0), gzip: before.reduce((a, p) => a + gz(p), 0) },
  fonts: { inside: 'style.css', names: FONTS, bytes: fontBytes },
  afterFirstFrame: [],
  single: { file: relative(root, singleFile), bytes: sizeOf(singleFile), gzip: gz(singleFile) },
  addressesInScript: hosts,
};
writeFileSync(join(dirname(zipFile), 'jam-build.json'), JSON.stringify(report, null, 1));
if (!quiet) {
  console.log(`${report.folder}/  ${report.fileCount} files, ${kB(total)} (${kB(report.files.reduce((a, f) => a + f.gzip, 0))} gzipped); ZIP ${kB(archive.length)}`);
  for (const f of report.files) console.log(`  ${f.path.padEnd(38)} ${kB(f.bytes).padStart(10)}  ${kB(f.gzip).padStart(10)} gzipped`);
  console.log(`before the first frame: ${report.beforeFirstFrame.files.join(', ')} = ${kB(report.beforeFirstFrame.bytes)} (${kB(report.beforeFirstFrame.gzip)} gzipped); nothing is asked for after it (the fonts, ${kB(fontBytes)}, are inside style.css)`);
  console.log(`${report.single.file}  ${kB(report.single.bytes)} (${kB(report.single.gzip)} gzipped)`);
  console.log(`${relative(root, zipFile)}  ${kB(archive.length)}`);
}

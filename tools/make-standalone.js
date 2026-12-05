// Writes dist/powder-keg.html: the whole prototype in one file (styles and
// scripts inlined, no requests), so it can be opened from a single link.
// The page itself needs no build step; this is only for sharing.
//   node tools/make-standalone.js [output path]

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const out = resolve(process.argv[2] || resolve(root, 'dist/powder-keg.html'));

// the modules in dependency order; imports and exports are dropped so they share one scope
const modules = ['src/rules.js', 'src/solver.js', 'src/content.js', 'src/main.js'];
const script = modules.map((path) => {
  const code = read(path)
    .replace(/^import\s[\s\S]*?from\s+'[^']+';\n/gm, '')
    .replace(/^export\s+/gm, '');
  if (/^\s*(import|export)\s/m.test(code)) throw new Error(`${path}: an import or export survived`);
  return `// ---- ${path} ----\n${code}`;
}).join('\n');

let html = read('index.html');
const swap = (from, to) => {
  if (!html.includes(from)) throw new Error(`index.html no longer contains ${from}`);
  html = html.replace(from, () => to);
};
swap('<link rel="stylesheet" href="src/style.css">', `<style>\n${read('src/style.css')}</style>`);
swap('<script type="module" src="src/main.js"></script>', `<script>\n(() => {\n'use strict';\n${script}\n})();\n</script>`);
if (/(src|href)=/.test(html)) throw new Error('the standalone file still points at another file');

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html);
console.log(`${out} (${Math.round(html.length / 1024)} kB)`);

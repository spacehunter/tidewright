// Writes dist/powder-keg-avalanche.html: the game in one file
// (three.js, the rules, the page's scripts and styles all inlined, no requests),
// so it plays from a single link. The page itself needs no build step.
//   node tools/make-avalanche-standalone.js [output path]

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const out = resolve(process.argv[2] || resolve(root, 'dist/powder-keg-avalanche.html'));

// `{ a as b, c }` -> [[a, b], [c, c]]
const names = (list) => list.split(',').map((s) => s.trim()).filter(Boolean).map((s) => s.split(/\s+as\s+/).map((x) => x.trim())).map(([a, b]) => [a, b || a]);

// ---- three.js: two minified modules become two nested scopes -------------------------
function three() {
  let core = read('vendor/three/three.core.min.js');
  let main = read('vendor/three/three.module.min.js');
  const licence = (core.match(/^\/\*\*[\s\S]*?\*\//) || [''])[0];
  const exportsOf = (code, label) => {
    const found = [...code.matchAll(/export\s*\{([^}]*)\}\s*;?/g)];
    if (found.length !== 1) throw new Error(`${label}: expected one export list, found ${found.length}`);
    return { code: code.replace(found[0][0], ''), list: names(found[0][1]) };
  };
  const c = exportsOf(core, 'three.core');
  const imp = main.match(/import\s*\{([^}]*)\}\s*from\s*"\.\/three\.core\.min\.js"\s*;?/);
  if (!imp) throw new Error('three.module: its import from three.core was not found');
  main = main.replace(imp[0], '');
  // names it passes straight through from the core
  const through = main.match(/export\s*\{([^}]*)\}\s*from\s*"\.\/three\.core\.min\.js"\s*;?/);
  if (!through) throw new Error('three.module: its re-export of three.core was not found');
  main = main.replace(through[0], '');
  const m = exportsOf(main, 'three.module');
  for (const code of [c.code, m.code]) if (/(^|[;}\s])(import|export)[\s{*]/.test(code.replace(/\/\*[\s\S]*?\*\//g, '').slice(0, 2000))) throw new Error('three: an import or export survived');
  return `${licence}
const __core = (() => {
${c.code}
return { ${c.list.map(([local, name]) => `${JSON.stringify(name)}: ${local}`).join(', ')} };
})();
const THREE = (() => {
const { ${names(imp[1]).map(([name, local]) => `${JSON.stringify(name)}: ${local}`).join(', ')} } = __core;
${m.code}
return { ${names(through[1]).map(([name, as]) => `${JSON.stringify(as)}: __core[${JSON.stringify(name)}]`).join(', ')}, ${m.list.map(([local, name]) => `${JSON.stringify(name)}: ${local}`).join(', ')} };
})();`;
}

// ---- our own modules: each becomes a scope that returns its exports ----------------------
const order = [];
const seen = new Set();
const id = (path) => `__m_${relative(root, path).replace(/[^a-zA-Z0-9]/g, '_')}`;
function visit(path) {
  if (seen.has(path)) return;
  seen.add(path);
  let code = readFileSync(path, 'utf8');
  const head = [];
  code = code.replace(/^import\s+([\s\S]*?)\s+from\s+'([^']+)';\n/gm, (all, what, from) => {
    if (from === 'three') {
      if (!/^\*\s+as\s+THREE$/.test(what)) throw new Error(`${path}: import three as "* as THREE"`);
      return '';
    }
    const dep = resolve(dirname(path), from);
    visit(dep);
    const star = what.match(/^\*\s+as\s+(\w+)$/);
    if (star) head.push(`const ${star[1]} = ${id(dep)};`);
    else head.push(`const { ${names(what.replace(/^\{|\}$/g, '')).map(([name, local]) => (name === local ? name : `${name}: ${local}`)).join(', ')} } = ${id(dep)};`);
    return '';
  });
  const exported = [];
  code = code.replace(/^export\s+(const|let|function|class)\s+(\w+)/gm, (all, kind, name) => { exported.push([name, name]); return `${kind} ${name}`; });
  code = code.replace(/^export\s*\{([^}]*)\}\s*;?\n/gm, (all, list) => { exported.push(...names(list)); return ''; });
  if (/^\s*(import|export)\s/m.test(code)) throw new Error(`${path}: an import or export survived`);
  order.push(`// ---- ${relative(root, path)} ----\nconst ${id(path)} = (() => {\n${head.join('\n')}\n${code}\nreturn { ${exported.map(([local, name]) => (local === name ? name : `${name}: ${local}`)).join(', ')} };\n})();`);
}
visit(resolve(root, 'avalanche/src/main.js'));

let html = read('avalanche/index.html');
const swap = (from, to) => {
  if (!html.includes(from)) throw new Error(`avalanche/index.html no longer contains ${from}`);
  html = html.replace(from, () => to);
};
// the lettering goes inside the file too
const css = read('avalanche/style.css').replace(/url\("\.\.\/(vendor\/fonts\/[^"]+\.woff2)"\)/g, (all, path) => `url("data:font/woff2;base64,${readFileSync(resolve(root, path)).toString('base64')}")`);
if (/url\((?!"data:)/.test(css)) throw new Error('avalanche/style.css still points at another file');
swap('<link rel="stylesheet" href="style.css">', `<style>\n${css}</style>`);
swap('<script type="importmap">{ "imports": { "three": "../vendor/three/three.module.min.js" } }</script>\n', '');
// "</script" inside the code would end the tag early
const safe = (code) => code.replace(/<\/script/gi, '<\\/script');
swap('<script type="module" src="src/main.js"></script>', `<script>\n(() => {\n${safe(three())}\n${safe(order.join('\n'))}\n})();\n</script>`);
if (/<(script|link)[^>]+(src|href)=/.test(html)) throw new Error('the standalone file still points at another file');

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html);
console.log(`${out} (${Math.round(html.length / 1024)} kB)`);

import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const webDir = path.join(root, 'src/web');
const outDir = path.join(root, 'public');
const { default: esbuild } = await import('esbuild');
fs.mkdirSync(outDir, { recursive: true });
for (const name of ['app.js.map', 'app.css.map']) fs.rmSync(path.join(outDir, name), { force: true });
const result = await esbuild.build({
  entryPoints: [path.join(webDir, 'main.tsx')], bundle: true, minify: true, sourcemap: false,
  target: ['es2020'], format: 'iife', jsx: 'automatic', jsxImportSource: 'preact',
  define: { 'process.env.NODE_ENV': '"production"' }, outfile: path.join(outDir, 'app.js'), metafile: true, logLevel: 'warning',
});
const css = (await esbuild.transform(fs.readFileSync(path.join(webDir, 'styles.css'), 'utf8'), { loader: 'css', minify: true, target: 'es2020' })).code;
fs.writeFileSync(path.join(outDir, 'app.css'), css);
const hash = createHash('sha256').update(fs.readFileSync(path.join(outDir, 'app.js'))).update(css).digest('hex').slice(0, 12);
const html = fs.readFileSync(path.join(webDir, 'index.html'), 'utf8')
  .replace('<!--APP_CSS-->', `<link rel="stylesheet" href="/app.css?v=${hash}">`)
  .replace('<!--APP_JS-->', `<script src="/app.js?v=${hash}" defer></script>`);
fs.writeFileSync(path.join(outDir, 'index.html'), html);
fs.writeFileSync(path.join(outDir, 'sw.js'), fs.readFileSync(path.join(webDir, 'sw.js'), 'utf8').replaceAll('__BUILD__', hash));
console.log(`Pantok 3.0 · JS ${(Object.values(result.metafile.outputs).reduce((n, o) => n + o.bytes, 0) / 1024).toFixed(1)} kB · CSS ${(Buffer.byteLength(css) / 1024).toFixed(1)} kB · ${hash}`);

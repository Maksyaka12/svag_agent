// Bundles src/ into ../landing/js/swap/ (ESM, code-split: wallet code is its own chunk, loaded on "connect").
import { build } from 'esbuild';
import { rmSync } from 'node:fs';
const outdir = new URL('../site/js/swap/', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
rmSync(outdir, { recursive: true, force: true });
const r = await build({
  entryPoints: ['src/swap.js', 'src/agent-setup.js', 'src/token-swap.js', 'src/connect.js'], bundle: true, splitting: true, format: 'esm', outdir, minify: true, sourcemap: false, jsx: 'automatic', loader: { '.js': 'jsx' },
  target: ['es2020'], platform: 'browser', metafile: true, legalComments: 'linked', logLevel: 'warning',
  define: { 'process.env.NODE_ENV': '"production"', global: 'globalThis' },
});
for (const [f, o] of Object.entries(r.metafile.outputs)) if (f.endsWith('.js')) console.log((o.bytes / 1024).toFixed(1).padStart(8) + ' KB  ' + f.split('/').pop());

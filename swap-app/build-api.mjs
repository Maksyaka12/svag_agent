// Bundles the agent API (api/) into ONE self-contained Vercel function: ../site/api/v1.js (CommonJS, Node, no deps
// to install — the static site has no package.json). Run after changing api/ or src/routes.js / src/verify.js.
import { build } from 'esbuild';
const out = new URL('../site/api/v1.js', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
const r = await build({
  entryPoints: ['api/vercel.mjs'], bundle: true, format: 'cjs', platform: 'node', target: ['node20'], outfile: out, minify: true,
  legalComments: 'none', metafile: true, logLevel: 'warning',
  footer: { js: 'module.exports = module.exports.default;' },   // Vercel calls module.exports(req, res)
});
for (const [f, o] of Object.entries(r.metafile.outputs)) console.log((o.bytes / 1024).toFixed(1).padStart(8) + ' KB  ' + f);

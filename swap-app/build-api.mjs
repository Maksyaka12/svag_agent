// Bundles the agent API (api/) into ONE self-contained Vercel function: ../site/api/v1.js (CommonJS, Node, no deps
// to install — the static site has no package.json). Run after changing api/ or src/routes.js / src/verify.js.
import { build } from 'esbuild';
import fs from 'node:fs';
// words of the site for /about: FAQ (svagbot page) + story (home). Read from the pages, so the API never says something else
const page = (f) => fs.readFileSync(new URL('../site/' + f, import.meta.url), 'utf8'), clean = (h) => h.replace(/<a [^>]*basescan[^>]*>[^<]*<\/a>/g, '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, "'").replace(/\s+/g, ' ').trim();
const faq = [...page('svagbot.html').matchAll(/<details class="faq[^>]*><summary>(.*?)<\/summary><p>(.*?)<\/p>/gs)].map((m) => ({ q: clean(m[1]), a: clean(m[2]) }));
const day = (d) => d.slice(0, 10).split('-').reverse().join('.') + (d[10] === 'T' ? ' · ' + d.slice(11, 16) + ' UTC' : '');
const story = [...page('index.html').matchAll(/<time datetime="([^"]+)">[^<]*<\/time><p>(.*?)<\/p>/gs)].map((m) => ({ when: day(m[1]), what: clean(m[2]) }));
if (faq.length < 5 || story.length < 3) throw new Error('FAQ or story not found on the pages');
fs.writeFileSync(new URL('./api/site-text.json', import.meta.url), JSON.stringify({ faq, story }, null, 1));
const { llms } = await import('./api/llms.mjs');
const out = new URL('../site/api/v1.js', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
const r = await build({
  entryPoints: ['api/vercel.mjs'], bundle: true, format: 'cjs', platform: 'node', target: ['node20'], outfile: out, minify: true,
  legalComments: 'none', metafile: true, logLevel: 'warning',
  footer: { js: 'module.exports = module.exports.default;' },   // Vercel calls module.exports(req, res)
});
fs.writeFileSync(new URL('../site/llms.txt', import.meta.url), llms());   // the site map for agents, same registry
for (const [f, o] of Object.entries(r.metafile.outputs)) console.log((o.bytes / 1024).toFixed(1).padStart(8) + ' KB  ' + f);

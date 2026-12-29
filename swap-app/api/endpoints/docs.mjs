// svagbot.com/docs for agents. The text is written by docs/build.mjs from the same source as the pages.
import PAGES from '../docs.json' with { type: 'json' };
import { ApiError } from '../errors.mjs';
import { SITE } from '../feeds.mjs';
const url = (p) => SITE + (p.slug === 'index' ? '/docs' : '/docs/' + p.slug);
const row = (p) => ({ page: p.slug, title: p.title, section: p.section, summary: p.summary, url: url(p) });
export function docsList({ search } = {}) {
  const words = String(search || '').toLowerCase().split(/\s+/).filter(Boolean);
  const hits = PAGES.map((p) => { let s = 0; const t = p.title.toLowerCase(), d = p.summary.toLowerCase(), x = p.markdown.toLowerCase(); for (const w of words) { const n = (t.includes(w) ? 10 : 0) + (d.includes(w) ? 4 : 0) + (x.includes(w) ? 1 : 0); if (!n) return null; s += n; } return { p, s }; }).filter(Boolean);
  if (words.length) hits.sort((a, b) => b.s - a.s);
  return { site: SITE + '/docs', matched: hits.length, pages: hits.map((h) => row(h.p)), read: '/api/v1/docs/{page}' };
}
export function docsPage({ page }) {
  const p = PAGES.find((q) => q.slug === String(page).toLowerCase()); if (!p) throw new ApiError(404, 'not_found', 'no such docs page, see /api/v1/docs');
  return { ...row(p), markdown: p.markdown };
}
export const docsPages = () => PAGES.map(row);

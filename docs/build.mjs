// svagbot.com/docs: content/*.md → ../site/docs/*.html (+ the same pages as .md for agents, search.json) and
// ../swap-app/api/docs.json (API + MCP). Run: node build.mjs. Then `npm run build:api` in swap-app.
import fs from 'node:fs';
import { ROUTES } from '../swap-app/api/registry.mjs';
const here = (p) => new URL(p, import.meta.url), OUT = here('../site/docs/'), SITE = 'https://svagbot.com';
export const NAV = [
  ['Get Started', ['index', 'how-it-works', 'the-idea', 'quickstart', 'site-map', 'whats-live']],
  ['$SVAG', ['token', 'economy', 'holder-rewards', 'burns']],
  ['Trade and Earn', ['earn-stocks', 'how-to-trade', 'claude-maxxing', 'leaderboard', 'eligibility']],
  ['Svagbot Wallet', ['svagbot', 'connect', 'top-up-and-send', 'claim-fees', 'post-commands']],
  ['Launchpad Infrastructure', ['launch', 'launch-on-o1', 'launch-on-clanker', 'set-up-your-token', 'fees-and-split', 'manage-tokens']],
  ['For Agents', ['mcp', 'api', 'onchain-identity']],
  ['Help', ['faq', 'security', 'official-links']],
];
const pinsOf = JSON.parse(fs.readFileSync(here('pins.json'))), SLUGS = NAV.flatMap(([, s]) => s);
const files = fs.readdirSync(here('content/')).map((f) => f.slice(0, -3));
for (const f of files) if (!SLUGS.includes(f)) throw new Error('page not in the menu: ' + f);
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const slugify = (s) => s.toLowerCase().replace(/<[^>]+>|&\w+;/g, '').replace(/[^a-z0-9$]+/g, '-').replace(/\$/g, '').replace(/^-|-$/g, '');
// Title Case like Base Docs; names with their own spelling stay as they are
const SMALL = new Set(['a', 'an', 'the', 'and', 'or', 'of', 'to', 'in', 'on', 'for', 'with', 'by', 'at', 'from', 'as', 'within']);
const title = (t) => t.split(' ').map((w, i, all) => (/[@$`\d.]|\*|\[/.test(w) || (i && i < all.length - 1 && SMALL.has(w)) ? w : w.replace(/^["'(]*[a-z]/, (c) => c.toUpperCase()))).join(' ');
const IC = { flow: 'M4 6h6v5H4zM14 13h6v5h-6zM10 8.5h4.5a2.5 2.5 0 0 1 2.5 2.5v2', book: 'M5 5a2 2 0 0 1 2-2h12v15H7a2 2 0 0 0-2 2zM5 20a2 2 0 0 0 2 1h12v-3', coin: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM14.8 9.2A3 3 0 0 0 12 8c-1.6 0-2.8.8-2.8 2s1.2 1.7 2.8 2 2.8.8 2.8 2-1.200 2-2.800 2a3 3 0 0 1-2.800-1.200M12 6v2M12 16v2', chart: 'M4 4v16h16M8 14l4-4 3 3 5-6', rocket: 'M12 15l-3-3c1-4 4-8 10-8 0 6-4 9-7 11zM9 12H5l2-4h4M12 15v4l4-2v-4M6 16c-1.500 1-2 4-2 4s3-.5 4-2', plug: 'M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4', wallet: 'M4 7a2 2 0 0 1 2-2h11v3M4 7v10a2 2 0 0 0 2 2h14V8H6a2 2 0 0 1-2-1zM16 13.500h.01', gift: 'M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7S9 2 7 4s1 3 5 3zM12 7s3-5 5-3-1 3-5 3z', flame: 'M12 3c1 4 5 6 5 11a5 5 0 0 1-10 0c0-2 1-3 2-4 .5 1.500 1 2 2 2 0-3-1-5 1-9z', users: 'M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM3 20c0-4 3-6 6-6s6 2 6 6M16 4.500a3.500 3.500 0 0 1 0 6M17.500 14.500c2 .8 3.500 2.500 3.500 5.500', chat: 'M4 5h16v11H10l-4 4v-4H4z' };
const ICON = { 'how-it-works': 'flow', 'the-idea': 'book', token: 'coin', 'earn-stocks': 'chart', launch: 'rocket', mcp: 'plug', svagbot: 'wallet', 'claude-maxxing': 'gift', burns: 'flame', 'holder-rewards': 'users', connect: 'users', 'manage-tokens': 'wallet', 'launch-on-o1': 'chat', 'launch-on-clanker': 'chat', 'set-up-your-token': 'book', 'fees-and-split': 'chart', 'top-up-and-send': 'wallet', 'claim-fees': 'coin', 'post-commands': 'chat' };
const icon = (k) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${IC[ICON[k.split('#')[0]] || 'book']}"/></svg>`;
const NOTE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8v5M12 16v.01"/></svg>', WARN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4L2.500 20h19zM12 10v4M12 17v.01"/></svg>';
const X = '<svg class="x" viewBox="0 0 24 24" aria-hidden="true"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>';
const url = (s) => (s === 'index' ? '/docs' : '/docs/' + s);
const links = new Map(), anchors = new Map();   // checked after the build: every link must lead somewhere
function href(h, from) {
  if (/^https:\/\//.test(h)) return [h, !h.startsWith(SITE)];
  const [s, a] = h.split('#'); const to = s || from; if (!SLUGS.includes(to)) throw new Error(`${from}: broken link ${h}`);
  if (a) links.set(from + ' → ' + h, [to, a]); return [url(to) + (a ? '#' + a : ''), false];
}
function inline(t, from) {
  const keep = []; const hold = (h) => `\u0001${keep.push(h) - 1}\u0002`;
  t = t.replace(/`([^`]+)`/g, (_, c) => hold(`<code>${esc(c)}</code>`))
    .replace(/\{(o1|dexscreener|coingecko|basescan)\} /g, (_, k) => hold(`<img class="lg" src="/img/brand/${k}.png" width="24" height="24" alt="">`))   // {o1} = the logo before a name
    .replace(/\[\[(.)(.+?)\]\]/g, (_, k, l) => hold(`<strong>${esc(l.replace(/^\+ /, ''))}</strong>`))
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, l, h) => { const [u, ext] = href(h, from); return hold(`<a href="${esc(u)}"${ext ? ' target="_blank" rel="noopener"' : ''}>`) + l + hold('</a>'); });
  t = esc(t).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>');
  for (let i = 0; i < 3; i++) t = t.replace(/\u0001(\d+)\u0002/g, (_, n) => keep[n]);
  return t;
}
const kind = (c) => (/^0x/.test(c) ? 'Address' : /^https?:/.test(c) ? 'URL' : /^(claude|curl|npx) /.test(c) ? 'Terminal' : /^[{[]/.test(c) ? 'JSON' : 'Example');
const code = (c, name = kind(c)) => `<div class="code"><header><span>${esc(name)}</span><button type="button" class="copy" data-copy="${esc(c)}">Copy</button></header><pre><code>${esc(c)}</code></pre></div>`;
const BLOCKS = {
  ui(arg, body, c) {
    const m = pinsOf[arg]; if (!m) throw new Error(`${c.slug}: no picture ${arg}`); c.pics.add(arg);
    const items = body.filter((l) => /^\d+\. /.test(l)).map((l) => l.replace(/^\d+\. /, '')), text = body.filter((l) => l.trim() && !/^\d+\. /.test(l)).join(' ');
    if (items.length !== m.pins.length && items.length) throw new Error(`${c.slug}/${arg}: ${items.length} lines, ${m.pins.length} marks`);
    const marks = items.length ? m.pins.map(([x, y], i) => `<i class="pin" style="left:${x}%;top:${y}%">${i + 1}</i>`).join('') : '';
    const alt = (text || items.join(' ') || c.title).replace(/[*`[\]]|\([^)]*\)/g, '');
    return `<figure class="ui${m.w > 700 ? ' wide' : ''}"><div class="ui-box"><div class="ui-pic${m.cut ? ' cut' : ''}" style="max-width:${Math.round(Math.min(m.w, 740 * m.w / m.h))}px"><div class="ui-in"><img src="/docs/img/${arg}.webp" width="${m.w}" height="${m.h}" loading="lazy" alt="${esc(alt)}">${marks}</div></div></div>`
      + (items.length ? `<ol class="ui-list">${items.map((i) => `<li><span>${inline(i, c.slug)}</span></li>`).join('')}</ol>` : text ? `<figcaption>${inline(text, c.slug)}</figcaption>` : '') + '</figure>';
  },
  post: (arg, body) => { const t = body.join('\n').trim(); return `<div class="code post"><header><span>${X}Post on X</span><a href="https://x.com/intent/post?text=${encodeURIComponent(t)}" target="_blank" rel="noopener">Open on X</a><button type="button" class="copy" data-copy="${esc(t)}">Copy</button></header><pre><code>${esc(t).replace(/@\w+|\$[A-Za-z]{2,}/g, '<em>$&</em>')}</code></pre></div>`; },
  flow: (arg, body, c) => `<ol class="flow">${body.filter(Boolean).map((l) => { const [, t, d] = /^- (.+?): (.+)$/.exec(l); return `<li><b>${inline(title(t), c.slug)}</b><span>${inline(d, c.slug)}</span></li>`; }).join('')}</ol>`,
  route: (arg, body) => { const L = { o1: ['/img/brand/o1.png', 'Launchpad'], Clanker: ['/img/brand/clanker.svg', 'Launchpad'], 'Svag Launchpad interface': ['/img/svag-logo.png', 'Tokens from o1 and Clanker, launched through Svagbot on X, in one place'] }; return `<ol class="route">${body.filter(Boolean).map((l) => { const [, t, d] = /^- (.+?): (.+)$/.exec(l); return `<li><b>${esc(t)}</b><div>${d.split(' | ').map((x) => L[x] ? `<p class="pad"><img src="${L[x][0]}" alt="" width="36" height="36"><span><strong>${esc(x)}</strong>${L[x][1]}</span></p>` : `<p class="say">${X}<span>${esc(x).replace(/@\w+|\$[A-Za-z]{2,}/g, '<em>$&</em>')}</span></p>`).join('<i>or</i>')}</div></li>`; }).join('')}</ol>`; },
  steps(arg, body, c) { const s = []; for (const l of body) l.startsWith('# ') ? s.push([l.slice(2), []]) : s.at(-1)?.[1].push(l); return `<ol class="steps">${s.map(([h, b]) => `<li><h3>${inline(title(h), c.slug)}</h3>${render(b, c)}</li>`).join('')}</ol>`; },
  // questions that open on a click; they work without scripts, a link to #question opens it (js/docs.js)
  faq(arg, body, c) { const s = []; for (const l of body) l.startsWith('# ') ? s.push([l.slice(2), []]) : s.at(-1)?.[1].push(l); return `<div class="faq">${s.map(([h, b]) => { const id = slugify(h); c.qa.push([id, h]); return `<details id="${id}"><summary>${inline(h, c.slug)}</summary><div>${render(b, c)}</div></details>`; }).join('')}</div>`; },
  cards: (arg, body, c) => `<div class="cards">${body.filter(Boolean).map((l) => { const [, t, h, d] = /^- \[(.+?)\]\((.+?)\): (.+)$/.exec(l); return `<a href="${href(h, c.slug)[0]}">${icon(h)}<b>${esc(title(t))}</b><span>${esc(d)}</span></a>`; }).join('')}</div>`,
  live: () => `<div class="live" data-live hidden><div><b data-l="payouts"></b><span>Stock payouts sent</span></div><div><b data-l="wallets"></b><span>Traders rewarded</span></div><div><b data-l="tokens"></b><span>Tokens launched</span></div><div><b data-l="burned"></b><span>$SVAG burned</span></div></div>`,
  routes: () => `<div class="table"><table><thead><tr><th>Endpoint</th><th>MCP tool</th><th>What it gives</th></tr></thead><tbody>${ROUTES.map((r) => `<tr><td class="nw"><code>${r.method} ${esc(r.path)}</code></td><td class="nw"><code>${r.name}</code></td><td>${esc(r.title)}</td></tr>`).join('')}</tbody></table></div>`,
};
function render(lines, c) {
  const out = []; let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    let m;
    if ((m = /^:::(\w+) ?(.*)$/.exec(l))) { const b = []; let d = 1; i++; while (i < lines.length) { if (/^:::\w/.test(lines[i])) d++; else if (lines[i] === ':::' && --d === 0) break; b.push(lines[i++]); } if (i >= lines.length) throw new Error(`${c.slug}: ::: not closed`); i++; out.push(BLOCKS[m[1]](m[2], b, c)); continue; }
    if (l.startsWith('```')) { const b = []; i++; while (!lines[i].startsWith('```')) b.push(lines[i++]); i++; out.push(code(b.join('\n'))); continue; }
    if ((m = /^(##+) (.+)$/.exec(l))) { const id = slugify(m[2]), h2 = title(m[2]); c.heads.push([id, h2]); out.push(`<h2 id="${id}"><a href="#${id}">${inline(h2, c.slug)}</a></h2>`); i++; continue; }
    if (l.startsWith('|')) { const r = []; while (lines[i]?.startsWith('|')) r.push(lines[i++].slice(1, -1).split('|').map((x) => x.trim())); const head = r[0].some(Boolean); if (r.some((x) => x.length !== r[0].length)) throw new Error(c.slug + ': table row: ' + r[0].join('|')); const row = (x, t) => `<tr>${x.map((y) => `<${t}${short(y)}>${inline(y, c.slug)}</${t}>`).join('')}</tr>`; out.push(`<div class="table${head ? '' : ' facts'}"><table>${head ? `<thead>${row(r[0], 'th')}</thead>` : ''}<tbody>${r.slice(2).map((x) => row(x, 'td')).join('')}</tbody></table></div>`); continue; }
    if (l.startsWith('- ')) { const b = []; while (lines[i]?.startsWith('- ')) b.push(lines[i++].slice(2)); out.push(`<ul>${b.map((x) => `<li>${inline(x, c.slug)}</li>`).join('')}</ul>`); continue; }
    if (/^>!? /.test(l)) { const w = l[1] === '!', b = []; while (/^>!? /.test(lines[i] || '')) b.push(lines[i++].replace(/^>!? /, '')); out.push(`<div class="note${w ? ' warn' : ''}">${w ? WARN : NOTE}<p>${inline(b.join(' '), c.slug)}</p></div>`); continue; }
    const b = []; while (lines[i]?.trim() && !/^(:::|```|#|\||- |>!? )/.test(lines[i])) b.push(lines[i++]); out.push(`<p>${inline(b.join(' '), c.slug)}</p>`);
  }
  return out.join('\n');
}
// a short cell (a date, a name, a command) stays on one line on a computer
function short(y) { const t = y.replace(/\]\([^)]*\)/g, '').replace(/\{\w+\} |[[\]*`]/g, ''); return t && t.length <= (y.includes('`') ? 36 : 28) ? ' class="nw"' : ''; }
// the page as plain Markdown for agents: our own blocks become ordinary text
const plain = (md, slug) => md.replace(/^>! /gm, '> ').replace(/^:::ui (\w+)$/gm, '').replace(/^- It goes live on one launchpad: o1 \| Clanker$/m, '- It goes live on one launchpad: o1 or Clanker').replace(/^:::(post)$/gm, 'Post on X:').replace(/^:::live\n:::$/gm, 'Live numbers: https://svagbot.com/api/v1/project').replace(/^:::routes\n:::$/gm, () => ROUTES.map((r) => `- ${r.method} ${r.path} · MCP tool ${r.name}: ${r.title}`).join('\n')).replace(/^:::\w*.*$/gm, '').replace(/^# (.+)$/gm, '### $1')
  .replace(/\{(o1|dexscreener|coingecko|basescan)\} /g, '').replace(/\[\[(.)(.+?)\]\]/g, '"$2"').replace(/\]\((?!https:)([^)]+)\)/g, (_, h) => { const [s, a] = h.split('#'); return `](${SITE}${url(s || slug)}${a ? '#' + a : ''})`; }).replace(/\n{3,}/g, '\n\n').trim();

const pages = SLUGS.map((slug) => {
  const raw = fs.readFileSync(here(`content/${slug}.md`), 'utf8').replace(/\r/g, ''), m = /^---\ntitle: (.+)\ndesc: (.+)\n---\n([\s\S]*)$/.exec(raw); if (!m) throw new Error('front matter: ' + slug);
  const c = { slug, title: title(m[1]), desc: m[2].replace(/\[(.+?)\]\([^)]*\)/g, '$1'), lead: inline(m[2], slug), heads: [], qa: [], pics: new Set(), group: NAV.find(([, s]) => s.includes(slug))[0] };
  c.html = render(m[3].split('\n'), c); c.md = `# ${c.title}\n\n${c.desc}\n\n${plain(m[3], slug)}\n`; anchors.set(slug, new Set([...c.heads, ...c.qa].map((h) => h[0]))); return c;
});
for (const [k, [to, a]] of links) if (!anchors.get(to).has(a)) throw new Error('broken anchor: ' + k);
const pics = new Set(pages.flatMap((p) => [...p.pics])), have = fs.readdirSync(new URL('img/', OUT)).map((f) => f.replace('.webp', ''));
for (const p of pics) if (!have.includes(p)) throw new Error('picture missing: ' + p);

const v = Date.now().toString(36), menu = (cur) => NAV.map(([g, s]) => `<p>${esc(g)}</p><ul>${s.map((x) => { const p = pages.find((q) => q.slug === x); return `<li><a href="${url(x)}"${x === cur ? ' aria-current="page"' : ''}>${esc(p.title)}</a></li>`; }).join('')}</ul>`).join('');
const page = (p, i) => { const prev = pages[i - 1], next = pages[i + 1], t = p.slug === 'index' ? 'Sovereign Agent ($SVAG) · Svagbot Docs' : `${p.title} · Svagbot Docs`, u = SITE + url(p.slug); return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(t)}</title>
<meta name="description" content="${esc(p.desc)}">
<meta name="theme-color" content="#ffffff">
<link rel="canonical" href="${u}">
<link rel="alternate" type="text/markdown" href="/docs/${p.slug}.md">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Svagbot Docs">
<meta property="og:url" content="${u}">
<meta property="og:title" content="${esc(t)}">
<meta property="og:description" content="${esc(p.desc)}">
<meta property="og:image" content="${SITE}/og.jpg">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@svag_bot">
<link rel="icon" type="image/png" sizes="32x32" href="/img/favicon-32.png">
<link rel="apple-touch-icon" sizes="180x180" href="/img/apple-touch-icon.png">
<link rel="stylesheet" href="/css/docs.css?v=${v}">
<script src="/js/docs.js?v=${v}" defer></script>
</head>
<body>
<a class="skip" href="#main">skip to content</a>
<header class="top">
<button class="burger" type="button" aria-label="open menu" aria-expanded="false" aria-controls="side"><span></span><span></span></button>
<a class="logo" href="/docs"><img src="/img/favicon-32.png" width="30" height="30" alt=""><b>Svagbot</b><span>Docs</span></a>
<button class="find" type="button" data-find><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="9" cy="9" r="6"/><path d="M14 14l4 4"/></svg><span>Search...</span><kbd>Ctrl K</kbd></button>
<nav aria-label="site"><a class="hide-s" href="https://x.com/svag_bot" target="_blank" rel="noopener">@svag_bot</a><a class="open" href="/">Open Svagbot</a></nav>
</header>
<div class="shell${p.heads.length > 1 && !['index', 'api'].includes(p.slug) ? '' : ' full'}">
<nav class="side" id="side" aria-label="docs">${menu(p.slug)}</nav>
<main id="main">
<article>
<p class="group">${esc(p.group)}</p>
<div class="h"><h1>${esc(p.title)}</h1><button type="button" class="copypage" data-md="/docs/${p.slug}.md">Copy page</button></div>
<p class="lead">${p.lead}</p>
${p.html}
</article>
<nav class="pn" aria-label="next page">${prev ? `<a href="${url(prev.slug)}"><small>Previous</small>${esc(prev.title)}</a>` : '<span></span>'}${next ? `<a class="n" href="${url(next.slug)}"><small>Next</small>${esc(next.title)}</a>` : ''}</nav>
<footer><p>Not affiliated with Anthropic, Base, Coinbase, o1 or Clanker. Not financial advice. Tokenized stocks are only available in eligible jurisdictions outside of the U.S.</p><p><a href="/terms">Terms</a><a href="/docs/${p.slug}.md">This page as Markdown</a></p></footer>
</main>
${p.heads.length > 1 && !['index', 'api'].includes(p.slug) ? `<aside class="toc" aria-label="on this page"><p><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 4h12M2 8h8M2 12h10"/></svg>On this page</p><ul>${p.heads.map(([id, h]) => `<li><a href="#${id}">${inline(h, p.slug)}</a></li>`).join('')}</ul></aside>` : ''}
</div>
<dialog class="search" aria-label="search the docs"><input type="search" placeholder="Search the docs" autocomplete="off" aria-label="search"><ul></ul></dialog>
</body>
</html>
`; };
for (const f of fs.readdirSync(OUT)) if (/\.(html|md)$/.test(f)) fs.rmSync(new URL(f, OUT));
pages.forEach((p, i) => { fs.writeFileSync(new URL(p.slug + '.html', OUT), page(p, i)); fs.writeFileSync(new URL(p.slug + '.md', OUT), p.md); });
const text = (p) => p.md.replace(/\]\([^)]*\)/g, ']').replace(/[#*`|[\]>]|---/g, ' ').replace(/\s+/g, ' ');
fs.writeFileSync(new URL('search.json', OUT), JSON.stringify(pages.map((p) => ({ u: url(p.slug), t: p.title, g: p.group, d: p.desc, h: [...p.heads, ...p.qa], x: text(p) }))));
fs.writeFileSync(here('../swap-app/api/docs.json'), JSON.stringify(pages.map((p) => ({ slug: p.slug, title: p.title, section: p.group, summary: p.desc, markdown: p.md })), null, 1));
// sitemap: the block between the docs marks is ours
const sm = here('../site/sitemap.xml'), today = new Date().toISOString().slice(0, 10); let x = fs.readFileSync(sm, 'utf8').replace(/ *<!-- docs -->[\s\S]*?<!-- \/docs -->\n/, '');
x = x.replace('</urlset>', `  <!-- docs -->\n${pages.map((p) => `  <url><loc>${SITE}${url(p.slug)}</loc><lastmod>${today}</lastmod><priority>${p.slug === 'index' ? '0.9' : '0.6'}</priority></url>`).join('\n')}\n  <!-- /docs -->\n</urlset>`); fs.writeFileSync(sm, x);
console.log(pages.length + ' pages, ' + pics.size + ' pictures; unused: ' + (have.filter((h) => !pics.has(h)).join(', ') || 'none'));

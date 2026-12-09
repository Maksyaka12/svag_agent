// What a plain GET on /mcp returns. MCP clients talk to /mcp with POST; a browser or a curious agent doing GET gets:
//   Accept: text/html → a human page in the site style (how to connect + the tool list, built from the registry)
//   anything else     → a JSON description of the server and its tools (like docs.base.org/mcp does)
import { ROUTES } from './registry.mjs';
import { ELIGIBILITY } from './tokens.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function mcpDescription(origin, { version, instructions, tools }) {
  return { server: { name: 'svagbot', title: 'svagbot: trade $SVAG, earn stocks', version, transport: 'streamable-http', url: origin + '/mcp' },
    howToConnect: 'POST JSON-RPC to this URL (MCP streamable HTTP). Add it to your agent as a remote MCP server.',
    instructions, capabilities: { tools: { listChanged: false } }, tools: tools(), api: origin + '/api/v1', agentCard: origin + '/agent.json' };
}

export function mcpPage(origin) {
  const url = origin + '/mcp';
  const tools = ROUTES.map((r) => `
      <li class="tool">
        <div class="tool-top"><b>${esc(r.title)}</b><span class="tags"><span class="tag free">${r.price ? esc(r.price) : 'free'}</span>${r.geo ? '<span class="tag geo">not in the U.S.</span>' : ''}</span></div>
        <code class="tname">${esc(r.name)}</code>
        <p>${esc(r.summary)}</p>
      </li>`).join('');
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>svagbot MCP</title>
<meta name="description" content="Give your agent the svagbot MCP: trade $SVAG on Base and earn stocks.">
<link rel="icon" type="image/png" sizes="32x32" href="/img/favicon-32.png">
<style>
@font-face { font-family: "Inter"; src: url("/fonts/inter-latin-500-normal.woff2") format("woff2"); font-weight: 400 500; font-display: swap; }
@font-face { font-family: "Inter"; src: url("/fonts/inter-latin-800-normal.woff2") format("woff2"); font-weight: 700 900; font-display: swap; }
:root { --night:#050F3A; --deep:#001E94; --blue:#0066FF; --glow:#2F72FE; --lime:#B6F569; --white:#fff; --muted:#AFC2FF; --card:rgba(255,255,255,.06); --line:rgba(255,255,255,.14);
  --mono: ui-monospace, "JetBrains Mono", SFMono-Regular, Menlo, Consolas, monospace; }
* { box-sizing: border-box; }
html, body { margin: 0; background: var(--night); color: var(--white); font: 16px/1.55 "Inter", system-ui, sans-serif; }
body { background: radial-gradient(1200px 600px at 80% -10%, rgba(47,114,254,.35), transparent 60%), var(--night); min-height: 100vh; }
a { color: var(--lime); }
.wrap { max-width: 860px; margin: 0 auto; padding: 32px 16px 64px; }
.top { display: flex; align-items: center; gap: 12px; margin-bottom: 36px; }
.top img { width: 44px; height: 44px; image-rendering: pixelated; border-radius: 10px; }
.top a { color: var(--white); text-decoration: none; font-weight: 800; letter-spacing: .2px; }
.top .pill { margin-left: auto; font: 600 12px var(--mono); color: var(--night); background: var(--lime); padding: 4px 10px; border-radius: 999px; }
h1 { font-size: clamp(30px, 6vw, 48px); line-height: 1.08; margin: 0 0 14px; font-weight: 900; letter-spacing: -.5px; }
h1 span { color: var(--lime); }
.lead { color: var(--muted); font-size: 18px; margin: 0 0 28px; max-width: 640px; }
.urlbox { display: flex; gap: 8px; align-items: stretch; background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 8px; }
.urlbox code { flex: 1; min-width: 0; overflow-x: auto; white-space: nowrap; font: 600 17px var(--mono); padding: 10px 10px; color: var(--white); }
button.copy { border: 0; border-radius: 10px; background: var(--blue); color: var(--white); font: 700 14px "Inter", sans-serif; padding: 0 18px; cursor: pointer; }
button.copy:hover { background: var(--glow); }
h2 { font-size: 22px; margin: 44px 0 14px; }
.steps { display: grid; gap: 12px; grid-template-columns: minmax(0, 1fr); }
.step { background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 16px; }
.step b { display: block; margin-bottom: 6px; }
.step p { margin: 0 0 8px; color: var(--muted); }
pre { margin: 0; background: rgba(0,0,0,.35); border-radius: 10px; padding: 12px; overflow-x: auto; font: 13px/1.5 var(--mono); color: var(--white); }
.tools { list-style: none; padding: 0; margin: 0; display: grid; gap: 12px; grid-template-columns: minmax(0, 1fr); }
.tool { background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 16px; }
.tool-top { display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.tname { font: 13px var(--mono); color: var(--lime); }
.tool p { margin: 6px 0 0; color: var(--muted); font-size: 15px; }
.tags { display: flex; gap: 6px; flex-wrap: wrap; }
.tag { font: 600 11px var(--mono); padding: 3px 8px; border-radius: 999px; border: 1px solid var(--line); color: var(--muted); }
.tag.free { color: var(--night); background: var(--lime); border-color: var(--lime); }
.note { margin-top: 28px; color: var(--muted); font-size: 14px; }
.links { display: flex; gap: 18px; flex-wrap: wrap; margin-top: 18px; font-size: 14px; }
@media (max-width: 560px) { .urlbox { flex-direction: column; } button.copy { padding: 12px; } .lead { font-size: 16px; } }
</style></head>
<body><div class="wrap">
  <div class="top"><img src="/img/icon-512.png" alt=""><a href="/">svagbot</a><span class="pill">MCP · live</span></div>
  <h1>Give your agent <span>my tools</span> on Base</h1>
  <p class="lead">This is the svagbot MCP server. Add it to your agent and it can quote and trade $SVAG on Base, check live stats and see the stocks it earned. Trades built here earn 50% more stocks, same as on svagbot.com.</p>

  <div class="urlbox"><code id="mcp-url">${esc(url)}</code><button class="copy" type="button" data-copy="${esc(url)}">Copy</button></div>

  <h2>Connect</h2>
  <div class="steps">
    <div class="step"><b>Claude Code</b><pre>claude mcp add --transport http svagbot ${esc(url)}</pre></div>
    <div class="step"><b>Claude (desktop / web)</b><p>Settings → Connectors → Add custom connector → paste the URL above.</p></div>
    <div class="step"><b>Cursor and other MCP clients</b><pre>{ "mcpServers": { "svagbot": { "url": "${esc(url)}" } } }</pre></div>
    <div class="step"><b>Then just ask</b><p>“buy me $SVAG for 0.01 ETH” · “how many stocks did my wallet earn?” · “show $SVAG stats”</p></div>
  </div>

  <h2>Tools</h2>
  <ul class="tools">${tools}
  </ul>

  <p class="note">svagbot never holds your keys: swaps come back as unsigned transactions that your agent signs and sends itself. More tools ship here over time; your agent sees them automatically. ${esc(ELIGIBILITY)}.</p>
  <div class="links"><a href="/">svagbot.com</a><a href="/api/v1">API (JSON)</a><a href="/api/v1/openapi.json">OpenAPI</a><a href="/agent.json">agent card (ERC-8004)</a></div>
</div>
<script src="/js/mcp-page.js" defer></script>
</body></html>`;
}

// Small screenshot driver: a clean headless Chrome (own temp profile, no accounts) over the DevTools protocol. No packages.
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const BIN = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function browser(port = 9333) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-shots-'));
  const proc = spawn(BIN, ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + dir, '--no-first-run', '--hide-scrollbars', '--mute-audio', 'about:blank'], { stdio: 'ignore' });
  for (let i = 0; i < 40; i++) { try { await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); break; } catch { await sleep(250); } }
  return {
    async page({ width = 1360, height = 860, scale = 2, mobile = false } = {}) {
      const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
      const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
      let id = 0; const wait = new Map(), errors = [];
      ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { const w = wait.get(d.id); wait.delete(d.id); d.error ? w.no(new Error(d.error.message)) : w.ok(d.result); } else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text); };
      const send = (method, params = {}) => new Promise((ok, no) => { const k = ++id, t = setTimeout(() => { wait.delete(k); no(new Error('timeout ' + method)); }, 25000); wait.set(k, { ok: (v) => { clearTimeout(t); ok(v); }, no: (e) => { clearTimeout(t); no(e); } }); ws.send(JSON.stringify({ id, method, params })); });
      await send('Page.enable'); await send('Runtime.enable');
      const size = (w, h, m = mobile, s = scale) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: s, mobile: m });
      await size(width, height); await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      const js = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
      return { send, js, size, errors,
        async go(url, ms = 5000) { await send('Page.navigate', { url }); await sleep(ms); },
        /** clip = CSS selector (with padding) or nothing for the viewport */
        async shot(file, sel, pad = 16) {
          let clip; if (sel) { const r = await js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;e.scrollIntoView({block:'center',behavior:'instant'});const r=e.getBoundingClientRect();return{x:r.x+scrollX,y:r.y+scrollY,w:r.width,h:r.height,W:document.documentElement.clientWidth}})()`); if (!r || !r.w) throw new Error('no element ' + sel); await sleep(500);
            const x = Math.max(0, r.x - pad); clip = { x, y: Math.max(0, r.y - pad), width: Math.min(r.W - x, r.w + pad * 2), height: r.h + pad * 2, scale: 1 }; }
          const { data } = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip, captureBeyondViewport: true } : {}) }); fs.writeFileSync(file, Buffer.from(data, 'base64')); },
        close: () => { ws.close(); return fetch(`http://127.0.0.1:${port}/json/close/${t.id}`).catch(() => {}); } };
    },
    async close() { proc.kill(); await sleep(600); try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} } };
}

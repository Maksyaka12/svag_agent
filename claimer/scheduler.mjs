// Daily creator-fee claim + 50/50 split, always-on on Railway .
// Once a day at CLAIM_HOUR_UTC (default 10 = 12:00 Kyiv) runs `claim-split.mjs --auto` as a child process.
// claim-split only claims above CLAIM_MIN_ANTC and only splits what that claim brought in → a re-run the same day is harmless.
//   RUN_NOW=1 → also run once at start (first check).   DRY_RUN=1 → run without --auto (plan + simulate only).
// Off-schedule: every 5 min, if the payout reserve is low, the same child runs early — offschedule.mjs.
//   OFF_SCHEDULE_CLAIM=0 disables it. Both paths share one lock (`running`): never two claim runs at once.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseConfig, gate, fundsCheck, recordRun, parseSplits, runNote, readReserve, readClaimable, redact, AGENT_WALLET, fmtA } from './offschedule.mjs';

const CFG = parseConfig(process.env), HOUR = CFG.dailyHour;   // CLAIM_HOUR_UTC validated once (0–23, else 10)
const log = (...a) => console.log(new Date().toISOString(), '[claimer]', ...a);
let lastDay = null, running = false, child = null;
const WATCHDOG_MS = Math.max(1000, Number(process.env.OFF_WATCHDOG_MS) || 10 * 60e3);   // a claim + 2 transfers takes ~1 min; a hung o1/RPC call must not hold the lock forever (MEDIUM-2)

// alerts never carry RPC URLs (may hold an API key) or long hex blobs (security review 02.12, LOW-2)
async function alert(raw) {
  const msg = redact(raw);
  const tg = process.env.TELEGRAM_BOT_TOKEN, chat = process.env.TELEGRAM_CHAT_ID;
  if (tg && chat) { try { await fetch(`https://api.telegram.org/bot${tg}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: chat, text: `[svag claimer] ${msg}`.slice(0, 3900), disable_web_page_preview: true }), signal: AbortSignal.timeout(8000) }); } catch (e) {} }
  const url = process.env.ALERT_WEBHOOK; if (!url) return;
  try { await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ content: `[svag claimer] ${msg}`.slice(0, 1900) }), signal: AbortSignal.timeout(8000) }); } catch (e) {}
}

// → true if the child was started, false if another run holds the lock
function run(reason, { env = process.env, onClose } = {}) {
  if (running) return false; running = true;
  const args = ['claim-split.mjs', ...(process.env.DRY_RUN === '1' ? [] : ['--auto'])];
  log(`run (${reason}): node ${args.join(' ')}`);
  let p;
  try { p = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'], env }); }
  catch (e) { running = false; alert(`claim run (${reason}) could not start: ${e.message}`); return false; }
  let out = '', ended = false;
  const end = () => { if (ended) return false; ended = true; clearTimeout(dog); running = false; child = null; return true; };
  const dog = setTimeout(() => { alert(`claim run (${reason}) still running after ${WATCHDOG_MS / 60e3} min → stopped. Check the agent wallet for claimed-but-unsplit ANTc.`); try { p.kill('SIGKILL'); } catch (e) {} }, WATCHDOG_MS);
  child = p;
  p.on('error', (e) => { if (end()) alert(`claim run (${reason}) error: ${e.message}`); });
  p.stdout.on('data', (d) => { out += d; process.stdout.write(d); });
  p.stderr.on('data', (d) => { out += d; process.stderr.write(d); });
  p.on('close', (code) => {
    if (!end()) return; log(`exit ${code}`);
    if (onClose) { Promise.resolve().then(() => onClose(code, out)).catch((e) => alert(`off-schedule note failed: ${e.message}`)); return; }
    const done = out.match(/split [^\n]+/g);
    if (code !== 0) alert(`claim run failed (exit ${code}): ${out.trim().split('\n').slice(-2).join(' | ')}`);
    else if (done) alert(`claimed + split: ${done.join(' · ')}`);
  });
  return true;
}

// ---------- off-schedule refill ----------
const STATE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'state', 'offschedule.json');
let off = { lastRunAt: 0, day: null, runs: 0 }, checking = false;
try { off = { ...off, ...JSON.parse(readFileSync(STATE, 'utf8')) }; } catch (e) {}
const saveOff = () => { try { mkdirSync(path.dirname(STATE), { recursive: true }); writeFileSync(STATE, JSON.stringify(off)); } catch (e) {} };
const lastAlertAt = new Map();
const alertOnce = (key, msg, ms = 6 * 3600e3) => { if (Date.now() - (lastAlertAt.get(key) || 0) < ms) return; lastAlertAt.set(key, Date.now()); alert(msg); };
let lib = null; // lib-o1.mjs is loaded lazily (it imports viem; reads only — the key is used by the child process)
async function checkOffSchedule() {
  if (checking) return; checking = true;
  try {
    lib ||= await import('./lib-o1.mjs');
    const now = Date.now();
    const before = await readReserve({ pub: lib.pub, url: process.env.RESERVE_URL, now, maxAgeMs: CFG.signalMaxAgeMs });
    const g = gate({ now, cfg: CFG, state: off, running, reserve: before.reserve });
    if (!g.go) { if (g.why !== 'reserve ok' && g.why !== 'daily window') log(`off-schedule: skip — ${g.why} · reserve ${fmtA(before.reserve)} ANTc [${before.src}]`); return; }
    const [claimable, eth] = await Promise.all([readClaimable({ api: lib.api }), lib.pub.getBalance({ address: AGENT_WALLET })]);
    const f = fundsCheck({ cfg: CFG, claimable, eth });
    if (!f.go) { log(`off-schedule: skip — ${f.why}`); if (f.alert) alertOnce('gas', `off-schedule claim skipped: ${f.why} (reserve ${fmtA(before.reserve)} ANTc)`); return; }
    const dry = process.env.DRY_RUN === '1';
    const started = run('off-schedule', { env: { ...process.env, CLAIM_MIN_ANTC: fmtA(CFG.minClaim) }, onClose: async (code, out) => {
      let after = null; try { after = await readReserve({ pub: lib.pub, url: process.env.RESERVE_URL, now: Date.now(), maxAgeMs: CFG.signalMaxAgeMs }); } catch (e) {}
      alert(runNote({ dry, before, after, splits: parseSplits(out), code }));
    } });
    if (started) { off = recordRun(off, now); saveOff(); }
  } catch (e) {
    alertOnce('err:' + (e.message || '').slice(0, 60), `off-schedule check failed, nothing sent: ${(e.shortMessage || e.message || String(e)).slice(0, 300)}`, 3600e3);
  } finally { checking = false; }
}

log(`start · daily at ${String(HOUR).padStart(2, '0')}:00 UTC · ${process.env.DRY_RUN === '1' ? 'DRY RUN' : 'auto (executes)'}`);
log(`off-schedule: ${CFG.enabled ? `on · reserve < ${fmtA(CFG.minReserve)} ANTc, claimable ≥ ${fmtA(CFG.minClaim)} ANTc, cooldown ${CFG.cooldownMs / 60e3} min, max ${CFG.maxPerDay}/day` : 'off (OFF_SCHEDULE_CLAIM=0)'} · reserve source ${process.env.RESERVE_URL ? 'worker + balance' : 'balance only'}`);
for (const w of CFG.warnings) log('config warning:', w);
if (process.env.RUN_NOW === '1') { lastDay = new Date().toISOString().slice(0, 10); run('start'); }
setInterval(() => {
  const now = new Date(), day = now.toISOString().slice(0, 10);
  if (now.getUTCHours() === HOUR && lastDay !== day && run('daily')) lastDay = day;   // lock busy → retry next minute
}, 60_000);
const CHECK_MS = Math.max(1000, Number(process.env.OFF_CHECK_MS) || 5 * 60_000), FIRST_MS = Math.max(0, Number(process.env.OFF_FIRST_CHECK_MS ?? 11 * 60_000)); // test hooks · first check 11 min after start (> watchdog): an old container's run is over by then
if (CFG.enabled) { setTimeout(checkOffSchedule, FIRST_MS); setInterval(checkOffSchedule, CHECK_MS); }
// SIGTERM (deploy/restart): let a running claim finish its split before exiting (MEDIUM-1), at most 90 s
process.on('SIGTERM', async () => { log('SIGTERM'); for (let i = 0; child && i < 180; i++) await new Promise((r) => setTimeout(r, 500)); if (child) alert('SIGTERM while a claim run was still going after 90 s — check the agent wallet for claimed-but-unsplit ANTc'); process.exit(0); });

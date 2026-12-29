// Write-ahead ledger (P3) on SQLite (node:sqlite, built into Node ≥ 22.13). One file per mode: dryrun.db / live.db.
// Every state change is one SQL transaction, so a crash never leaves "paid but not recorded".
import { DatabaseSync } from 'node:sqlite';

export function openDb(file) {
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
    CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);
    CREATE TABLE IF NOT EXISTS trades (key TEXT PRIMARY KEY, block INTEGER, block_hash TEXT, tx TEXT, side TEXT, trader TEXT,
      account_type TEXT, antc_leg TEXT, fee_ours TEXT, rebate TEXT, status TEXT, via_site INTEGER, created_at TEXT);
    CREATE INDEX IF NOT EXISTS trades_trader ON trades(trader);
    -- status: dry-run | signed (written BEFORE broadcast) | sent | confirmed | failed | unknown
    CREATE TABLE IF NOT EXISTS payouts (id INTEGER PRIMARY KEY AUTOINCREMENT, to_addr TEXT, amount TEXT, day TEXT, status TEXT,
      nonce INTEGER, tx_hash TEXT, raw_tx TEXT, note TEXT, created_at TEXT, updated_at TEXT);
    CREATE INDEX IF NOT EXISTS payouts_to ON payouts(to_addr);
    -- wallets never paid again automatically: ANTc policy rejected (no retries) or sanctions hit
    CREATE TABLE IF NOT EXISTS blocked (addr TEXT PRIMARY KEY, reason TEXT, at TEXT);`);
  // migration (site bonus, 01.12.2026): additive columns only, safe on an existing live DB. Old rows keep NULL
  // (= indexed before the bonus, rebate at REBATE_BPS of that time); new rows store the rate actually applied.
  //   site = strict site-trade check (lib/site.mjs), site_why = reason, bps = rebate rate applied to fee_ours
  const cols = new Set(db.prepare('PRAGMA table_info(trades)').all().map((c) => c.name));
  for (const [c, type] of [['site', 'INTEGER'], ['site_why', 'TEXT'], ['bps', 'INTEGER']]) if (!cols.has(c)) db.exec(`ALTER TABLE trades ADD COLUMN ${c} ${type}`);
  const now = () => new Date().toISOString();
  const q = (sql) => db.prepare(sql);
  const tx = (fn) => { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
  const S = {
    getMeta: q('SELECT v FROM meta WHERE k=?'), setMeta: q('INSERT INTO meta(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v'),
    delMeta: q('DELETE FROM meta WHERE k=?'),
    addTrade: q(`INSERT OR IGNORE INTO trades (key, block, block_hash, tx, side, trader, account_type, antc_leg, fee_ours, rebate, status, via_site, created_at, site, site_why, bps)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`),
    creditedSince: q(`SELECT COALESCE(SUM(CAST(rebate AS INTEGER)),0) s, MIN(created_at) first FROM trades WHERE status='ok' AND created_at >= ?`),
    firstTrade: q(`SELECT MIN(created_at) t FROM trades`),
    inFlight: q(`SELECT COALESCE(SUM(CAST(amount AS INTEGER)),0) s FROM payouts WHERE status IN ('signed','sent')`),
    dayStats: q(`SELECT COUNT(*) n, COALESCE(SUM(CAST(antc_leg AS INTEGER)),0) vol, COALESCE(SUM(CASE WHEN status='ok' THEN CAST(rebate AS INTEGER) ELSE 0 END),0) reb,
      COALESCE(SUM(site),0) siteN, COALESCE(SUM(CASE WHEN site=1 THEN CAST(antc_leg AS INTEGER) ELSE 0 END),0) siteVol,
      COALESCE(SUM(CASE WHEN site=1 AND status='ok' THEN CAST(rebate AS INTEGER) ELSE 0 END),0) siteReb,
      COALESCE(SUM(CASE WHEN site=1 AND bps > ? THEN 1 ELSE 0 END),0) bonusN
      FROM trades WHERE substr(created_at,1,10)=?`),
    payoutsDay: q(`SELECT COUNT(*) n, COALESCE(SUM(CAST(amount AS INTEGER)),0) s FROM payouts WHERE day=? AND status IN ('dry-run','signed','sent','confirmed','unknown')`),
    sandwich: q(`UPDATE trades SET status='excluded-sandwich' WHERE status='ok' AND (block, trader) IN
      (SELECT block, trader FROM trades WHERE trader IS NOT NULL AND block BETWEEN ? AND ? GROUP BY block, trader HAVING COUNT(DISTINCT side) > 1 OR COUNT(DISTINCT tx) < COUNT(*))`),
    credits: q(`SELECT lower(trader) a, SUM(CAST(rebate AS INTEGER)) s FROM trades WHERE status='ok' GROUP BY lower(trader)`),
    debits: q(`SELECT lower(to_addr) a, SUM(CAST(amount AS INTEGER)) s FROM payouts WHERE status IN ('dry-run','signed','sent','confirmed','unknown') GROUP BY lower(to_addr)`),
    paidDayWallet: q(`SELECT lower(to_addr) a, SUM(CAST(amount AS INTEGER)) s FROM payouts WHERE day=? AND status IN ('dry-run','signed','sent','confirmed','unknown') GROUP BY lower(to_addr)`),
    countSince: q(`SELECT COUNT(*) n FROM payouts WHERE created_at >= ? AND status IN ('dry-run','signed','sent','confirmed','unknown')`),
    addPayout: q(`INSERT INTO payouts (to_addr, amount, day, status, nonce, tx_hash, raw_tx, note, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)`),
    setPayout: q(`UPDATE payouts SET status=?, note=COALESCE(?, note), updated_at=? WHERE id=?`),
    open: q(`SELECT * FROM payouts WHERE status IN ('signed','sent') ORDER BY id`),
    maxNonce: q(`SELECT MAX(nonce) n FROM payouts WHERE nonce IS NOT NULL`),
    block: q('INSERT OR IGNORE INTO blocked VALUES (?,?,?)'), blocked: q('SELECT addr FROM blocked'),
  };
  return {
    raw: db, tx, now,
    meta: (k, d = null) => S.getMeta.get(k)?.v ?? d,
    setMeta: (k, v) => S.setMeta.run(k, String(v)), delMeta: (k) => S.delMeta.run(k),
    addTrade: (t) => S.addTrade.run(t.key, t.block, t.blockHash, t.tx, t.side, t.trader, t.accountType, t.antcLeg, t.feeOurs, t.rebate, t.status, t.viaSite ? 1 : 0, now(),
      t.site ? 1 : 0, t.siteWhy ?? null, t.bps ?? null),
    // rebates credited (status ok) since an ISO time, and when the ledger started (for the reserve threshold)
    creditedSince: (iso) => { const r = S.creditedSince.get(iso); return { sum: BigInt(r.s), first: r.first }; },
    firstTrade: () => S.firstTrade.get().t,
    inFlight: () => BigInt(S.inFlight.get().s),
    dayStats: (day, baseBps) => { const r = S.dayStats.get(Number(baseBps), day), p = S.payoutsDay.get(day);
      return { trades: r.n, vol: BigInt(r.vol), rebates: BigInt(r.reb), siteTrades: r.siteN, siteVol: BigInt(r.siteVol), siteRebates: BigInt(r.siteReb), bonusTrades: r.bonusN, payouts: p.n, paid: BigInt(p.s) }; },
    markSandwiches: (from, to) => S.sandwich.run(from, to).changes,
    // pending per wallet = all valid credits − all payouts that left (or may have left) the wallet
    pending() {
      const m = new Map(S.credits.all().map((r) => [r.a, BigInt(r.s)]));
      for (const r of S.debits.all()) m.set(r.a, (m.get(r.a) || 0n) - BigInt(r.s));
      return m;
    },
    paidToday: (day) => new Map(S.paidDayWallet.all(day).map((r) => [r.a, BigInt(r.s)])),
    payoutsSince: (iso) => S.countSince.get(iso).n,
    addPayout: (p) => Number(S.addPayout.run(p.to, p.amount.toString(), p.day, p.status, p.nonce ?? null, p.txHash ?? null, p.rawTx ?? null, p.note ?? null, now(), now()).lastInsertRowid),
    setPayout: (id, status, note = null) => S.setPayout.run(status, note, now(), id),
    openPayouts: () => S.open.all(),
    maxNonce: () => S.maxNonce.get().n,
    blockWallet: (a, reason) => S.block.run(a.toLowerCase(), reason, now()),
    blocked: () => new Set(S.blocked.all().map((r) => r.addr)),
  };
}

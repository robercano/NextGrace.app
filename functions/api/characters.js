// PUT /api/characters → upsert character summaries for the logged-in user. Body: { characters: [{ char_key, name, level, class, playtime, summary }] }
import { handler, readJson, json, bad } from "../_lib.js";
import { syncUser } from "../_oauth.js";
// The summary is built by the browser (Cloud.summarize) and cannot be verified against the save, so it is bounded here: a real
// character never exceeds these sizes, and a fabricated one must not be able to inflate the advisor's prompt.
// A finished character (Gabriell, level 220) has ~450 weapons, 150 talismans, 200 spells, 170 ashes, 230 key items, 2200 ids: 135 KB.
const SESSION_H = 3; // history: uploads closer than this to the last snapshot belong to the same play session
const CAPS = { weapons: 900, talismans: 200, spells: 14, spellsOwned: 300, ashes: 450, keyItems: 400, spentItems: 200, armor: 800, haveKeys: 4000 }, STR = 80, MAX_BYTES = 320 * 1024;
function sanitizeSummary(S) {
  if (!S || typeof S !== "object" || Array.isArray(S)) return {};
  const str = v => typeof v === "string" ? v.slice(0, STR) : v;
  const out = {};
  for (const [k, v] of Object.entries(S)) {
    if (Array.isArray(v)) out[k] = v.slice(0, CAPS[k] || 500).map(x => typeof x === "string" ? str(x) : (x && typeof x === "object" && !Array.isArray(x)) ? Object.fromEntries(Object.entries(x).slice(0, 12).map(([a, b]) => [a.slice(0, 16), typeof b === "string" ? str(b) : (b && typeof b === "object") ? JSON.parse(JSON.stringify(b).slice(0, 200) || "null") : b])) : (typeof x === "number" ? x : null));
    else if (v && typeof v === "object") out[k] = Object.fromEntries(Object.entries(v).slice(0, 40).map(([a, b]) => [a.slice(0, 64), Array.isArray(b) ? b.slice(0, 1500).map(x => typeof x === "string" ? str(x) : x) : typeof b === "string" ? str(b) : (b && typeof b === "object") ? Object.fromEntries(Object.entries(b).slice(0, 40).map(([c, d]) => [c.slice(0, 64), typeof d === "string" ? str(d) : d])) : b]));
    else out[k] = str(v);
  }
  let json = JSON.stringify(out);
  if (json.length > MAX_BYTES) { for (const k of ["ashes", "keyItems", "spellsOwned", "armor", "weapons", "talismans"]) { if (json.length <= MAX_BYTES) break; if (Array.isArray(out[k])) out[k] = out[k].slice(0, Math.ceil(out[k].length / 2)); json = JSON.stringify(out); } }
  return out;
}
export const onRequestPut = handler(async context => {
  // the sheet (session cookie) or the desktop companion (Bearer token with the "sync" scope, companion/nextgrace-sync.mjs)
  const u = await syncUser(context);
  if (!u) return json({ error: /^Bearer /i.test(context.request.headers.get("authorization") || "") ? "this token cannot upload characters (scope)" : "login required" }, /^Bearer /i.test(context.request.headers.get("authorization") || "") ? 403 : 401);
  const body = await readJson(context.request, 2 * 1024 * 1024);
  const list = Array.isArray(body.characters) ? body.characters.slice(0, 10) : [];
  const stmts = [], stale = []; let skipped = 0;
  for (const c of list) if (!/^\d+:\d$/.test(c.char_key || "")) return bad("bad char_key");
  // An older save (less playtime than the stored summary: a Steam Cloud copy that has not caught up with the PC, another
  // PC…) is not stored: it would undo the newer upload and put a negative session in the diary. The caller is told (stale).
  const own = list.filter(c => c.char_key.startsWith(u.steamid + ":")).map(c => c.char_key);
  const known = new Map(); if (own.length) { const { results } = await context.env.DB.prepare(`SELECT char_key, name, playtime, updated_at FROM characters WHERE char_key IN (${own.map(() => "?").join(",")})`).bind(...own).all(); for (const r of results) known.set(r.char_key, r); }
  for (const c of list) {
    // A character belongs to the Steam account that owns the save file (char_key = "<steamid>:<slot>").
    if (!c.char_key.startsWith(u.steamid + ":")) { skipped++; continue; }
    // same name only: a new character in that slot starts again from 0
    const k = known.get(c.char_key); if (k && (c.playtime | 0) < (k.playtime | 0) && String(c.name || "").slice(0, 32) === k.name) { stale.push({ char_key: c.char_key, name: String(c.name || "").slice(0, 32), playtime: c.playtime | 0, stored: k.playtime | 0, updated_at: k.updated_at }); continue; }
    stmts.push(context.env.DB.prepare("INSERT INTO characters (char_key, owner, name, level, class, playtime, summary, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now')) ON CONFLICT(char_key) DO UPDATE SET owner = excluded.owner, name = excluded.name, level = excluded.level, class = excluded.class, playtime = excluded.playtime, summary = excluded.summary, updated_at = datetime('now') WHERE characters.owner = excluded.owner")
      .bind(c.char_key, u.steamid, String(c.name || "").slice(0, 32), c.level | 0, String(c.class || "").slice(0, 32), c.playtime | 0, JSON.stringify(sanitizeSummary(c.summary))));
  }
  if (stmts.length) await context.env.DB.batch(stmts);
  // session diary: keep a compact snapshot whenever the playtime moved (one row per play session, not per upload)
  try {
    await context.env.DB.prepare("CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY AUTOINCREMENT, char_key TEXT NOT NULL, playtime INTEGER, snap TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))").run();
    await context.env.DB.prepare("CREATE INDEX IF NOT EXISTS history_char ON history(char_key, id)").run();
    const hist = [];
    for (const c of list) {
      if (!c.char_key.startsWith(u.steamid + ":") || stale.some(x => x.char_key === c.char_key)) continue;
      const S = c.summary || {}, p = S.progress || {};
      const snap = { level: c.level | 0, playtime: c.playtime | 0, deaths: S.deaths | 0, runes: S.totalRunes | 0, stats: S.stats || null, graces: p.graces || [], bosses: p.bosses || [], items: S.itemCount | 0,
        weapons: (S.weapons || []).filter(w => w.lvl > 0).map(w => [w.n + (w.inf ? " (" + w.inf + ")" : ""), w.lvl]), flasks: S.flasks || null, spells: (S.spellsOwned || []).length, talismans: (S.talismans || []).length };
      // the desktop companion uploads on every game save: within SESSION_H of the last snapshot it is the same play session, so
      // that row is updated instead of adding one per autosave (the diary compares consecutive rows)
      const last = await context.env.DB.prepare("SELECT id, playtime, created_at > datetime('now', ?) AS recent FROM history WHERE char_key = ? ORDER BY id DESC LIMIT 1").bind(`-${SESSION_H} hours`, c.char_key).first();
      if (last && snap.playtime <= last.playtime) continue; // same session, or an older save: never a negative diary entry
      if (last && last.recent && snap.playtime > last.playtime) hist.push(context.env.DB.prepare("UPDATE history SET playtime = ?, snap = ? WHERE id = ?").bind(snap.playtime, JSON.stringify(snap), last.id));
      else hist.push(context.env.DB.prepare("INSERT INTO history (char_key, playtime, snap) VALUES (?, ?, ?)").bind(c.char_key, snap.playtime, JSON.stringify(snap)));
    }
    if (hist.length) await context.env.DB.batch(hist);
  } catch (e) { console.error("history", e); }
  return json({ ok: true, count: stmts.length, skipped, stale: stale.length ? stale : undefined, reason: skipped ? "characters from another Steam account are not synced" : undefined });
});

// The character sheet as the browser keeps it after reading a save (Pipeline.slim: enriched inventory with quantities,
// equipment, progress, quests…; never the .sl2), gzip-compressed JSON, so another device of the same account can show it.
//   GET /api/sheets              → { sheets: [{ char_key, playtime, size, updated_at }] } of the logged-in account
//   GET /api/sheet/:char_key     → the gzip bytes (owner only)
//   PUT /api/sheet/:char_key     body: gzip bytes, header x-playtime. The sheet (session) or the desktop companion (Bearer, scope sync).
// A newer upload replaces the row; an older playtime than the stored one is ignored (a stale browser must not undo the PC).
import { handler, requireUser, json, bad } from "../../_lib.js";
import { syncUser } from "../../_oauth.js";
export const MAX_SHEET = 1536 * 1024; // compressed; a finished level-220 character is ~60 KB
export async function ensureSheets(env) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS sheets (char_key TEXT PRIMARY KEY, owner TEXT NOT NULL, playtime INTEGER, data BLOB NOT NULL, size INTEGER, updated_at TEXT NOT NULL DEFAULT (datetime('now')))").run();
}
const ckOf = context => { const ck = decodeURIComponent(context.params.char_key || ""); if (!/^\d+:\d$/.test(ck)) throw bad("bad char_key"); return ck; };

export const onRequestGet = handler(async context => {
  const u = await requireUser(context), ck = ckOf(context); await ensureSheets(context.env);
  const row = await context.env.DB.prepare("SELECT owner, playtime, data, updated_at FROM sheets WHERE char_key = ?").bind(ck).first();
  if (!row || row.owner !== u.steamid) return bad("no sheet", 404);
  return new Response(new Uint8Array(row.data), { headers: { "content-type": "application/octet-stream", "x-playtime": String(row.playtime | 0), "x-updated-at": row.updated_at, "cache-control": "no-store" } });
});

export const onRequestPut = handler(async context => {
  const u = await syncUser(context); if (!u) return json({ error: "login required" }, 401);
  const ck = ckOf(context); if (!ck.startsWith(u.steamid + ":")) return bad("not your character", 403);
  const len = +(context.request.headers.get("content-length") || 0); if (len > MAX_SHEET) return bad("sheet too large", 413);
  const buf = new Uint8Array(await context.request.arrayBuffer());
  if (buf.length > MAX_SHEET) return bad("sheet too large", 413);
  if (buf.length < 18 || buf[0] !== 0x1f || buf[1] !== 0x8b) return bad("gzip expected");
  const playtime = Math.max(0, +(context.request.headers.get("x-playtime") || 0) | 0);
  await ensureSheets(context.env);
  // the summary decides: when PUT /api/characters accepted this playtime (a new character in the slot starts again from 0) the sheet follows it
  const cur = await context.env.DB.prepare("SELECT playtime FROM characters WHERE char_key = ? AND owner = ?").bind(ck, u.steamid).first();
  const force = cur && (cur.playtime | 0) === playtime ? 1 : 0;
  const r = await context.env.DB.prepare("INSERT INTO sheets (char_key, owner, playtime, data, size, updated_at) VALUES (?, ?, ?, ?, ?, datetime('now')) ON CONFLICT(char_key) DO UPDATE SET data = excluded.data, size = excluded.size, playtime = excluded.playtime, updated_at = datetime('now') WHERE sheets.owner = excluded.owner AND (excluded.playtime >= COALESCE(sheets.playtime, 0) OR ? = 1)")
    .bind(ck, u.steamid, playtime, buf, buf.length, force).run();
  return json({ ok: true, stored: !!(r.meta && r.meta.changes) });
});

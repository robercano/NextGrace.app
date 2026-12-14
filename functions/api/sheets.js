// GET /api/sheets → the account's stored character sheets (metadata only; see api/sheet/[char_key].js)
import { handler, requireUser, json } from "../_lib.js";
import { ensureSheets } from "./sheet/[char_key].js";
export const onRequestGet = handler(async context => {
  const u = await requireUser(context); await ensureSheets(context.env);
  const { results } = await context.env.DB.prepare("SELECT char_key, playtime, size, updated_at FROM sheets WHERE owner = ? ORDER BY char_key").bind(u.steamid).all();
  return json({ sheets: results });
});

// MCP server (Streamable HTTP, JSON responses) at /mcp: lets an MCP client (claude.ai connectors, Claude Desktop, …) read a
// user's characters and write routes on their map, on the user's own subscription. Auth: OAuth bearer tokens issued by
// functions/_oauth.js (identity = the site's Steam login). Only JSON-RPC over POST; GET (server-initiated streams) is not offered.
//
// Tools (all take char_key from list_characters unless noted): list_characters · get_character · get_report · pending_bosses ·
// pending_graces · owned_items · missing_items · find_places · get_route · set_route · add_stop · mark_stop · clear_route
//
// Spoiler-free mode (the site's menu switch, stored in the account: functions/_spoilers.js): get_character, pending_bosses,
// pending_graces, missing_items and find_places leave out what the character has not discovered (counted as hidden), the
// initialize instructions say so and every tool answer ends with MCP_NOTE.
import { json } from "./_lib.js";
import { bearerUser } from "./_oauth.js";
import { buildContext } from "./api/advice/[char_key].js";
import { getProfile } from "./_profile.js";
import { noSpoil, loadFog, MCP_NOTE } from "./_spoilers.js";
import { stopIndex, cleanStops, getRoute, putRoute, ensureRoutes, MAX_STOPS } from "./_routes.js";

const PROTOCOL = "2025-06-18", VERSION = "1.0";
const CATALOG_CATS = new Set(["melee_armaments", "ranged_and_catalysts", "shields", "head", "chest", "arms", "legs", "talismans", "ashes_of_war", "ashes", "sorceries", "incantations", "key_items"]);
const INFUSIONS = ["", "Heavy", "Keen", "Quality", "Fire", "Flame Art", "Lightning", "Sacred", "Magic", "Cold", "Poison", "Blood", "Occult"];
const CAT_LABEL = { melee_armaments: "weapon", ranged_and_catalysts: "ranged/catalyst", shields: "shield", head: "helm", chest: "chest armor", arms: "gauntlets", legs: "greaves", talismans: "talisman", ashes_of_war: "ash of war", ashes: "spirit ash", sorceries: "sorcery", incantations: "incantation", key_items: "key item" };

const TOOLS = [
  { name: "list_characters", description: "The user's Elden Ring characters known to Next Grace (summaries uploaded from their save). Returns char_key, name, class, level, playtime and when the summary was last updated. Call this first.", inputSchema: { type: "object", properties: {} } },
  { name: "get_character", description: "Full state of one character as the site's advisor sees it: the player profile (how they want to play: speedrun, completionist, no-hit, permadeath… follow it when advising), attributes, HP/FP, flasks, equipped gear and equip load, usable weapons with real requirements and scaling, armor owned by slot with weights, talismans, spells, spirit ashes, smithing stones, bosses and graces by region, last grace, and an indicative progression table. Big (10–30k characters); call once per conversation.", inputSchema: { type: "object", properties: { char_key: { type: "string" } }, required: ["char_key"] } },
  { name: "get_report", description: "The latest report the site's advisor wrote for this character (Markdown) and when.", inputSchema: { type: "object", properties: { char_key: { type: "string" } }, required: ["char_key"] } },
  { name: "pending_bosses", description: "Bosses not yet defeated, grouped by region (main bosses, field bosses, remembrance holders). Optional region filter (substring, e.g. 'Caelid').", inputSchema: { type: "object", properties: { char_key: { type: "string" }, region: { type: "string" } }, required: ["char_key"] } },
  { name: "pending_graces", description: "Sites of grace not yet discovered, by region. Optional region filter (substring).", inputSchema: { type: "object", properties: { char_key: { type: "string" }, region: { type: "string" } }, required: ["char_key"] } },
  { name: "owned_items", description: "Items the character owns (inventory and chest), by category: weapons (with upgrade level), armor (helms, chest armor, gauntlets, greaves, with weight), talismans, ashes, spells, key items. Filter by category (weapon, shield, armor, helm, chest, gauntlets, greaves, talisman, ash of war, spirit ash, sorcery, incantation, key item), by a text query on the name, and limit (default 60). For armor this is the full list; get_character only names the equipped set.", inputSchema: { type: "object", properties: { char_key: { type: "string" }, category: { type: "string" }, query: { type: "string" }, limit: { type: "integer" } }, required: ["char_key"] } },
  { name: "missing_items", description: "Collectible items the character does not own (weapons, armor, talismans, ashes, spells, key items) with where to find them. Altered garments are not listed: owning either version counts as having the garment. Spirit ashes are listed once, by their basic version: owning any upgrade level counts. Filter by category (weapon, shield, armor, talisman, ash of war, spirit ash, sorcery, incantation, key item; or 'scadutree fragment' / 'revered spirit ash' for the DLC blessing items, 'golden seed' / 'sacred tear' for the flask upgrades, not yet picked up, each spot by its nearest grace), by a text query on the name or location (e.g. a region or dungeon name), and limit (default 40).", inputSchema: { type: "object", properties: { char_key: { type: "string" }, category: { type: "string" }, query: { type: "string" }, limit: { type: "integer" } }, required: ["char_key"] } },
  { name: "find_places", description: "Search the map's places, graces and bosses by name. Use it to get exact names for route stops. Returns name, kind and map layer (overworld / underground / DLC). With spoiler-free mode on, only places the character (char_key, else the one updated last) has discovered.", inputSchema: { type: "object", properties: { query: { type: "string" }, limit: { type: "integer" }, char_key: { type: "string" } }, required: ["query"] } },
  { name: "get_route", description: "The character's current route on the map (ordered stops, done flags, who wrote it).", inputSchema: { type: "object", properties: { char_key: { type: "string" } }, required: ["char_key"] } },
  { name: "set_route", description: "Replace the character's route on the map: an ordered list of 1–12 stops. Each stop needs the exact English name of a site of grace, boss or map place (use find_places) and a short 'why'. The user sees it on nextgrace.app → Map within 30 seconds.", inputSchema: { type: "object", properties: { char_key: { type: "string" }, title: { type: "string" }, stops: { type: "array", items: { type: "object", properties: { name: { type: "string" }, why: { type: "string" } }, required: ["name"] } } }, required: ["char_key", "stops"] } },
  { name: "add_stop", description: "Append one stop to the character's route (or insert at a position, 0-based).", inputSchema: { type: "object", properties: { char_key: { type: "string" }, name: { type: "string" }, why: { type: "string" }, position: { type: "integer" } }, required: ["char_key", "name"] } },
  { name: "mark_stop", description: "Mark a route stop (0-based index) as done or not done.", inputSchema: { type: "object", properties: { char_key: { type: "string" }, index: { type: "integer" }, done: { type: "boolean" } }, required: ["char_key", "index"] } },
  { name: "clear_route", description: "Delete the character's route.", inputSchema: { type: "object", properties: { char_key: { type: "string" } }, required: ["char_key"] } },
];

// DLC blessings: every Scadutree Fragment / Revered Spirit Ash source (flags.json "blessings": [flag, count, nearest grace, how])
// minus the ones the save has picked up (summary progress.bless, since tl-v192); Golden Seeds / Sacred Tears the same way
// (flags.json "flask", summary progress.flask, since tl-v249)
const BLESS = [[1075751824, "Scadutree Fragment", "scadutree", "scadutree", 20, "blessings", "bless"], [1075751924, "Revered Spirit Ash", "revered", "revered", 10, "blessings", "bless"],
  [1073751834, "Golden Seed", "seed", null, 0, "flask", "flask"], [1073751844, "Sacred Tear", "tear", null, 0, "flask", "flask"]];
const HOW_EN = { chest: "chest", ground: "on the ground", drop: "enemy drop", boss: "boss reward", cross: "Miquella's Cross", statue: "statue", altar: "altar", corpse: "corpse", chalice: "Scadutree Chalice", sapling: "golden sapling", npc: "given by an NPC" };
function blessingsMissing(row, F, filter, fog) {
  const P = row.S.progress || {}, region = new Map(F.graces.map(g => [g.name, g.region])), graceBy = new Map(F.graces.map(g => [g.name, g])), out = [];
  const shown = x => { if (!fog) return true; const g = graceBy.get(x[2]); return !!g && fog.grace(g); }; // spoiler-free: spots near a grace in the fog
  const dlc = /scadu|revered|bless|fragment/.test(filter), which = BLESS.filter(b => dlc ? b[5] === "blessings" && (!/scadu|revered/.test(filter) || filter.includes(b[2])) : b[5] === "flask" && (!/seed|tear/.test(filter) || filter.includes(b[2])));
  for (const [id, name, , lvlKey, max, fk, pk] of which) { if (!Array.isArray(P[pk])) { out.push(`${name}: this character's summary predates its tracking: ask the user to open the save again (or let the desktop companion upload it).`); continue; }
    const got = new Set(P[pk]), all = (F[fk] || {})[id] || [], left = all.filter(x => !got.has(x[0]));
    const tot = all.reduce((s, x) => s + x[1], 0), miss = left.reduce((s, x) => s + x[1], 0), lvl = (row.S.blessings || {})[lvlKey];
    out.push(`${name}: ${tot - miss}/${tot} picked up${typeof lvl === "number" ? `, blessing ${lvl}/${max}` : ""}${fk === "flask" ? ` (${id === 1073751834 ? "30 are enough for the 14 flask charges" : "12 are enough for a +12 flask"})` : ""}. ${miss ? `${miss} left:` : "All found."}`);
    const vis = left.filter(shown), nh = left.length - vis.length;
    for (const [, n, near, how, , en] of vis) out.push(`- ${n > 1 ? n + "× " : ""}${en || `${HOW_EN[how] || how} near the ${near} grace`} [nearest grace: ${near}, ${region.get(near) || (fk === "flask" ? "Lands Between" : "Land of Shadow")}]`);
    if (nh) out.push(`- ${nh} more spot${nh > 1 ? "s" : ""} hidden by spoiler-free mode (areas not discovered yet)`); }
  return out.join("\n") + "\n(Use the grace names as route stops. Enemy drops sit at an approximate spot.)";
}

const NO_NOTE = new Set(["list_characters", "get_route", "mark_stop", "clear_route"]); // answers that can't spoil: no reminder
const hidden = n => n ? ` (${n} more hidden by spoiler-free mode: outside the areas this character has discovered)` : "";
const rpc = (id, result) => ({ jsonrpc: "2.0", id, result });
const rpcErr = (id, code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });
const text = (s, isError) => ({ content: [{ type: "text", text: s }], isError: !!isError });
class ToolError extends Error {}

export async function mcp(context) {
  const { request, env } = context; const o = new URL(request.url).origin;
  if (request.method === "GET") return new Response("Method Not Allowed: this server answers JSON-RPC over POST only", { status: 405, headers: { allow: "POST, DELETE" } });
  if (request.method === "DELETE") return new Response(null, { status: 200 });
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST, DELETE" } });
  const u = await bearerUser(context);
  if (!u) return json({ error: "unauthorized" }, 401, { "www-authenticate": `Bearer resource_metadata="${o}/.well-known/oauth-protected-resource"` });
  if (!u.scope.includes("read")) return json({ error: "this token has no MCP access (scope)" }, 403); // e.g. the desktop companion's sync-only token
  let body; try { body = await request.json(); } catch (e) { return json(rpcErr(null, -32700, "parse error"), 400); }
  const msgs = Array.isArray(body) ? body : [body]; const out = [];
  for (const m of msgs) {
    if (!m || m.jsonrpc !== "2.0") { out.push(rpcErr(m && m.id || null, -32600, "invalid request")); continue; }
    if (m.id === undefined) continue; // notification
    try { out.push(rpc(m.id, await handle(context, u, m.method, m.params || {}))); }
    catch (e) { out.push(e instanceof RpcError ? rpcErr(m.id, e.code, e.message) : rpcErr(m.id, -32603, "internal error: " + (e && e.message))); }
  }
  if (!out.length) return new Response(null, { status: 202 });
  return json(Array.isArray(body) ? out : out[0]);
}
class RpcError extends Error { constructor(code, message) { super(message); this.code = code; } }

async function handle(context, u, method, params) {
  switch (method) {
    case "initialize": return { protocolVersion: PROTOCOL, capabilities: { tools: { listChanged: false } }, serverInfo: { name: "Next Grace", version: VERSION }, instructions: "Next Grace holds summaries of the user's Elden Ring characters read from their PC save. Start with list_characters, then get_character for the one they mean. Item, boss and place names are the English ones (as on the wiki). To draw a route on the user's map use find_places for exact names and prefer the ones marked 'pinned' (many sites of grace have no coordinates in the map data: pick the dungeon, church, ruin or boss next to them instead), then set_route. Avoid story spoilers." + ((await noSpoil(context.env, u.steamid)) ? " " + MCP_NOTE : "") };
    case "ping": return {};
    case "tools/list": return { tools: TOOLS };
    case "tools/call": {
      const fn = tools[params.name]; if (!fn) throw new RpcError(-32602, "unknown tool: " + params.name);
      u.nospoil = await noSpoil(context.env, u.steamid); // per call: the user may switch it mid-conversation
      try { const out = await fn(context, u, params.arguments || {}); return text(u.nospoil && !NO_NOTE.has(params.name) ? out + "\n\n(" + MCP_NOTE + ")" : out); }
      catch (e) { if (e instanceof ToolError) return text(e.message, true); throw e; }
    }
    default: throw new RpcError(-32601, "method not found: " + method);
  }
}

// ---- data helpers
async function asset(context, path) { const r = await context.env.ASSETS.fetch(new Request(new URL(path, context.request.url))); if (!r.ok) throw new Error("asset " + path); return r.json(); }
async function charRow(context, u, ck) {
  if (!ck) throw new ToolError("char_key is required (see list_characters)");
  const row = await context.env.DB.prepare("SELECT char_key, owner, name, level, class, playtime, summary, updated_at FROM characters WHERE char_key = ?").bind(ck).first();
  if (!row || row.owner !== u.steamid) throw new ToolError("unknown char_key for this account (see list_characters)");
  row.S = JSON.parse(row.summary || "{}"); return row;
}
const needWrite = u => { if (!u.scope.includes("write")) throw new ToolError("this connection has no write permission"); };
// queries match by words: every word must appear in the texts, any order ("carian sword" → Carian Sorcery Sword), case/accents ignored
const fold = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const matcher = q => { const w = fold(q).split(/[\s,]+/).filter(Boolean); return (...xs) => { const t = xs.map(fold).join("\n"); return w.every(x => t.includes(x)); }; };
const regionOk = (r, f) => !f || String(r || "").toLowerCase().includes(String(f).toLowerCase());
const hours = s => Math.round((s || 0) / 360) / 10;

// spoiler-free find_places: a grace or boss shows when done or in the fog; a place when its position is in the fog or (region
// labels) its region has been visited. The fog of char_key when given, else of the account's most recently updated character.
async function placeFilter(context, u, ck) {
  const r = ck ? await charRow(context, u, ck) : await context.env.DB.prepare("SELECT summary FROM characters WHERE owner = ? ORDER BY updated_at DESC LIMIT 1").bind(u.steamid).first();
  const S = r ? r.S || JSON.parse(r.summary || "{}") : {}, F = await asset(context, "/data/flags.json"), fog = await loadFog(context.env, S, F);
  const lc = s => String(s || "").toLowerCase(), gr = new Map(F.graces.map(g => [lc(g.name), g])), bo = new Map(F.bosses.slice().reverse().flatMap(b => [[lc(b.name), b], [lc(b.label || b.name), b]]));
  return v => { const k = lc(v.name);
    if (v.kind === "grace" && gr.has(k)) return fog.grace(gr.get(k));
    if (v.kind === "boss" && bo.has(k)) return fog.boss(bo.get(k));
    return v.pos ? fog.seen(v.pos.x, v.pos.y, v.pos.l) || fog.region(v.name) : fog.region(v.name); };
}

const tools = {
  async list_characters(context, u) {
    const { results } = await context.env.DB.prepare("SELECT char_key, name, level, class, playtime, updated_at FROM characters WHERE owner = ? ORDER BY updated_at DESC").bind(u.steamid).all();
    if (!results.length) return "No characters yet: the user has to open their save on nextgrace.app while signed in.";
    return results.map(r => `- char_key: ${r.char_key} · ${r.name} · ${r.class} level ${r.level} · ${hours(r.playtime)} h played · summary updated ${r.updated_at} UTC`).join("\n");
  },
  async get_character(context, u, a) {
    const row = await charRow(context, u, a.char_key);
    const [FLAGS, PROG] = await Promise.all([asset(context, "/data/flags.json"), asset(context, "/data/progression.json")]);
    return buildContext(row, row.S, FLAGS, PROG, await getProfile(context.env, a.char_key), u.nospoil ? await loadFog(context.env, row.S, FLAGS) : null) + "\n\n(Labels in this data are in Spanish; the names of items, bosses and places are the English ones.)";
  },
  async get_report(context, u, a) {
    const row = await charRow(context, u, a.char_key);
    const r = await context.env.DB.prepare("SELECT text, created_at FROM advice WHERE char_key = ?").bind(row.char_key).first();
    return r ? `Report written ${r.created_at} UTC:\n\n${r.text}` : "No report yet for this character.";
  },
  async pending_bosses(context, u, a) {
    const row = await charRow(context, u, a.char_key); const F = await asset(context, "/data/flags.json"); const done = new Set((row.S.progress || {}).bosses || []);
    const fog = u.nospoil ? await loadFog(context.env, row.S, F) : null; let nHid = 0;
    const by = {}; for (const b of F.bosses) { if (done.has(b.id) || !regionOk(b.region, a.region)) continue; if (fog && !fog.boss(b)) { nHid++; continue; } (by[b.region] = by[b.region] || []).push(`${b.label || b.name}${b.near ? ` (near ${b.near})` : ""}${b.night ? " [only at night]" : ""}${b.type === "main" ? " [main]" : ""}${b.rem ? " [remembrance]" : ""}`); }
    const keys = Object.keys(by); if (!keys.length) return "No pending bosses" + (a.region ? ` in "${a.region}"` : "") + (fog ? " in the areas discovered so far" : "") + "." + hidden(nHid);
    return keys.map(r => `${r} (${by[r].length}):\n  ${by[r].join("\n  ")}`).join("\n") + hidden(nHid);
  },
  async pending_graces(context, u, a) {
    const row = await charRow(context, u, a.char_key); const F = await asset(context, "/data/flags.json"); const seen = new Set((row.S.progress || {}).graces || []);
    const fog = u.nospoil ? await loadFog(context.env, row.S, F) : null; let nHid = 0;
    const by = {}; for (const g of F.graces) { if (seen.has(g.id) || !regionOk(g.region, a.region)) continue; if (fog && !fog.grace(g)) { nHid++; continue; } (by[g.region] = by[g.region] || []).push(g.name); }
    const keys = Object.keys(by); if (!keys.length) return "No pending graces" + (a.region ? ` in "${a.region}"` : "") + (fog ? " in the areas discovered so far" : "") + "." + hidden(nHid);
    return keys.map(r => `${r} (${by[r].length}): ${by[r].join("; ")}`).join("\n") + hidden(nHid);
  },
  async owned_items(context, u, a) {
    const row = await charRow(context, u, a.char_key); const DB = await asset(context, "/data/items.json");
    const cat = (a.category || "").toLowerCase(), qm = matcher(a.query), limit = Math.min(Math.max(a.limit | 0 || 60, 1), 400);
    const catKeys = Object.keys(CAT_LABEL).filter(k => !cat || CAT_LABEL[k].includes(cat) || k.includes(cat) || (cat === "armor" && ["head", "chest", "arms", "legs"].includes(k)));
    const armorW = new Map((row.S.armor || []).map(a => [a.n, a])), seen = new Set(), out = [];
    for (const id of row.S.haveKeys || []) {
      const e = DB.items[id] || (id >= 1000000 ? DB.items[Math.floor(id / 10000) * 10000] : null); if (!e || !CATALOG_CATS.has(e.c) || !catKeys.includes(e.c)) continue;
      let name = e.n; if (e.k === "weapon" && !DB.items[id]) { const inf = Math.floor((id % 10000) / 100), lvl = id % 100; name = (INFUSIONS[inf] ? INFUSIONS[inf] + " " : "") + e.n + (lvl ? " +" + lvl : ""); }
      if (!qm(name)) continue; if (seen.has(name)) continue; seen.add(name);
      const a2 = armorW.get(e.n); const extra = a2 ? (a2.w ? ", weight " + a2.w : "") + (a2.stored ? ", in the chest" : "") : "";
      out.push(`- ${name} (${CAT_LABEL[e.c]}${e.dlc ? ", DLC" : ""}${extra})`);
    }
    for (const n of row.S.spentItems || []) { if (!catKeys.includes("key_items") || seen.has(n) || !qm(n)) continue; seen.add(n); out.push(`- ${n} (key item, already used or handed over)`); }
    if (!out.length) return "Nothing owned for that filter.";
    return `${out.length} owned${out.length > limit ? `, first ${limit}` : ""}:\n` + out.slice(0, limit).join("\n");
  },
  async missing_items(context, u, a) {
    const row = await charRow(context, u, a.char_key); const DB = await asset(context, "/data/items.json");
    const have = new Set(); const garment = n => n.replace(/ \(altered\)$/i, ""); /* an altered garment counts as its original (src/rules.js) */
    for (const id of row.S.haveKeys || []) { const e = DB.items[id] || DB.items[Math.floor(id / 10000) * 10000]; if (e) have.add(garment(e.k === "talisman" ? e.n : e.n.replace(/\s*\+\s*\d+\s*$/, "")).toLowerCase()); } // a spirit ash counts at any level; talismans +1/+2/+3 are separate items
    for (const n of row.S.spentItems || []) have.add(String(n).toLowerCase()); // key items used up or handed to an NPC: obtained
    const cat = (a.category || "").toLowerCase(), q = (a.query || "").toLowerCase(), qm = matcher(q), limit = Math.min(Math.max(a.limit | 0 || 40, 1), 200);
    const FL = await asset(context, "/data/flags.json"), fog = u.nospoil ? await loadFog(context.env, row.S, FL, { items: true }) : null;
    if (/scadu|revered|bless|fragment|golden seed|sacred tear|^seed|^tear/.test(cat) || /scadu|revered|bless|golden seed|sacred tear/.test(q)) return blessingsMissing(row, FL, cat + " " + q, fog);
    const catKeys = Object.keys(CAT_LABEL).filter(k => !cat || CAT_LABEL[k].includes(cat) || k.includes(cat) || (cat === "armor" && ["head", "chest", "arms", "legs"].includes(k)));
    const out = []; let nHid = 0;
    // from the save's flags (summary progress, since tl-v284/292): bought once but no longer held; a merchant's Bell Bearing: is he dead?
    const PR = row.S.progress || {}, bought = new Set(PR.bought || []), dead = Array.isArray(PR.merchants) ? new Map(PR.merchants) : null;
    const note = (id, e) => bought.has(+id) ? " [bought from a shop before, no longer held]" : dead && /Merchant's Bell Bearing|^Kalé's Bell/.test(e.n) ? (!dead.has(+id) ? " [the save says this merchant is alive]" : dead.get(+id) ? " [merchant dead, bearing picked up]" : " [merchant dead, bearing never picked up]") : "";
    for (const [id, e] of Object.entries(DB.items)) {
      if (e.f || !CATALOG_CATS.has(e.c) || !catKeys.includes(e.c) || garment(e.n) !== e.n) continue;
      if (e.k === "weapon" && (+id) % 10000) continue; if (e.c === "ashes" && /\s*\+\s*\d+\s*$/.test(e.n)) continue;
      if (have.has(e.n.toLowerCase())) continue;
      const loc = (e.loc || "").replace(/\s+/g, " ").trim();
      if (!qm(e.n, loc)) continue;
      if (fog && !fog.item(id)) { nHid++; continue; } // spoiler-free: only items lying in the areas discovered (as the site's Progress tab)
      out.push(`- ${e.n} (${CAT_LABEL[e.c]}${e.dlc ? ", DLC" : ""})${note(id, e)}${loc ? ": " + loc.slice(0, 220) : ""}`);
    }
    if (!out.length) return (fog ? "Nothing missing in the areas discovered so far for that filter." : "Nothing missing for that filter.") + hidden(nHid);
    return `${out.length} missing${fog ? " in the areas discovered so far" : ""}${out.length > limit ? `, first ${limit}` : ""}:\n` + out.slice(0, limit).join("\n") + hidden(nHid);
  },
  async find_places(context, u, a) {
    const idx = await stopIndex(context);
    const vis = u.nospoil ? await placeFilter(context, u, a.char_key) : null; let nHid = 0;
    const q = String(a.query || "").toLowerCase().trim(); if (!q) throw new ToolError("query is required");
    const limit = Math.min(Math.max(a.limit | 0 || 15, 1), 50);
    const rows = [];
    const qm = matcher(q);
    for (const v of idx.values()) { if (!qm(v.name)) continue; if (vis && !vis(v)) { nHid++; continue; }
      rows.push({ pinned: v.pinned, line: `- ${v.name} (${v.kind}${v.pinned ? ", " + v.layer + ", pinned" : ", no coordinates: listed but not pinned"})` }); }
    rows.sort((a, b) => b.pinned - a.pinned); const out = rows.slice(0, limit).map(r => r.line);
    return (out.length ? out.join("\n") + "\n(Prefer pinned names for route stops; a stop without coordinates is shown in the list but not on the map.)" : "No place matches" + (vis ? " among the places discovered so far." : ".")) + hidden(nHid);
  },
  async get_route(context, u, a) {
    const row = await charRow(context, u, a.char_key); const r = await getRoute(context.env, row.char_key);
    if (!r) return "No route for this character.";
    return `${r.title || "Route"} (by ${r.source}, updated ${r.updated_at} UTC):\n` + r.stops.map((s, i) => `${i + 1}. [${s.done ? "x" : " "}] ${s.name} (${s.kind})${s.why ? " — " + s.why : ""}`).join("\n");
  },
  async set_route(context, u, a) {
    needWrite(u); const row = await charRow(context, u, a.char_key);
    if (!Array.isArray(a.stops) || !a.stops.length) throw new ToolError("stops must be a non-empty list");
    if (a.stops.length > MAX_STOPS) throw new ToolError(`at most ${MAX_STOPS} stops`);
    let stops; try { stops = cleanStops(await stopIndex(context), a.stops); } catch (e) { throw new ToolError("no usable stops"); }
    await putRoute(context.env, row.char_key, u.steamid, { title: a.title || "", stops, source: "mcp" });
    const idx = await stopIndex(context); const unpinned = stops.filter(s => { const v = [...idx.values()].find(v => v.name.toLowerCase() === s.name.toLowerCase()); return !(v && v.pinned); }).map(s => s.name);
    return `Route saved with ${stops.length} stops; the user sees it on the map.` + (unpinned.length ? ` Listed without a map pin (no coordinates for them): ${unpinned.join(", ")}. Use find_places and prefer "pinned" names.` : "");
  },
  async add_stop(context, u, a) {
    needWrite(u); const row = await charRow(context, u, a.char_key); const r = (await getRoute(context.env, row.char_key)) || { title: "", stops: [], source: "mcp" };
    if (r.stops.length >= MAX_STOPS) throw new ToolError(`the route already has ${MAX_STOPS} stops`);
    const [s] = cleanStops(await stopIndex(context), [{ name: a.name, why: a.why }]);
    const pos = a.position === undefined ? r.stops.length : Math.min(Math.max(a.position | 0, 0), r.stops.length); r.stops.splice(pos, 0, s);
    await putRoute(context.env, row.char_key, u.steamid, { title: r.title, stops: r.stops, source: "mcp" });
    return `Added "${s.name}" at position ${pos + 1}${s.kind === "text" ? " (no map pin: name matched no place)" : ""}; ${r.stops.length} stops now.`;
  },
  async mark_stop(context, u, a) {
    needWrite(u); const row = await charRow(context, u, a.char_key); const r = await getRoute(context.env, row.char_key); if (!r) throw new ToolError("no route");
    const i = a.index | 0; if (i < 0 || i >= r.stops.length) throw new ToolError("index out of range");
    r.stops[i].done = a.done !== false; await putRoute(context.env, row.char_key, u.steamid, r);
    return `"${r.stops[i].name}" marked ${r.stops[i].done ? "done" : "not done"}.`;
  },
  async clear_route(context, u, a) {
    needWrite(u); const row = await charRow(context, u, a.char_key); await ensureRoutes(context.env);
    await context.env.DB.prepare("DELETE FROM routes WHERE char_key = ?").bind(row.char_key).run(); return "Route deleted.";
  },
};

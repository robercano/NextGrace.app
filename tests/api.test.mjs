// API tests against the local Worker started by tests/run.sh (BASE env). node:test, no dependencies.
// Accounts come from tests/seed.sql: test-admin (moderator), test-user (advisor approved), test-nobody.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import vm from "node:vm";

const BASE = process.env.BASE || "http://127.0.0.1:8797";
const ADMIN = "76561198000000001", OTHER = "76561198000000002";
const CK = ADMIN + ":1", CK2 = OTHER + ":0";
const j = async (path, opts = {}, cookie = "test-admin") => {
  const r = await fetch(BASE + path, { ...opts, headers: { "content-type": "application/json", cookie: `tl_session=${cookie}`, ...(opts.headers || {}) }, body: opts.body && typeof opts.body !== "string" ? JSON.stringify(opts.body) : opts.body });
  const text = await r.text(); let body = null; try { body = JSON.parse(text); } catch (e) { body = text; }
  return { status: r.status, body, headers: r.headers };
};
const summary = (level, extra = {}) => ({ level, class: "Prophet", ng: 0, playtime: 3600, deaths: 3, stats: { vig: 20, min: 15, end: 12, str: 10, dex: 10, int: 7, fai: 24, arc: 8 }, hp: 700, fp: 100, sp: 100,
  equipped: { rh: ["Finger Seal"], lh: [], talismans: [], greatRune: null }, progress: { bosses: [], graces: [], picked: [], regions: [] }, itemCount: 4, haveKeys: [1073742015, 268475456, 268485456, 1000125, 1073951827, 536871913], weapons: [{ n: "Finger Seal", lvl: 0, max: 25 }], talismans: [], spells: [], spellsOwned: [], ashes: [], stones: {}, keyItems: ["Godrick's Great Rune"],
  armor: [{ n: "Iron Helmet", s: "head", w: 3.8 }, { n: "Kaiden Helm", s: "head", w: 4.6, stored: true }], load: { load: 52.3, max: 85.9, roll: "medium", pct: 61, boosts: ["Great-Jar's Arsenal"], base: { max: 72.2, roll: "heavy", pct: 72 } }, blessings: { scadutree: 7, revered: 3 }, ...extra });

test("health", async () => { const r = await j("/api/health", {}, ""); assert.equal(r.status, 200); assert.equal(r.body.ok, true); assert.equal(r.body.db, true); });

test("anonymous is refused where it must be", async () => {
  for (const p of ["/api/route/" + CK, "/api/advice/" + CK, "/api/connections", "/api/advisor"]) { const r = await j(p, {}, "nope"); assert.equal(r.status, 401, p); }
});

test("characters: own summaries only, sanitized", async () => {
  const r = await j("/api/characters", { method: "PUT", body: { characters: [{ char_key: CK, name: "Arcano", level: 64, class: "Prophet", playtime: 3600, summary: summary(64) }, { char_key: CK2, name: "Not mine", level: 1, class: "Wretch", summary: summary(1) }] } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const me = await j("/api/me"); assert.equal(me.status, 200); assert.equal(me.body.user.steamid, ADMIN);
  const r2 = await j("/api/characters", { method: "PUT", body: { characters: [{ char_key: CK2, name: "Other's", level: 30, class: "Wretch", summary: summary(30) }] } }, "test-user"); assert.equal(r2.status, 200);
});

test("advisor gate: closed mode", async () => {
  const a = await j("/api/advisor"); assert.equal(a.status, 200); assert.equal(a.body.enabled, true); // admin
  const b = await j("/api/advisor", {}, "test-user"); assert.equal(b.body.enabled, true); // manual approval
  const c = await j("/api/advisor", {}, "test-nobody"); assert.equal(c.body.enabled, false); assert.equal(c.body.mode, "closed");
});

test("advisor (mock): report streamed, stored, and its route block becomes the route", async () => {
  const r = await fetch(BASE + "/api/advice/" + encodeURIComponent(CK) + "?lang=es", { method: "POST", headers: { "content-type": "application/json", cookie: "tl_session=test-admin" }, body: JSON.stringify({ force: true }) });
  assert.equal(r.status, 200); const text = await r.text(); assert.match(text, /mock/); // (the mock answers at once, without the heartbeat stream)
  const g = await j("/api/advice/" + encodeURIComponent(CK) + "?lang=es"); assert.equal(g.status, 200); assert.ok(g.body.advice && g.body.advice.text.includes("(mock)")); assert.ok(!g.body.advice.text.includes("```route"), "route block stripped from the report");
  const rt = await j("/api/route/" + encodeURIComponent(CK)); assert.equal(rt.body.route.source, "advisor"); assert.ok(rt.body.route.stops.length >= 3);
  const kinds = rt.body.route.stops.map(s => s.kind); assert.ok(kinds.includes("text"), "unknown names are kept as text: " + kinds);
  const ctx = await j("/api/advice/" + encodeURIComponent(CK) + "?ctx=1"); assert.equal(ctx.status, 200); assert.ok(ctx.body.context.length > 200); assert.ok(ctx.body.advice); assert.match(ctx.body.context, /Bendición del Árbol Umbrío 7\/20, Bendición de ceniza venerada 3\/10/);
});

test("advisor queue: a job whose Worker died waits for the cron, which finishes it", async () => {
  const P = "/api/advice/" + encodeURIComponent(CK2) + "?lang=es";
  const q = await j(P, {}, "test-user"); assert.equal(q.status, 200); assert.ok(q.body.running && q.body.running.queued, "dead job reported as queued: " + JSON.stringify(q.body.running));
  const busy = await j("/api/advice/" + encodeURIComponent(CK2), { method: "POST", body: { lang: "es" } }, "test-user"); assert.ok(busy.body.running, "no second run while queued");
  const cron = await fetch(BASE + "/__scheduled?cron=" + encodeURIComponent("* * * * *")); assert.equal(cron.status, 200);
  let g; for (let i = 0; i < 20; i++) { g = await j(P, {}, "test-user"); if (g.body.advice) break; await new Promise(r => setTimeout(r, 500)); }
  assert.ok(g.body.advice && g.body.advice.text.includes("(mock)"), "report stored by the cron"); assert.equal(g.body.running, null); assert.equal(g.body.stale, false); assert.equal(g.body.used, 1, "billed to the owner");
});

test("player profile: saved per character, cleaned, in the advisor context and the cache hash", async () => {
  const P = "/api/profile/" + encodeURIComponent(CK);
  const g0 = await j(P + "?lang=en"); assert.equal(g0.status, 200); assert.equal(g0.body.profile, null); assert.ok(g0.body.options.some(o => o.id === "speedrun" && o.label === "Speedrunner"));
  const before = await j("/api/advice/" + encodeURIComponent(CK) + "?lang=es"); assert.equal(before.body.stale, false, "fresh report before the profile");
  const put = await j(P, { method: "PUT", body: { tags: ["permadeath", "bogus", "speedrun", "speedrun"], note: "  solo armas\nde destreza " + "x".repeat(400) } });
  assert.equal(put.status, 200); assert.deepEqual(put.body.profile.tags, ["speedrun", "permadeath"]); assert.ok(put.body.profile.note.startsWith("solo armas de destreza")); assert.ok(put.body.profile.note.length <= 300);
  const ctx = await j("/api/advice/" + encodeURIComponent(CK) + "?ctx=1"); assert.match(ctx.body.context, /^# Perfil del jugador/); assert.match(ctx.body.context, /Permadeath/); assert.match(ctx.body.context, /solo armas de destreza/);
  const after = await j("/api/advice/" + encodeURIComponent(CK) + "?lang=es"); assert.equal(after.body.stale, true, "a new profile makes the report stale");
  assert.equal((await j(P, {}, "test-user")).status, 403);
  const clear = await j(P, { method: "PUT", body: { tags: [], note: "" } }); assert.equal(clear.body.profile, null);
  const back = await j("/api/advice/" + encodeURIComponent(CK) + "?lang=es"); assert.equal(back.body.stale, false, "no profile = the old hash again");
});

test("routes: put/patch/delete, ownership", async () => {
  const put = await j("/api/route/" + encodeURIComponent(CK), { method: "PUT", body: { title: "T", stops: [{ name: "Church of Elleh", why: "a" }, { name: "stormveil castle" }, { name: "Nowhere Land" }] } });
  assert.equal(put.status, 200); const s = put.body.route.stops; assert.equal(s.length, 3); assert.equal(s[1].name, "Stormveil Castle"); assert.equal(s[2].kind, "text"); assert.equal(put.body.route.source, "user");
  const pa = await j("/api/route/" + encodeURIComponent(CK), { method: "PATCH", body: { i: 1, done: true } }); assert.equal(pa.body.route.stops[1].done, true);
  const other = await j("/api/route/" + encodeURIComponent(CK), {}, "test-user"); assert.equal(other.status, 403);
  const bad = await j("/api/route/" + encodeURIComponent(CK), { method: "PUT", body: { stops: [] } }); assert.equal(bad.status, 400);
  const del = await j("/api/route/" + encodeURIComponent(CK), { method: "DELETE" }); assert.equal(del.status, 200);
  const g = await j("/api/route/" + encodeURIComponent(CK)); assert.equal(g.body.route, null);
});

test("markers: the author can withdraw their own marker, approved ones included; others cannot", async () => {
  const p = await j("/api/markers", { method: "POST", body: { layer: "tlb", x: 100, y: 200, item: "Test Item", note: "withdraw me" } }, "test-user");
  assert.equal(p.status, 200); assert.equal(p.body.status, "pending"); const id = p.body.id;
  assert.equal((await j("/api/admin/markers", { method: "POST", body: { id, action: "approve" } })).status, 200);
  const mine = (await j("/api/markers?layer=tlb", {}, "test-user")).body.markers.find(m => m.id === id); assert.equal(mine.status, "approved"); assert.equal(mine.mine, 1);
  const theirs = (await j("/api/markers?layer=tlb", {}, "test-nobody")).body.markers.find(m => m.id === id); assert.equal(theirs.mine, 0);
  assert.equal((await j("/api/markers/" + id, { method: "DELETE" }, "test-nobody")).status, 403);
  assert.equal((await j("/api/markers/" + id, { method: "DELETE" }, "test-user")).status, 200);
  assert.ok(!(await j("/api/markers?layer=tlb", {}, "test-nobody")).body.markers.some(m => m.id === id), "gone for everyone");
});

test("fonts are self-hosted: no Google Fonts requests from the pages", async () => {
  for (const f of ["index.html", "map.html", "about.html", "privacy.html"]) { const s = readFileSync(f, "utf8"); assert.ok(!/fonts\.(googleapis|gstatic)\.com/.test(s), f); assert.match(s, /vendor\/fonts\/fonts\.css/, f); }
  const css = await fetch(BASE + "/vendor/fonts/fonts.css"); assert.equal(css.status, 200); const text = await css.text();
  for (const m of text.matchAll(/url\(([^)]+)\)/g)) { const r = await fetch(BASE + "/vendor/fonts/" + m[1]); assert.equal(r.status, 200, m[1]); await r.arrayBuffer(); }
});

test("gamedata and icons are served from the bucket, with the asset fallback", async () => {
  const g = await fetch(BASE + "/gamedata/graces_pos.json"); assert.equal(g.status, 200); assert.equal(g.headers.get("x-source"), "r2"); assert.match(g.headers.get("cache-control"), /no-cache/, "game data is replaced in place: always revalidated");
  const again = await fetch(BASE + "/gamedata/graces_pos.json"); assert.equal(again.headers.get("x-source"), "r2", "game data never comes from the edge cache");
  const nm = await fetch(BASE + "/gamedata/graces_pos.json", { headers: { "if-none-match": g.headers.get("etag") } }); assert.equal(nm.status, 304);
  const miss = await fetch(BASE + "/gamedata/nope.json"); assert.equal(miss.status, 404);
  const txt = await fetch(BASE + "/gamedata/itemtext_en.json"); assert.equal(txt.status, 200, "item descriptions (guide, option B) are public"); assert.equal((await txt.json())["1000000"].n, "Dagger");
  const gd = await fetch(BASE + "/gamedata/itemguide.json"); assert.equal(gd.status, 200, "guide facts are public"); assert.deepEqual((await gd.json())["1000000"].shop, [400]);
  const ng = await fetch(BASE + "/gamedata/npcguide.json"); assert.equal(ng.status, 200, "shop and NPC pages are public"); assert.deepEqual((await ng.json()).sold["1000000"], ["test-husks", "test-merchant"]);
  const raw = await fetch(BASE + "/gamedata/itemtext_fr.json"); assert.equal(raw.status, 404);
  const dump = await fetch(BASE + "/gamedata/graces_world.json"); assert.equal(dump.status, 404, "intermediate *_world.json dumps are never served, even when present in the bucket");
  const man = await fetch(BASE + "/icons/map/tiles/manifest.json"); assert.equal(man.status, 200); assert.equal((await man.json()).rev, "test"); assert.match(man.headers.get("cache-control"), /max-age=600/, "the tiles manifest is replaced in place: short cache, unlike the immutable tiles");
  const idx = await fetch(BASE + "/icons/index.json"); assert.equal(idx.status, 200); assert.ok(Array.isArray(await idx.json()));
});

test("oauth + mcp: registration, consent, PKCE, tools, revocation", async () => {
  const meta = await (await fetch(BASE + "/.well-known/oauth-authorization-server")).json(); assert.equal(meta.code_challenge_methods_supported[0], "S256");
  const res = await (await fetch(BASE + "/.well-known/oauth-protected-resource")).json(); assert.equal(res.resource, BASE + "/mcp");
  const reg = await (await fetch(BASE + "/oauth/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: "Test client", redirect_uris: ["https://example.com/cb"] }) })).json();
  assert.ok(reg.client_id.startsWith("ng_"));
  const verifier = randomBytes(32).toString("base64url"), challenge = createHash("sha256").update(verifier).digest("base64url");
  const authUrl = `${BASE}/oauth/authorize?response_type=code&client_id=${reg.client_id}&redirect_uri=${encodeURIComponent("https://example.com/cb")}&state=st&code_challenge=${challenge}&code_challenge_method=S256&scope=read+write`;
  const anon = await fetch(authUrl, { redirect: "manual" }); assert.equal(anon.status, 302); assert.match(anon.headers.get("location"), /^\/api\/auth\/steam\?next=/);
  const nobody = await fetch(authUrl, { headers: { cookie: "tl_session=test-nobody" } }); assert.equal(nobody.status, 403); // MCP beta: moderators only
  const page = await (await fetch(authUrl, { headers: { cookie: "tl_session=test-admin" } })).text(); const nonce = /name="nonce" value="([^"]+)"/.exec(page)[1];
  const form = new URLSearchParams({ response_type: "code", client_id: reg.client_id, redirect_uri: "https://example.com/cb", state: "st", code_challenge: challenge, code_challenge_method: "S256", scope: "read write", nonce, decision: "allow" });
  const ok = await fetch(BASE + "/oauth/authorize", { method: "POST", redirect: "manual", headers: { cookie: "tl_session=test-admin", "content-type": "application/x-www-form-urlencoded" }, body: form });
  assert.equal(ok.status, 302); const loc = new URL(ok.headers.get("location")); const code = loc.searchParams.get("code"); assert.ok(code); assert.equal(loc.searchParams.get("state"), "st");
  const badTok = await (await fetch(BASE + "/oauth/token", { method: "POST", body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: reg.client_id, redirect_uri: "https://example.com/cb", code_verifier: "wrong" }) })).json();
  assert.equal(badTok.error, "invalid_grant");
  // the code is single-use: get another one
  const page2 = await (await fetch(authUrl, { headers: { cookie: "tl_session=test-admin" } })).text(); form.set("nonce", /name="nonce" value="([^"]+)"/.exec(page2)[1]);
  const ok2 = await fetch(BASE + "/oauth/authorize", { method: "POST", redirect: "manual", headers: { cookie: "tl_session=test-admin", "content-type": "application/x-www-form-urlencoded" }, body: form });
  const code2 = new URL(ok2.headers.get("location")).searchParams.get("code");
  const tok = await (await fetch(BASE + "/oauth/token", { method: "POST", body: new URLSearchParams({ grant_type: "authorization_code", code: code2, client_id: reg.client_id, redirect_uri: "https://example.com/cb", code_verifier: verifier }) })).json();
  assert.ok(tok.access_token && tok.refresh_token);
  const rpc = async (method, params, id = 1) => (await fetch(BASE + "/mcp", { method: "POST", headers: { authorization: "Bearer " + tok.access_token, "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id, method, params }) })).json();
  const unauth = await fetch(BASE + "/mcp", { method: "POST", body: "{}" }); assert.equal(unauth.status, 401); assert.match(unauth.headers.get("www-authenticate"), /resource_metadata/);
  const init = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } }); assert.equal(init.result.serverInfo.name, "Next Grace");
  const tools = await rpc("tools/list", {}); const names = tools.result.tools.map(t => t.name); for (const n of ["list_characters", "get_character", "owned_items", "missing_items", "find_places", "set_route"]) assert.ok(names.includes(n), n);
  const list = await rpc("tools/call", { name: "list_characters", arguments: {} }); assert.match(list.result.content[0].text, /Arcano/);
  const fp = await rpc("tools/call", { name: "find_places", arguments: { query: "altus highway" } }); assert.match(fp.result.content[0].text, /Altus Highway Junction \(grace, overworld, pinned\)/, "game-placed grace is pinned");
  const fm = await rpc("tools/call", { name: "find_places", arguments: { query: "midra" } }); assert.match(fm.result.content[0].text, /Midra, Lord of Frenzied Flame \(boss, DLC, pinned\)/, "boss placed from the game's map files is pinned");
  const set = await rpc("tools/call", { name: "set_route", arguments: { char_key: CK, title: "MCP", stops: [{ name: "Altus Highway Junction", why: "x" }, { name: "Margit, the Fell Omen", why: "y" }] } }); assert.match(set.result.content[0].text, /Route saved with 2 stops/);
  const gr = await rpc("tools/call", { name: "get_route", arguments: { char_key: CK } }); assert.match(gr.result.content[0].text, /by mcp/);
  const foreign = await rpc("tools/call", { name: "get_route", arguments: { char_key: CK2 } }); assert.equal(foreign.result.isError, true);
  const bosses = await rpc("tools/call", { name: "pending_bosses", arguments: { char_key: CK, region: "Limgrave" } }); assert.match(bosses.result.content[0].text, /Tree Sentinel|Agheel/);
  const miss = await rpc("tools/call", { name: "missing_items", arguments: { char_key: CK, category: "talisman", limit: 3 } }); assert.match(miss.result.content[0].text, /missing/);
  const alt = await rpc("tools/call", { name: "missing_items", arguments: { char_key: CK, category: "armor", query: "drake knight" } }); assert.match(alt.result.content[0].text, /- Drake Knight Armor \(/); assert.doesNotMatch(alt.result.content[0].text, /- [^:]*\(Altered\)/, "altered garments are not collectibles");
  const missOf = async (category, query) => (await rpc("tools/call", { name: "missing_items", arguments: { char_key: CK, category, query, limit: 200 } })).result.content[0].text;
  const sp = await missOf("spirit ash", "ashes"); assert.match(sp, /- Miranda Sprout Ashes \(/); assert.doesNotMatch(sp, /- [^:(]*\+/, "upgraded ashes are not collectibles"); assert.doesNotMatch(sp, /- Winged Misbegotten/, "owned at +3");
  const am = await missOf("talisman", "crimson amber"); assert.match(am, /- Crimson Amber Medallion \(/); assert.doesNotMatch(am, /Medallion \+1 \(/, "owned"); assert.match(am, /Medallion \+2 \(/, "talisman tiers are separate items");
  const bl = await rpc("tools/call", { name: "missing_items", arguments: { char_key: CK, category: "scadutree fragment" } }); assert.match(bl.result.content[0].text, /Scadutree Fragment: (this character's summary predates|\d+\/50)/); assert.doesNotMatch(bl.result.content[0].text, /Golden Seed/);
  const sd = await rpc("tools/call", { name: "missing_items", arguments: { char_key: CK, category: "golden seed" } }); assert.match(sd.result.content[0].text, /Golden Seed: (this character's summary predates|\d+\/42)/); assert.doesNotMatch(sd.result.content[0].text, /Sacred Tear|Scadutree/);
  const own = await rpc("tools/call", { name: "owned_items", arguments: { char_key: CK, category: "armor" } }); const ot = own.result.content[0].text;
  assert.match(ot, /^2 owned/); assert.match(ot, /Iron Helmet \(helm, weight 3\.8\)/); assert.match(ot, /Kaiden Helm \(helm, weight 4\.6, in the chest\)/);
  const ownW = await rpc("tools/call", { name: "owned_items", arguments: { char_key: CK, category: "weapon" } }); assert.match(ownW.result.content[0].text, /Heavy Dagger \+25 \(weapon\)/);
  const ch = await rpc("tools/call", { name: "get_character", arguments: { char_key: CK } }); assert.match(ch.result.content[0].text, /Armaduras que posee \(2 piezas.*Carga de equipo actual: 52\.3\/85\.9 = 61 % \(medium\); sin Great-Jar's Arsenal sería 52\.3\/72\.2 = 72 % \(heavy\).*cabeza: Iron Helmet \(3\.8\), Kaiden Helm \(4\.6\) \[cofre\]/);
  // spoiler-free mode (account switch, PATCH /api/me): the tools leave out what the character hasn't discovered and say why
  assert.equal((await j("/api/me", { method: "PATCH", body: { nospoil: "yes" } })).status, 400);
  assert.equal((await j("/api/me", { method: "PATCH", body: { nospoil: true } })).status, 200); assert.equal((await j("/api/me")).body.user.nospoil, 1);
  const initNs = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } }); assert.match(initNs.result.instructions, /spoiler-free mode ON/);
  const bNs = (await rpc("tools/call", { name: "pending_bosses", arguments: { char_key: CK, region: "Limgrave" } })).result.content[0].text;
  assert.doesNotMatch(bNs, /Tree Sentinel|Agheel/); assert.match(bNs, /\d+ more hidden by spoiler-free mode/); assert.match(bNs, /spoiler-free mode ON/);
  const fNs = (await rpc("tools/call", { name: "find_places", arguments: { query: "midra", char_key: CK } })).result.content[0].text; assert.doesNotMatch(fNs, /Midra, Lord/); assert.match(fNs, /hidden by spoiler-free/);
  const cNs = (await rpc("tools/call", { name: "get_character", arguments: { char_key: CK } })).result.content[0].text; assert.match(cNs, /^# Modo sin spoilers ACTIVADO/); assert.doesNotMatch(cNs, /✗Tree Sentinel/);
  const mNs = (await rpc("tools/call", { name: "missing_items", arguments: { char_key: CK, category: "talisman", limit: 3 } })).result.content[0].text; assert.match(mNs, /hidden by spoiler-free mode/);
  assert.equal((await j("/api/me", { method: "PATCH", body: { nospoil: false } })).status, 200);
  assert.doesNotMatch((await rpc("tools/call", { name: "pending_bosses", arguments: { char_key: CK, region: "Limgrave" } })).result.content[0].text, /spoiler-free/, "off again: no filter, no note");
  const refreshed = await (await fetch(BASE + "/oauth/token", { method: "POST", body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: tok.refresh_token, client_id: reg.client_id }) })).json(); assert.ok(refreshed.access_token);
  const conns = await j("/api/connections"); assert.ok(conns.body.connections.some(c => c.client_id === reg.client_id));
  const rev = await j("/api/connections", { method: "POST", body: { action: "revoke", client_id: reg.client_id } }); assert.equal(rev.status, 200);
  const after = await fetch(BASE + "/mcp", { method: "POST", headers: { authorization: "Bearer " + refreshed.access_token, "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 9, method: "ping" }) }); assert.equal(after.status, 401, "revoked token is dead");
});

test("companion: sync-only token uploads summaries and nothing else; autosaves share one diary row", async () => {
  const NOBODY = "76561198000000003", CKN = NOBODY + ":2", cb = "http://127.0.0.1:53999/cb";
  const reg = await (await fetch(BASE + "/oauth/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: "Next Grace companion (test)", redirect_uris: [cb] }) })).json();
  assert.ok(reg.client_id, "loopback redirect accepted");
  const verifier = randomBytes(32).toString("base64url"), challenge = createHash("sha256").update(verifier).digest("base64url");
  const q = { response_type: "code", client_id: reg.client_id, redirect_uri: cb, state: "s", code_challenge: challenge, code_challenge_method: "S256", scope: "sync" };
  const page = await fetch(BASE + "/oauth/authorize?" + new URLSearchParams(q), { headers: { cookie: "tl_session=test-nobody" } });
  assert.equal(page.status, 200, "sync is open to accounts outside the MCP beta"); const html = await page.text();
  assert.match(html, /Subir el resumen/); assert.doesNotMatch(html, /Leer tus personajes/);
  const nonce = /name="nonce" value="([^"]+)"/.exec(html)[1];
  const ok = await fetch(BASE + "/oauth/authorize", { method: "POST", redirect: "manual", headers: { cookie: "tl_session=test-nobody", "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ ...q, nonce, decision: "allow" }) });
  const code = new URL(ok.headers.get("location")).searchParams.get("code");
  const tok = await (await fetch(BASE + "/oauth/token", { method: "POST", body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: reg.client_id, redirect_uri: cb, code_verifier: verifier }) })).json();
  assert.equal(tok.scope, "sync");
  const put = (playtime, level, t = tok.access_token) => fetch(BASE + "/api/characters", { method: "PUT", headers: { authorization: "Bearer " + t, "content-type": "application/json" }, body: JSON.stringify({ characters: [{ char_key: CKN, name: "Sync", level, class: "Prophet", playtime, summary: summary(level, { playtime }) }, { char_key: CK, name: "Not mine", level: 1, summary: summary(1) }] }) });
  const r1 = await put(7200, 30); assert.equal(r1.status, 200); const b1 = await r1.json(); assert.equal(b1.count, 1); assert.equal(b1.skipped, 1);
  assert.equal((await put(7500, 31)).status, 200); // the next autosave, minutes later: same play session
  const { gzipSync } = await import("node:zlib");
  const sh = await fetch(BASE + "/api/sheet/" + CKN, { method: "PUT", headers: { authorization: "Bearer " + tok.access_token, "x-playtime": "7500" }, body: gzipSync(JSON.stringify({ slot: 2, name: "Sync" })) });
  assert.equal(sh.status, 200, "the companion uploads the full sheet with its sync token");
  const hist = await j("/api/history/" + CKN, {}, "test-nobody"); assert.equal(hist.status, 200);
  const rows = hist.body.snapshots || hist.body.history || hist.body; assert.equal(rows.length, 1, "one row per play session: " + JSON.stringify(hist.body).slice(0, 200));
  const mcp = await fetch(BASE + "/mcp", { method: "POST", headers: { authorization: "Bearer " + tok.access_token, "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }) });
  assert.equal(mcp.status, 403, "a sync token cannot use the MCP tools");
  const me = await fetch(BASE + "/api/me", { headers: { authorization: "Bearer " + tok.access_token } }); assert.ok(me.status === 401 || !(await me.json()).user, "nor read the account");
  // a read/write (MCP) token cannot upload characters
  const reg2 = await (await fetch(BASE + "/oauth/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: "MCP", redirect_uris: [cb] }) })).json();
  const q2 = { ...q, client_id: reg2.client_id, scope: "read write" };
  const n2 = /name="nonce" value="([^"]+)"/.exec(await (await fetch(BASE + "/oauth/authorize?" + new URLSearchParams(q2), { headers: { cookie: "tl_session=test-admin" } })).text())[1];
  const ok2 = await fetch(BASE + "/oauth/authorize", { method: "POST", redirect: "manual", headers: { cookie: "tl_session=test-admin", "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ ...q2, nonce: n2, decision: "allow" }) });
  const tok2 = await (await fetch(BASE + "/oauth/token", { method: "POST", body: new URLSearchParams({ grant_type: "authorization_code", code: new URL(ok2.headers.get("location")).searchParams.get("code"), client_id: reg2.client_id, redirect_uri: cb, code_verifier: verifier }) })).json();
  assert.equal((await put(8000, 32, tok2.access_token)).status, 403);
});

test("companion: the site's scripts run outside the page (pipeline in a vm, as the companion does)", async () => {
  const sb = { console, URL, TextDecoder, TextEncoder, fetch: (u, o) => fetch(new URL(String(u), BASE + "/"), o), localStorage: { getItem: () => null, setItem() {}, removeItem() {} } }; sb.self = sb; vm.createContext(sb);
  for (const f of ["src/ersave.js", "src/rules.js", "src/ar.js", "src/quests.js", "src/marks.js", "src/cloud.js", "src/pipeline.js"]) { const r = await fetch(BASE + "/" + f); assert.equal(r.status, 200, f + " is served"); vm.runInContext(await r.text(), sb, { filename: f }); }
  const get = f => JSON.parse(readFileSync(f, "utf8"));
  const P = sb.Pipeline.create({ DB: get("data/items.json"), FLAGS: get("data/flags.json"), REQS: get("data/reqs.json"), UNOBT: get("data/unobtainable.json"), PICKUPS: null, QUESTS: null, lang: "es" });
  P.publish(sb); for (const k of ["TL_USE", "TL_WEIGHT", "TL_LOAD", "TL_AR"]) assert.equal(typeof sb[k], "function", k);
  const c = { slot: 0, steamId: "1", playtimeSec: 10, gaMap: new Map(), eventFlags: new Uint8Array(4), gone: new Map([[123, "why"]]), enriched: { inventory: [{ id: 1, name: "A" }], keyItems: [], storage: [{ id: 2, name: "B" }], storageKeys: [], equipped: {} }, greatRuneHandle: 0 };
  c.all = []; const kept = JSON.parse(JSON.stringify(P.slim(c)));
  assert.equal(kept.gaMap, undefined); assert.equal(kept.eventFlags, undefined); assert.deepEqual(kept.gone, [[123, "why"]]);
  P.restore(kept); assert.equal(kept.gone.get(123), "why"); assert.equal(kept.all.length, 2);
  assert.equal(typeof sb.ERSave.parse, "function"); assert.equal(typeof sb.Cloud.summarize, "function"); assert.equal(sb.Marks.charKey({ steamId: "1", slot: 2 }), "1:2");
  const r = await fetch(BASE + "/companion/nextgrace-sync.mjs"); assert.equal(r.status, 200, "the companion can be downloaded from the site");
});

test("pipeline: a one-off shop item counts as bought by its stock flag, though the character no longer holds it", () => {
  const sb = { console, TextDecoder }; sb.self = sb; vm.createContext(sb);
  for (const f of ["src/ersave.js", "src/rules.js", "src/pipeline.js"]) vm.runInContext(readFileSync(f, "utf8"), sb, { filename: f });
  const get = f => JSON.parse(readFileSync(f, "utf8")), FLAGS = get("data/flags.json"), FLAG = 160660, OTHER = 150680;
  const bits = new Uint8Array(0x1BF99F), r = FLAG % 1000; bits[FLAGS.bst[Math.floor(FLAG / 1000)] * 125 + (r >> 3)] |= 1 << (7 - (r & 7));
  sb.ERSave.enrich = () => ({ inventory: [], keyItems: [], storage: [], storageKeys: [], equipped: {} });
  const bought = PICKUPS => { const P = sb.Pipeline.create({ DB: get("data/items.json"), FLAGS, REQS: get("data/reqs.json"), UNOBT: null, PICKUPS, QUESTS: null, lang: "es" });
    const c = { slot: 0, eventFlags: bits }; P.prep({ steamId: "1", chars: [c] }); return JSON.parse(JSON.stringify(c.progress.bought)); };
  assert.deepEqual(bought({ pickups: [], shops: { 273805456: [FLAG], 8530000: [OTHER] } }), [273805456]);
  assert.deepEqual(bought({ pickups: [] }), []); assert.deepEqual(bought(null), []);
  const P = sb.Pipeline.create({ DB: get("data/items.json"), FLAGS, REQS: get("data/reqs.json"), UNOBT: null, PICKUPS: { pickups: [], merchants: { 1: [FLAG, FLAG], 2: [OTHER, FLAG], 3: [FLAG, OTHER] } }, QUESTS: null, lang: "es" });
  const c = { slot: 0, eventFlags: bits }; P.prep({ steamId: "1", chars: [c] }); assert.deepEqual(JSON.parse(JSON.stringify(c.progress.merchants)), [[1, 1], [2, 0]], "dead merchants, bearing picked up or not");
});

test("altered garments: the same garment as the original, whichever of the two the character has", () => {
  const sb = { console, TextDecoder }; sb.self = sb; vm.createContext(sb);
  for (const f of ["src/ersave.js", "src/rules.js", "src/quests.js", "src/pipeline.js"]) vm.runInContext(readFileSync(f, "utf8"), sb, { filename: f });
  const get = f => JSON.parse(readFileSync(f, "utf8")), DB = get("data/items.json"), R = sb.Rules;
  const names = new Set(Object.values(DB.items).map(e => e.n)); for (const n of names) if (R.isAltered(n)) assert.ok(names.has(R.garment(n)), n + " has an original");
  assert.equal(R.baseKey({ name: "Blaidd's Armor (Altered)", kind: "armor" }), R.baseKey({ name: "Blaidd's Armor", kind: "armor" }));
  const id = n => +Object.keys(DB.items).find(k => DB.items[k].n === n), A = "Beast Champion Armor", ALT = A + " (Altered)";
  const QUESTS = { quests: [{ id: "q", npc: "Q", steps: [{ id: "end", when: 1, t: { es: "", en: "" } }], fail: { boss: "Margit, the Fell Omen" }, rewards: [{ item: ALT, step: "end" }] }] };
  const run = own => { sb.ERSave.enrich = () => ({ inventory: own ? [{ id: id(own), name: own, kind: "armor" }] : [], keyItems: [], storage: [], storageKeys: [], equipped: {} });
    const FLAGS = get("data/flags.json"); sb.ERSave.makeFlagReader = () => f => f === FLAGS.bosses.find(b => b.name === "Margit, the Fell Omen").id;
    const P = sb.Pipeline.create({ DB, FLAGS, REQS: get("data/reqs.json"), UNOBT: { rules: [{ when: { boss: "Margit, the Fell Omen" }, items: ["Blaidd's Armor"], why: { es: "x" } }] }, PICKUPS: null, QUESTS, lang: "es" });
    const c = { slot: 0, eventFlags: new Uint8Array(4) }; P.prep({ steamId: "1", chars: [c] }); return c; };
  assert.ok(run(null).gone.has(id(A)), "a lost altered reward is marked on the original"); assert.ok(!run(null).gone.has(id(ALT)));
  for (const own of [A, ALT]) { const c = run(own); assert.equal(c.quests[0].got.length, 1, own); assert.ok(!c.gone.has(id(A)), own); }
  assert.ok(run(null).gone.has(id("Blaidd's Armor"))); assert.ok(!run("Blaidd's Armor (Altered)").gone.has(id("Blaidd's Armor")));
});

test("spirit ashes: any upgrade level is the same ash; talisman tiers are not", () => {
  const sb = { console, TextDecoder }; sb.self = sb; vm.createContext(sb);
  for (const f of ["src/ersave.js", "src/rules.js", "src/quests.js", "src/pipeline.js"]) vm.runInContext(readFileSync(f, "utf8"), sb, { filename: f });
  const get = f => JSON.parse(readFileSync(f, "utf8")), DB = get("data/items.json"), R = sb.Rules, ashes = Object.entries(DB.items).filter(([, e]) => e.c === "ashes");
  for (const [id, e] of ashes) { const lvl = (+id - 0x40000000) % 1000, base = DB.items[+id - lvl]; assert.equal(R.isUpgradedAsh(e), lvl > 0, e.n); assert.equal(e.n, base.n + (lvl ? " +" + lvl : ""), "clean name " + id); }
  const key = (name, kind) => R.baseKey({ name, kind });
  for (const n of ["Winged Misbegotten Ashes + 3", "Miranda Sprout Ashes +1 ", "Lone Wolf Ashes +10"]) assert.equal(key(n, "goods"), n.replace(/ \+.*/, "").toLowerCase()); // sheets saved before the names were cleaned
  assert.notEqual(key("Crimson Amber Medallion +1", "talisman"), key("Crimson Amber Medallion", "talisman"));
  const id = n => +Object.keys(DB.items).find(k => DB.items[k].n === n), N = "Jarwight Puppet", FLAGS = get("data/flags.json"), boss = FLAGS.bosses.find(b => b.name === "Astel, Naturalborn of the Void").id;
  const gone = own => { sb.ERSave.enrich = () => ({ inventory: own ? [{ id: id(own), name: own, kind: "goods", cat: "ashes" }] : [], keyItems: [], storage: [], storageKeys: [], equipped: {} }); sb.ERSave.makeFlagReader = () => f => f === boss;
    const P = sb.Pipeline.create({ DB, FLAGS, REQS: get("data/reqs.json"), UNOBT: get("data/unobtainable.json"), PICKUPS: null, QUESTS: null, lang: "es" }), c = { slot: 0, eventFlags: new Uint8Array(4) }; P.prep({ steamId: "1", chars: [c] }); return c.gone.has(id(N)); };
  assert.ok(gone(null)); for (const own of [N, N + " +4"]) assert.ok(!gone(own), own + " is owned, not lost");
});

test("sheets: the account's copy of the sheet (gzip), newest playtime wins, owner only", async () => {
  const { gzipSync, gunzipSync } = await import("node:zlib");
  const put = (ck, playtime, body, cookie = "test-admin") => fetch(BASE + "/api/sheet/" + ck, { method: "PUT", headers: { cookie: "tl_session=" + cookie, "x-playtime": String(playtime), "content-type": "application/octet-stream" }, body });
  const sheet = lvl => gzipSync(JSON.stringify({ slot: 1, steamId: ADMIN, name: "Arcano", level: lvl, playtimeSec: 0, enriched: { inventory: [], keyItems: [], storage: [], storageKeys: [], equipped: {} } }));
  assert.equal((await put(CK, 5000, sheet(70))).status, 200);
  const older = await (await put(CK, 4000, sheet(60))).json(); assert.equal(older.stored, false, "an older playtime does not replace a newer sheet");
  assert.equal((await put(CK, 4000, Buffer.from("not gzip, long enough to pass"))).status, 400);
  assert.equal((await put(CK2, 5000, sheet(1))).status, 403, "not your character");
  const list = await j("/api/sheets"); assert.equal(list.status, 200); const row = list.body.sheets.find(x => x.char_key === CK); assert.equal(row.playtime, 5000);
  const g = await fetch(BASE + "/api/sheet/" + CK, { headers: { cookie: "tl_session=test-admin" } }); assert.equal(g.status, 200);
  assert.equal(JSON.parse(gunzipSync(Buffer.from(await g.arrayBuffer()))).level, 70);
  assert.equal((await fetch(BASE + "/api/sheet/" + CK, { headers: { cookie: "tl_session=test-user" } })).status, 404, "another account cannot read it");
  assert.equal((await fetch(BASE + "/api/sheet/" + CK)).status, 401);
});

test("characters: an older save (less playtime) does not replace the account's summary nor add a negative diary row", async () => {
  const CKO = ADMIN + ":5", put = (playtime, level, name = "Older") => j("/api/characters", { method: "PUT", body: { characters: [{ char_key: CKO, name, level, class: "Prophet", playtime, summary: summary(level, { playtime }) }] } });
  assert.equal((await put(20000, 203)).status, 200);
  const r = await put(12800, 201); assert.equal(r.status, 200); assert.equal(r.body.count, 0); assert.equal(r.body.stale[0].stored, 20000);
  const me = await j("/api/me"); assert.equal(me.body.characters.find(c => c.char_key === CKO).level, 203, "the newer summary stays");
  const h = await j("/api/history/" + CKO); assert.equal(h.body.history.length, 1);
  const fresh = await put(100, 1, "New character"); assert.equal(fresh.body.count, 1, "a new character in the slot (another name) starts again from 0");
});

test("achievements: Steam achievements of the signed-in account (STEAM_MOCK), with English names for the boss links", async () => {
  assert.equal((await j("/api/achievements", {}, "nope")).status, 401);
  const r = await j("/api/achievements?lang=es"); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.state, "ok"); assert.equal(r.body.total, 4); assert.equal(r.body.done, 2); assert.equal(r.body.pct, 50);
  const a = Object.fromEntries(r.body.list.map(x => [x.id, x]));
  assert.equal(a.ACH_A.name, "Logro de prueba A"); assert.equal(a.ACH_A.name_en, "Test achievement A"); assert.equal(a.ACH_A.global, 80.5); assert.ok(a.ACH_A.at);
  assert.equal(a.ACH_C.hidden, true); assert.equal(a.ACH_C.done, false); assert.equal(a.ACH_C.at, null); assert.equal(a.ACH_C.name_en, "Shardbearer Godrick");
  const en = await j("/api/achievements?lang=en"); assert.equal(en.body.list.find(x => x.id === "ACH_B").name, "Test achievement B");
});

test("data: own 'where to get it' texts (obtain.json) name real items and have both languages", () => {
  const O = JSON.parse(readFileSync("data/obtain.json", "utf8")).items, I = JSON.parse(readFileSync("data/items.json", "utf8")).items;
  for (const [id, o] of Object.entries(O)) {
    assert.ok(I[id], "unknown item " + id); assert.equal(o.n, I[id].n, id);
    assert.ok(o.en && o.es && o.en !== o.es, "texts " + o.n); assert.ok(["draft", "ok"].includes(o.status), o.n);
  }
  assert.ok(Object.keys(O).length >= 155);
});

test("validated by Rob: the texts and map pins he approved in the game are as he left them", async () => {
  const { bad } = (await import("../tools/validated.mjs")).check(); // pins only when nextgrace-assets is checked out next to this repo
  assert.deepEqual(bad, [], "do not re-record to get green: undo the change, or ask Rob first (tools/validated.mjs)");
});

test("data: own guide pages (pages.json) point at real bosses and places and have both languages", () => {
  const P = JSON.parse(readFileSync("data/pages.json", "utf8")), F = JSON.parse(readFileSync("data/flags.json", "utf8")), PL = JSON.parse(readFileSync("data/places.json", "utf8")).places;
  const bosses = new Set(F.bosses.map(b => String(b.id))), places = new Set(PL.map(p => p.name));
  for (const [k] of Object.entries(P.boss)) assert.ok(bosses.has(k), "unknown boss " + k);
  for (const [k] of Object.entries(P.place)) assert.ok(places.has(k), "unknown place " + k);
  for (const kind of ["npc", "boss", "place"]) for (const [k, o] of Object.entries(P[kind])) {
    assert.ok(["draft", "ok"].includes(o.status), k);
    for (const f of ["who", "steps", "tips", "warn"]) if (o[f]) {
      assert.ok(o[f].es && o[f].en, `${kind} ${k} ${f}: both languages`);
      if (Array.isArray(o[f].es)) assert.equal(o[f].es.length, o[f].en.length, `${kind} ${k} ${f}: same number of steps`);
    }
  }
});

test("data: Spanish location texts (locations_es.json) cover the wiki texts and I18N.loc finds them", async () => {
  const D = JSON.parse(readFileSync("data/locations_es.json", "utf8")), I = JSON.parse(readFileSync("data/items.json", "utf8")).items;
  assert.equal(D.h.length, D.s.length); assert.equal(new Set(D.h).size, D.h.length);
  for (const s of D.s) assert.ok(s && s.trim() === s && !/\t|\n/.test(s), "bad text " + s);
  const ctx = { URLSearchParams, location: { search: "?lang=es" }, localStorage: { getItem() {}, setItem() {} }, navigator: { language: "es" }, fetch: async () => ({ ok: true, json: async () => D }) };
  ctx.self = ctx; vm.createContext(ctx); vm.runInContext(readFileSync("src/i18n.js", "utf8"), ctx);
  await ctx.I18N.loadLoc();
  const locs = [...new Set(Object.values(I).map(e => e.loc).filter(Boolean))], done = locs.filter(t => D.h.includes(fnvHex(t)));
  assert.ok(done.length >= locs.length * 0.95, `only ${done.length}/${locs.length} translated: run tools/locations_es.py`);
  const lance = I["536873052"].loc; assert.notEqual(ctx.I18N.loc(lance), lance); assert.equal(ctx.I18N.loc("not a wiki text"), "not a wiki text");
});
const fnvHex = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, "0"); };

test("data: achievements.json links name real bosses", () => {
  const L = JSON.parse(readFileSync(new URL("../data/achievements.json", import.meta.url))), F = JSON.parse(readFileSync(new URL("../data/flags.json", import.meta.url)));
  const ids = new Set(F.bosses.map(b => b.id));
  for (const [name, bs] of Object.entries(L.bosses)) for (const id of bs) assert.ok(ids.has(id), name + " → " + id);
  assert.ok(Object.keys(L.bosses).length >= 30);
});

test("data: Royal Capital graces count as visited once an Ashen Capital grace is lit (alt flags)", () => {
  const F = JSON.parse(readFileSync("data/flags.json", "utf8")), ashen = F.graces.filter(g => g.region === "Leyndell, Ashen Capital").map(g => g.id).sort();
  const royal = F.graces.filter(g => g.region === "Leyndell, Royal Capital");
  assert.ok(ashen.length >= 6 && royal.length >= 9);
  for (const g of royal) assert.deepEqual([...(g.alt || [])].sort(), ashen, g.name);
});

test("data: every grace has its entity id (the save's last grace = entity + 1000), unique, and the advisor names it", async () => {
  const F = JSON.parse(readFileSync("data/flags.json", "utf8")), ents = F.graces.map(g => g.ent);
  assert.ok(ents.every(e => Number.isInteger(e) && e > 0), "graces without ent: run tools/game/graces_from_param.py --flags");
  assert.equal(new Set(ents).size, ents.length);
  const { buildContext } = await import("../functions/api/advice/[char_key].js");
  const g = F.graces.find(x => x.id === 76101); // The First Step
  const ctx = buildContext({ name: "T", class: "Wretch", level: 1 }, { lastGrace: g.ent + 1000, progress: {} }, F, JSON.parse(readFileSync("data/progression.json", "utf8")), null, null);
  assert.ok(ctx.includes("Última gracia de descanso: " + g.name), "advisor context names the last grace");
});

test("data: every Scadutree Fragment (50) and Revered Spirit Ash (25) has a flag and a nearest grace", () => {
  const F = JSON.parse(readFileSync("data/flags.json", "utf8")), names = new Set(F.graces.map(g => g.name));
  for (const [id, total] of [[1075751824, 50], [1075751924, 25]]) { const xs = F.blessings[id];
    assert.equal(xs.reduce((s, x) => s + x[1], 0), total, String(id)); assert.equal(new Set(xs.map(x => x[0])).size, xs.length, "unique flags");
    for (const [flag, n, near, how, es, en] of xs) { assert.ok(flag > 0 && n >= 1); assert.ok(names.has(near), near); assert.match(how, /^(cross|statue|altar|corpse|ground|drop|boss|chalice)$/); assert.ok(es && en, "own location text for " + flag); } }
});

test("data: unobtainable rules name real items and bosses", () => {
  const items = JSON.parse(readFileSync("data/items.json", "utf8")).items, flags = JSON.parse(readFileSync("data/flags.json", "utf8")), rules = JSON.parse(readFileSync("data/unobtainable.json", "utf8")).rules;
  const names = new Set(Object.values(items).map(e => e.n)), bosses = new Set(flags.bosses.map(b => b.name));
  for (const r of rules) { for (const n of r.items) assert.ok(names.has(n), "item " + n); if (r.when.boss) assert.ok(bosses.has(r.when.boss), "boss " + r.when.boss); if (r.when.owns) assert.ok(names.has(r.when.owns), "owns " + r.when.owns); }
});

test("unobtainable: what only Royal Leyndell had is lost once it burns, unless its lot was already picked up", () => {
  const sb = { console, TextDecoder }; sb.self = sb; vm.createContext(sb);
  for (const f of ["src/ersave.js", "src/rules.js", "src/quests.js", "src/pipeline.js"]) vm.runInContext(readFileSync(f, "utf8"), sb, { filename: f });
  const get = f => JSON.parse(readFileSync(f, "utf8")), DB = get("data/items.json"), FLAGS = get("data/flags.json"), UNOBT = get("data/unobtainable.json"), rule = UNOBT.rules.find(r => r.auto === "leyndell");
  const N = "Raging Wolf Armor", id = +Object.keys(DB.items).find(k => DB.items[k].n === N), burnt = FLAGS.bosses.find(b => b.name === "Maliketh, the Black Blade").id;
  sb.ERSave.enrich = () => ({ inventory: [], keyItems: [], storage: [], storageKeys: [], equipped: {} });
  const gone = set => { sb.ERSave.makeFlagReader = () => f => set.includes(f); const P = sb.Pipeline.create({ DB, FLAGS, REQS: get("data/reqs.json"), UNOBT, PICKUPS: null, QUESTS: null, lang: "es" }), c = { slot: 0, eventFlags: new Uint8Array(4) }; P.prep({ steamId: "1", chars: [c] }); return c.gone.has(id); };
  assert.equal(gone([]), false); assert.equal(gone([burnt]), true); assert.equal(gone([burnt, rule.flags[N]]), false);
});

test("equip load follows the game's curve (CalcCorrectGraph 220); nearest grace in words", () => {
  const sb = { console, TextDecoder }; sb.self = sb; vm.createContext(sb); vm.runInContext(readFileSync("src/rules.js", "utf8"), sb); vm.runInContext(readFileSync("src/i18n.js", "utf8"), sb);
  for (const [e, v] of [[8, 45], [25, 72], [37, 86.8], [40, 90.9], [60, 120], [99, 160]]) assert.ok(Math.abs(sb.Rules.maxEquipLoad(e) - v) < .06, "endurance " + e);
  const s = sb.I18N.nearGrace([[1, 74, 31, 0], [2, 300, 2, -1]], f => ({ 1: "A", 2: "B" })[f]); assert.ok(/74/.test(s) && /31/.test(s) && /300/.test(s));
  assert.equal(sb.I18N.nearGrace([[9, 74, 31, 0]], () => null), "");
});

test("data: spent rules (key items used or handed over) name real catalogue key items, bosses and owned items", () => {
  const items = JSON.parse(readFileSync("data/items.json", "utf8")).items, flags = JSON.parse(readFileSync("data/flags.json", "utf8")), spent = JSON.parse(readFileSync("data/unobtainable.json", "utf8")).spent;
  const keyNames = new Set(Object.values(items).filter(e => !e.f && e.c === "key_items").map(e => e.n)), names = new Set(Object.values(items).map(e => e.n)), bosses = new Set(flags.bosses.map(b => b.name));
  assert.ok(Array.isArray(spent) && spent.length > 10);
  const walk = w => { if (typeof w === "number") return assert.ok(w > 0); if (w.any || w.all) return (w.any || w.all).forEach(walk); if (w.boss) return assert.ok(bosses.has(w.boss), "boss " + w.boss); assert.ok(w.item && names.has(w.item), "item " + JSON.stringify(w)); };
  for (const r of spent) { for (const n of r.items) assert.ok(keyNames.has(n), "key item " + n); walk(r.when); assert.ok(r.why && r.why.es && r.why.en); }
});

test("pipeline: a key item handed to an NPC counts as obtained (Alexander's Innards → Jar-Bairn)", async () => {
  const sb = { console, URL, TextDecoder, TextEncoder, localStorage: { getItem: () => null, setItem() {}, removeItem() {} } }; sb.self = sb; vm.createContext(sb);
  for (const f of ["src/ersave.js", "src/rules.js", "src/pipeline.js"]) vm.runInContext(readFileSync(f, "utf8"), sb, { filename: f });
  const get = f => JSON.parse(readFileSync(f, "utf8"));
  const P = sb.Pipeline.create({ DB: get("data/items.json"), FLAGS: get("data/flags.json"), REQS: get("data/reqs.json"), UNOBT: get("data/unobtainable.json"), PICKUPS: null, QUESTS: null, lang: "es" });
  const INNARDS = 0x4000201E, jar = { id: 0x200008A2, name: "Companion Jar" };
  assert.equal(P.computeSpent({ all: [jar] }, () => false).get(INNARDS), "Se los diste a Jar-Bairn (te dio el Companion Jar).");
  assert.ok(P.computeSpent({ all: [] }, id => id === 400460).has(INNARDS), "the quest flag alone is enough");
  assert.equal(P.computeSpent({ all: [] }, () => false).size, 0, "nothing handed over: nothing spent");
  assert.ok(!P.computeSpent({ all: [jar, { id: INNARDS, name: "Alexander's Innards" }] }, () => false).has(INNARDS), "still owned: not spent");
  assert.ok(P.computeSpent({ all: [] }, id => id === 1037429210).has(0x40001FC8), "Rya's Necklace resolves to the catalogue id, not the hidden copy");
  assert.ok(P.computeSpent({ all: [] }, id => id === 11109720).has(0x40000000 + 8920), "Kalé's Bell Bearing given to the Twin Maiden Husks");
  assert.ok(P.computeSpent({ all: [] }, id => id === 1037469306).has(0x40000000 + 8856), "Giant's Prayerbook given to Miriel");
  const kept = JSON.parse(JSON.stringify(P.slim({ enriched: { inventory: [], keyItems: [], storage: [], storageKeys: [], equipped: {} }, spent: new Map([[INNARDS, "x"]]) })));
  P.restore(kept); assert.equal(kept.spent.get(INNARDS), "x");
});

test("data: field bosses that share a name are all there, each with its own label, and no flag is listed twice", () => {
  const { bosses: B, bst } = JSON.parse(readFileSync("data/flags.json", "utf8")), X = JSON.parse(readFileSync("data/overrides/extra_bosses.json", "utf8"));
  assert.equal(new Set(B.map(b => b.id)).size, B.length, "repeated flag");
  const by = new Map(B.map(b => [b.id, b]));
  for (const x of X.bosses) { assert.ok(by.has(x.id), "run tools/add_bosses.py: " + x.name); assert.ok(bst[Math.floor(x.id / 1000)] !== undefined, "flag not in the save's table: " + x.id); }
  for (const id of X.night) assert.equal(by.get(id).night, true);
  const labels = B.map(b => b.label || b.name); assert.equal(new Set(labels).size, labels.length, "repeated label");
  assert.equal(B.filter(b => b.name === "Deathbird").length, 4);
});

test("data: a repeated boss name resolves by its label in routes", async () => {
  const { stopIndex, resolveStop } = await import("../functions/_routes.js");
  const pos = { bosses: [{ flag: 1042380800, x: 1, y: 1, layer: "Layer_TLB" }, { flag: 1044530800, x: 2, y: 2, layer: "Layer_TLB" }] };
  const env = { ASSETS: { fetch: async r => { const p = new URL(r.url).pathname.slice(1); return existsSync(p) ? new Response(readFileSync(p)) : new Response("", { status: 404 }); } },
    ICONS: { get: async k => k === "gamedata/bosses_pos.json" ? { json: async () => pos } : null } };
  const idx = await stopIndex({ env });
  assert.equal(resolveStop(idx, "Deathbird (Capital Outskirts)").pos.x, 2);
  assert.equal(resolveStop(idx, "Deathbird").name, "Deathbird");
});

test("data: boss_places.json names real bosses, regions and places", () => {
  const flags = JSON.parse(readFileSync("data/flags.json", "utf8")), places = JSON.parse(readFileSync("data/places.json", "utf8")).places;
  const BP = JSON.parse(readFileSync("data/overrides/boss_places.json", "utf8"));
  const bosses = new Set(flags.bosses.map(b => b.name)), regions = new Set(flags.bosses.map(b => b.region));
  // a target is a wiki place or a site of grace (graces get their position from gamedata/graces_pos.json, not in this repo)
  const targets = new Set(places.map(p => p.name.toLowerCase()).concat(flags.graces.map(g => g.name.toLowerCase())));
  for (const [k, v] of Object.entries(BP)) { if (k.startsWith("_")) continue; assert.ok(bosses.has(k), "boss " + k); assert.ok(targets.has(v.at.toLowerCase()), k + " → " + v.at); }
  for (const [k, v] of Object.entries(BP._regions || {})) { if (k.startsWith("_")) continue; assert.ok(regions.has(k), "region " + k); assert.ok(targets.has(v.at.toLowerCase()), k + " → " + v.at); }
});

test("data: Knight Leontiel's drops are pinned at one place, the Wailing Dunes", () => {
  const items = JSON.parse(readFileSync("data/items.json", "utf8")).items, P = JSON.parse(readFileSync("data/places.json", "utf8"));
  const ids = Object.keys(items).filter(id => items[id].n.startsWith("Leontiel's ")); assert.equal(ids.length, 5);
  for (const id of ids) assert.deepEqual((P.items[id] || []).map(i => P.places[i].name), ["Wailing Dunes"], items[id].n);
});

test("data: item_places.json (reviewed pins) is applied in places.json, and same-named places far apart are both there", () => {
  const items = JSON.parse(readFileSync("data/items.json", "utf8")).items, P = JSON.parse(readFileSync("data/places.json", "utf8"));
  const O = JSON.parse(readFileSync("data/overrides/item_places.json", "utf8")), ids = new Map(Object.entries(items).map(([id, e]) => [e.n, id]));
  for (const [n, want] of Object.entries(O)) { if (n.startsWith("_")) continue; assert.ok(ids.has(n), "unknown item " + n);
    assert.deepEqual((P.items[ids.get(n)] || []).map(i => P.places[i].name).concat(P.graces[ids.get(n)] || []).sort(), want.map(w => w.replace(/^(Minor Erdtree) \(.+$/, "$1")).sort(), n); }
  for (const n of ["Artist's Shack", "Artist's Shack (Liurnia)", "Isolated Merchant's Shack", "Isolated Merchant's Shack (Dragonbarrow)"]) assert.equal(P.places.filter(p => p.name === n).length, 1, n);
});

test("spoilers: the fog of war reveals what is near a grace touched or a boss beaten, on the same layer, and the switch persists", async () => {
  const store = {}, sb = { localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } } }; sb.self = sb; vm.createContext(sb);
  const r = await fetch(BASE + "/src/spoilers.js"); assert.equal(r.status, 200, "served"); vm.runInContext(await r.text(), sb, { filename: "src/spoilers.js" });
  const S = sb.Spoilers, G = JSON.parse(readFileSync("tests/fixtures/graces_pos.json", "utf8")).graces, B = JSON.parse(readFileSync("tests/fixtures/bosses_pos.json", "utf8")).bosses;
  assert.equal(S.on(), false); let heard = null; S.onChange(v => { heard = v; }); S.set(true); assert.equal(S.on(), true); assert.equal(heard, true); S.set(false); assert.equal(S.on(), false);
  const none = S.fog({ progress: { graces: [], bosses: [] } }, { graces: G, bosses: B });
  assert.equal(none.seen(3300, 6900, "Layer_TLB"), false, "nothing touched: everything is fog");
  const c = { progress: { graces: [G[0].flag], bosses: [B[0].flag] } }, f = S.fog(c, { graces: G, bosses: B });
  assert.equal(f.seen(G[0].x + 100, G[0].y - 100, "Layer_TLB"), true, "near a touched grace");
  assert.equal(f.seen(G[0].x + 100, G[0].y - 100, "gugr"), false, "same spot, other layer");
  assert.equal(f.seen(G[0].x + S.RADIUS + 50, G[0].y, "tlb"), false, "beyond the radius");
  assert.equal(f.seen(B[0].x, B[0].y + 10, "Layer_SOTE"), true, "near a beaten boss");
  assert.equal(f.seen(null, null, "tlb"), false, "no position: not revealed by the fog");
});

test("spoilers: the account switch reaches the advisor (filtered context, rule, cache hash) and the Worker fog matches the site's", async () => {
  const { makeFog, RADIUS } = await import("../functions/_spoilers.js");
  const sb = { localStorage: { getItem: () => null, setItem() {}, removeItem() {} } }; sb.self = sb; vm.createContext(sb); vm.runInContext(readFileSync("src/spoilers.js", "utf8"), sb);
  assert.equal(RADIUS, sb.Spoilers.RADIUS, "same radius on the Worker and the site");
  const F = JSON.parse(readFileSync("data/flags.json", "utf8")), G = JSON.parse(readFileSync("tests/fixtures/graces_pos.json", "utf8")).graces, B = JSON.parse(readFileSync("tests/fixtures/bosses_pos.json", "utf8")).bosses;
  const margit = F.bosses.find(b => b.name === "Margit, the Fell Omen"), g0 = F.graces.find(g => g.id === G[0].flag);
  const fog = makeFog({ progress: { graces: [G[0].flag], bosses: [margit.id] } }, F, G, B, [{ x: G[0].x + 50, y: G[0].y, layer: "Layer_TLB", items: [{ id: 123 }] }]);
  assert.equal(fog.grace(g0), true, "touched"); assert.equal(fog.boss(margit), true, "beaten"); assert.equal(fog.item(123), true, "item lying near a touched grace"); assert.equal(fog.item(456), false, "no position: hidden");
  assert.equal(fog.region(margit.region), true, "region of a beaten boss counts as visited");
  const midra = F.bosses.find(b => b.id === B[0].flag); assert.equal(fog.boss(midra), false, "far, other layer");
  // the advisor: same switch, filtered context, rule in the system prompt, part of the cache hash
  const A = "/api/advice/" + encodeURIComponent(CK);
  const before = await j(A + "?lang=es"); assert.equal(before.body.stale, false);
  await j("/api/me", { method: "PATCH", body: { nospoil: true } });
  const ctx = await j(A + "?ctx=1"); assert.equal(ctx.body.nospoil, true); assert.match(ctx.body.context, /^# Modo sin spoilers ACTIVADO/); assert.match(ctx.body.context, /jefes pendientes en zonas aún sin descubrir, ocultos/);
  assert.equal((await j(A + "?lang=es")).body.stale, true, "switching it makes the report stale");
  await j("/api/me", { method: "PATCH", body: { nospoil: false } });
  assert.equal((await j(A + "?lang=es")).body.stale, false, "off = the old hash again");
  assert.doesNotMatch((await j(A + "?ctx=1")).body.context, /Modo sin spoilers/);
  const { SYSTEM, SYSTEM_EN } = await import("../functions/api/advice/[char_key].js"); assert.match(SYSTEM, /Modo sin spoilers ACTIVADO/); assert.match(SYSTEM_EN, /Modo sin spoilers ACTIVADO/);
});

test("i18n: search boxes match every word typed, in any order (I18N.matcher)", () => {
  const sandbox = { localStorage: { getItem: () => null, setItem() {} }, location: { href: "http://x/", search: "" }, navigator: { language: "es-ES" }, document: { documentElement: {} }, console };
  sandbox.self = sandbox; vm.createContext(sandbox); vm.runInContext(readFileSync("src/i18n.js", "utf8"), sandbox);
  const m = q => sandbox.I18N.matcher(q);
  assert.ok(m("Carian Sword")("Carian Sorcery Sword")); assert.ok(m("sword carian")("Carian Sorcery Sword")); assert.ok(m("sorc sw")("Carian Sorcery Sword"));
  assert.ok(!m("carian greatsword")("Carian Sorcery Sword")); assert.ok(m("")("anything"));
  assert.ok(m("espada hechiceria")("Espada de hechicería")); assert.ok(m("ranni tower")("Ranni the Witch", "Three Sisters", "Ranni's Rise Tower"));
});

test("i18n: every Spanish key used in the pages has an English translation", () => {
  // run src/i18n.js in a sandbox as an English browser: T(key) returns the key itself when there is no translation
  const sandbox = { localStorage: { getItem: k => (k === "tl.lang" ? "en" : null), setItem() {} }, location: { href: "http://x/", search: "" }, navigator: { language: "en-GB" }, document: { documentElement: {} }, console };
  sandbox.self = sandbox; vm.createContext(sandbox); vm.runInContext(readFileSync("src/i18n.js", "utf8"), sandbox);
  const en = new Proxy({}, { has: (_, k) => sandbox.I18N.has(k) });
  const used = new Set(); const files = ["src/app.js", "src/build.js", "src/shell.js", "map.html", "index.html", "about.html", "privacy.html", "guide.html"];
  for (const f of files) { const s = readFileSync(f, "utf8"); for (const m of s.matchAll(/\bT\("((?:[^"\\]|\\.)*)"/g)) { try { used.add(JSON.parse('"' + m[1] + '"')); } catch (e) { used.add(m[1]); } } for (const m of s.matchAll(/data-i18n(?:-title)?="([^"]+)"/g)) used.add(m[1]); }
  const missing = [...used].filter(k => !(k in en)); assert.deepEqual(missing, [], "missing EN for: " + missing.slice(0, 20).join(" | "));
});

test("ar: the attack-rating calculator reads gamedata/ar.json and applies the game's formula", async () => {
  const r = await fetch(BASE + "/gamedata/ar.json"); assert.equal(r.status, 200); const data = await r.json(); assert.ok(data.weapons.rows["1000000"], "Dagger row in the fixture (columnar)");
  const sb = { self: null, fetch: async () => ({ ok: true, json: async () => data }) }; sb.self = sb; vm.createContext(sb); vm.runInContext(readFileSync("src/ar.js", "utf8"), sb);
  assert.equal(await sb.AR.load(), true);
  const st = { strength: 60, dexterity: 13, intelligence: 9, faith: 9, arcane: 7 };
  const dagger = sb.AR.compute(1000000, 0, st, false); // 74 base; STR 27.5 % × curve(60)=75 % → 15.3; DEX 65 % × curve(13)≈16.5 % → 7.9
  assert.equal(dagger.total, 97); assert.equal(JSON.stringify(dagger.scaling), JSON.stringify({ str: "D", dex: "C", int: "-", fai: "-", arc: "-" })); assert.equal(dagger.unmet.length, 0);
  const heavy25 = sb.AR.compute(1000125, 25, st, false); // the save's id carries infusion (×100) and level: 1000125 = Heavy Dagger +25
  assert.equal(heavy25.types[0].base, 167); assert.equal(heavy25.scaling.str, "A"); assert.equal(heavy25.maxLevel, 25);
  const magic = sb.AR.compute(1000400, 0, { strength: 4, dexterity: 4, intelligence: 60, faith: 1, arcane: 1 }, true); // two-handed: STR 6 ≥ 5 ok, DEX 4 < 9 → −40 % of the physical base
  assert.equal(JSON.stringify(magic.unmet), JSON.stringify(["dex"])); assert.equal(magic.types[0].bonus, -22); assert.equal(magic.types[1].total, 83);
  assert.equal(sb.AR.compute(999, 0, st), null);
});

test("build: the planner spends levels on the most AR, meets requirements first and compares affinities", async () => {
  const data = JSON.parse(readFileSync("tests/fixtures/ar.json", "utf8"));
  const sb = { self: null, fetch: async () => ({ ok: true, json: async () => data }) }; sb.self = sb; vm.createContext(sb);
  vm.runInContext(readFileSync("src/ar.js", "utf8"), sb); vm.runInContext(readFileSync("src/build.js", "utf8"), sb);
  assert.equal(await sb.AR.load(), true); const { AR, Build } = sb;
  assert.equal(JSON.stringify(Build.affinities(AR, 1000125).map(a => a.name)), JSON.stringify(["Standard", "Heavy", "Fire"])); // fixture rows 1000000, 1000100, 1000400 (offset 400 = Fire in the game; the fixture gives it magic damage)
  assert.equal(Build.WHETBLADE.Magic, "Glintstone Whetblade"); assert.equal(Build.WHETBLADE.Standard, undefined);
  const base = { vigor: 10, mind: 10, endurance: 10, strength: 4, dexterity: 4, intelligence: 9, faith: 9, arcane: 9 };
  assert.equal(Build.effective(base, { strength: 5 }, { strength: 95 }).strength, 99); // capped at 99
  const r = Build.optimize(AR, { id: 1000000, level: 0, base, bonus: {}, points: 40, minVigor: 20, twoHand: false });
  assert.equal(r.add.vigor, 10); assert.ok(r.met, "dagger requirements met"); assert.equal(r.spent + r.left, 40);
  assert.ok(!r.add.intelligence && !r.add.faith && !r.add.arcane, "no points on stats the dagger does not scale with");
  const plain = AR.compute(1000000, 0, Build.effective(base, {}, { vigor: 10, strength: 15, dexterity: 15 }), false).total;
  assert.ok(r.ar.total >= plain, `optimized ${r.ar.total} ≥ even split ${plain}`);
  const short = Build.optimize(AR, { id: 1000400, level: 0, base, bonus: {}, points: 2, minVigor: 0, twoHand: false }); // the fixture row needs DEX 9
  assert.equal(short.met, false);
  const cmp = Build.compareAffinities(AR, 1000000, 0, Build.effective(base, {}, r.add), false);
  assert.equal(cmp.length, 3); assert.ok(cmp[0].ar >= cmp[1].ar || cmp[0].unmet.length < cmp[1].unmet.length);
  assert.equal(Build.levelsCost(12, 2, l => l), 25);
  // weapon ranking: every affinity computed, best first; somber weapons use the matching stone tier (+25 ↔ +10, +20 ↔ +8)
  assert.equal(Build.somberLevel(20), 8); assert.equal(Build.somberLevel(25), 10); assert.equal(Build.regularLevel(7), 18); assert.equal(Build.regularLevel(10), 25);
  const weak = { strength: 4, dexterity: 4, intelligence: 60, faith: 9, arcane: 9 };
  const rk = Build.rank(AR, [{ id: 1000000, name: "Dagger", max: 25 }, { id: 999990000, name: "Nothing" }], { stats: weak, level: 0, twoHand: false });
  assert.equal(rk.length, 1, "weapons without param rows are left out"); assert.equal(rk[0].affs.length, 3); assert.equal(rk[0].lv, 0);
  assert.ok(rk[0].affs.every((a, i, xs) => !i || xs[i - 1].r.unmet.length < a.r.unmet.length || xs[i - 1].r.unmet.length === a.r.unmet.length && xs[i - 1].r.total >= a.r.total), "met first, then AR");
  assert.equal(rk[0].best, rk[0].affs[0]);
  assert.equal(Build.rank(AR, [{ id: 1000000, name: "Dagger", max: 10 }], { stats: weak, level: 25, twoHand: false })[0].lv, 10);
  // armor: served from the bucket; poise and resistances add, negation multiplies (20 % and 10 % → 28 %)
  const ra = await fetch(BASE + "/gamedata/armor.json"); assert.equal(ra.status, 200); const armor = await ra.json();
  const a = Build.armorStats(armor, [268575456, 268575556, null, 999]);
  assert.equal(a.pieces, 2); assert.equal(a.weight, 15); assert.equal(a.poise, 30); assert.equal(a.neg.phys, 28); assert.equal(a.res.immunity, 50);
  assert.equal(Build.armorStats(null, [268575456]).neg.phys, 0);
});

test("quests: gamedata/quests.json is served, evaluated from flags/bosses/items, and reaches the advisor context", async () => {
  const r = await fetch(BASE + "/gamedata/quests.json"); assert.equal(r.status, 200); const Q = await r.json();
  const sb = { self: null }; sb.self = sb; vm.createContext(sb); vm.runInContext(readFileSync("src/quests.js", "utf8"), sb); const Qs = sb.Quests;
  const ctx = (flags, bosses = [], items = []) => ({ flag: id => flags.includes(id), boss: n => bosses.includes(n), item: n => items.includes(n) });
  const ev = (...a) => Qs.evaluate(Q, ctx(...a)).filter(r => r.id === "demo");
  const [o] = Qs.evaluate(Q, ctx([2002, 2001])); assert.equal(o.failed, true); assert.equal(o.next, null); assert.equal(Qs.status(o), "failed");
  const [o3] = Qs.evaluate(Q, ctx([2002, 2001, 2004])); assert.equal(o3.failed, false, "not: a flag that saves the quest");
  const [o2] = Qs.evaluate(Q, ctx([2002])); assert.equal(Qs.status(o2), "on"); assert.ok(Qs.urgency(Q.quests[0], o2) >= 100, "a choice next comes first");
  let [q] = ev([]); assert.equal(q.started, false); assert.equal(q.next, "b");
  [q] = ev([1002]); assert.deepEqual([...q.done], ["b"]); assert.equal(q.next, "c");
  [q] = ev([], [], ["Dark Moon Ring"]); assert.deepEqual([...q.done], ["b", "c", "d"], "earlier required steps are implied, the optional one is not"); assert.deepEqual([...q.seen], ["d"]); assert.equal(q.next, "e");
  [q] = ev([1005]); assert.equal(q.started, false, "all: needs every flag");
  [q] = ev([1001, 1005, 1006]); assert.equal(q.complete, true); assert.equal(q.next, null);
  const sk = (...a) => Qs.evaluate(Q, ctx(...a)).find(r => r.id === "skip");
  q = sk([4001, 4004]); assert.deepEqual([...q.missed], ["s2", "s3"], "a later optional step done: the earlier required ones are missed"); assert.equal(q.complete, true); assert.equal(Qs.status(q), "done");
  q = sk([4001, 4009]); assert.deepEqual([...q.missed], ["s2"], "a step's own miss condition"); assert.equal(q.next, "s3");
  q = sk([4001, 4003]); assert.deepEqual([...q.done], ["s1", "s2", "s3"], "a later required step still implies done, not missed"); assert.deepEqual([...q.missed], []);
  const rq = Qs.reconcile(Q, [sk([4001, 4009])]).find(r => r.id === "skip"); assert.deepEqual([...rq.missed], ["s2"], "reconcile keeps a miss it can't re-test");
  // quest rewards: got by owning the item or by its lot flag; lost when the quest failed, its step was missed or `lost` holds
  q = sk([4001]); assert.deepEqual([...q.got], []); assert.deepEqual([...q.lost], [], "nothing lost while the quest can go on");
  q = sk([4001, 4009, 4103]); assert.deepEqual([...q.lost], ["Magic Scorpion Charm", "Daedicar's Woe"], "missed step + own lost condition");
  assert.equal(Qs.lostWhy(Q.quests.find(x => x.id === "skip"), q, "Daedicar's Woe", "es"), "Motivo propio");
  q = sk([4001, 4009, 4101], [], ["Daedicar's Woe"]); assert.deepEqual([...q.got], ["Magic Scorpion Charm", "Daedicar's Woe"], "flag or owned = got"); assert.deepEqual([...q.lost], []);
  { const o = Qs.evaluate(Q, ctx([2002, 2001])).find(r => r.id === "other"); assert.deepEqual([...o.lost], ["Arsenal Charm"], "failed quest: its rewards are lost, except a nofail death drop"); assert.match(Qs.lostWhy(Q.quests.find(x => x.id === "other"), o, "Arsenal Charm", "es"), /Misión de Other NPC fallida/);
    assert.deepEqual([...Qs.reconcile(Q, [o]).find(r => r.id === "other").lost], ["Arsenal Charm"], "reconcile keeps the rewards"); }
  // availability of a reward as far as its quest goes (the map's "Disponibilidad" row)
  { const SQ = Q.quests.find(x => x.id === "skip"), av = (rs, w, q2 = SQ) => Qs.avail(Q, rs, q2, w).state, m = SQ.rewards[0], at = (...f) => [sk(...f)];
    assert.equal(av(at([]), m), "wait", "a required step comes first"); assert.equal(av(at([4001]), m), "now", "its step is the next one"); assert.equal(av(at([4001, 4002]), m), "now", "its step is done, not picked up yet");
    assert.equal(av(at([4001, 4009]), m), "lost"); assert.equal(av(at([4001, 4101]), m), "got"); assert.equal(av(at([4001, 4009]), { ...m, alt: true }), "now", "another source: never lost with the quest");
    assert.equal(av(at([4001]), { item: "X" }), "wait", "a death drop waits until the quest is closed"); assert.equal(av(at([4001, 4002, 4003]), { item: "X" }), "now");
    assert.equal(av(at([4001]), { item: "X", after: ["skip", "s2"] }), "wait"); assert.equal(av(at([4001, 4002]), { item: "X", after: ["skip", "s2"] }), "now");
    const OQ = Q.quests.find(x => x.id === "other"), dead = Qs.evaluate(Q, ctx([2002, 2001])); assert.equal(av(dead, OQ.rewards[0], OQ), "lost"); assert.equal(av(dead, OQ.rewards[1], OQ), "now", "failed quest: the death drop is there"); assert.equal(av(dead, { item: "X", nofail: "unsure" }, OQ), "wait");
    assert.equal(av([], m), "wait", "no results"); }
  { const alt = JSON.parse(JSON.stringify(Q)); alt.quests.find(x => x.id === "other").rewards[0].alt = true; assert.deepEqual([...Qs.evaluate(alt, ctx([2002, 2001])).find(r => r.id === "other").lost], [], "alt: a failed quest does not lose it"); }
  const Sk = Qs.summarize(Q, [sk([4001, 4004])]); assert.equal(Sk[0].d, 3); assert.equal(Sk[0].x, 2);
  const rl = await fetch(BASE + "/gamedata/quest_locks.json"); assert.equal(rl.status, 200, "quest locks are public"); const QL = Qs.withLocks(Q, await rl.json());
  const dq = QL.quests.find(x => x.id === "demo"); assert.equal(dq.locks.map(l => l.id).join(), "demo-lock,demo-dep", "none entries are records only");
  let [ql] = Qs.evaluate(QL, ctx([1002, 3001])).filter(r => r.id === "demo"); assert.equal(ql.failed, true, "a lock's when fails the quest"); assert.deepEqual([...ql.why], ["demo-lock"], "a failed quest says which lock failed it");
  assert.deepEqual([...Qs.reconcile(QL, [ql]).find(r => r.id === "demo").why], ["demo-lock"], "reconcile keeps the reason");
  [ql] = Qs.evaluate(QL, ctx([1002, 3002])).filter(r => r.id === "demo"); assert.equal(ql.failed, false, "a none entry never fails it");
  { const o = Qs.evaluate(QL, ctx([2002, 2001])).find(r => r.id === "other"); assert.equal(o.failed, true, "the quest's own fail still counts"); assert.deepEqual([...o.why], [], "own fail: no lock to name"); }
  const S = Qs.summarize(Q, ev([1002])); assert.equal(S[0].d, 1); assert.equal(S[0].t, 4); assert.equal(S[0].next, "Paso C");
  const put = await j("/api/characters", { method: "PUT", body: { characters: [{ char_key: CK, name: "Tester", level: 30, class: "Prophet", playtime: 3600, summary: summary(30, { quests: JSON.parse(JSON.stringify(S)) }) }] } }); assert.equal(put.status, 200);
  const c = await j("/api/advice/" + encodeURIComponent(CK) + "?ctx=1"); assert.match(c.body.context, /Misiones de NPC .*Demo NPC 1\/4 pasos, en curso — siguiente: Paso C/);
});
test("data: quests.json (nextgrace-assets, when checked out next to this repo) names real bosses and items, unique step ids", () => {
  let Q; try { Q = JSON.parse(readFileSync("../nextgrace-assets/gamedata/quests.json", "utf8")); } catch (e) { return; } // not in CI: the file is private
  const items = JSON.parse(readFileSync("data/items.json", "utf8")).items, flags = JSON.parse(readFileSync("data/flags.json", "utf8"));
  const names = new Set(Object.values(items).map(e => e.n)), bosses = new Set(flags.bosses.map(b => b.name));
  let gpos = []; try { gpos = JSON.parse(readFileSync("../nextgrace-assets/gamedata/graces_pos.json", "utf8")).graces; } catch (e) {}
  const placeNames = new Set([...JSON.parse(readFileSync("data/places.json", "utf8")).places.filter(p => !p.region).map(p => p.name), ...gpos.map(g => g.name), ...bosses].map(n => n.toLowerCase())); // "at": what map.html can pin
  const walk = c => { if (typeof c === "number") return assert.ok(flags.bst[Math.floor(c / 1000)] !== undefined, "flag not in the save's table: " + c); if (c.any || c.all) return (c.any || c.all).forEach(walk); if (c.not != null) return walk(c.not); if (c.boss) return assert.ok(bosses.has(c.boss), "boss " + c.boss); if (c.item) return assert.ok(names.has(c.item), "item " + c.item); assert.fail("bad condition " + JSON.stringify(c)); };
  let QL = { locks: [] }; try { QL = JSON.parse(readFileSync("../nextgrace-assets/gamedata/quest_locks.json", "utf8")); } catch (e) {}
  const qids = new Set(Q.quests.map(q => q.id)), lids = QL.locks.map(l => l.id); assert.equal(new Set(lids).size, lids.length, "unique lock ids");
  for (const l of QL.locks) { assert.ok(qids.has(l.quest), "lock " + l.id + " → quest " + l.quest); assert.ok(["lock", "dep", "none"].includes(l.kind), l.id); assert.ok(["game", "community", "rejected"].includes(l.status), l.id); assert.ok(l.t && l.t.es && l.t.en && Array.isArray(l.evidence) && l.evidence.length, l.id); if (l.when != null) walk(l.when); }
  for (const q of Q.quests) { const ids = q.steps.map(s => s.id); assert.equal(new Set(ids).size, ids.length, q.id); for (const s of q.steps) { walk(s.when); if (s.miss != null) walk(s.miss); assert.ok(s.t.es && s.t.en, q.id + "/" + s.id); if (s.at) assert.ok(placeNames.has(s.at.toLowerCase()), "map place " + s.at); } if (q.fail) walk(q.fail);
    for (const w of q.rewards || []) { assert.ok(names.has(w.item), "reward item " + w.item); if (w.flag != null) walk(w.flag); if (w.after) { const o = Q.quests.find(x => x.id === w.after[0]); assert.ok(o && o.steps.some(x => x.id === w.after[1]), q.id + " reward after " + w.after); } if (w.at) assert.ok(w.at.length === 3 && w.at[0] > 0 && w.at[1] > 0 && /^Layer_(TLB|GUGR|SOTE)$/.test(w.at[2]), q.id + " reward at " + w.at); if (w.id) assert.equal((items[w.id] || {}).n, w.item, "reward id " + w.id); if (w.step) assert.ok(ids.includes(w.step), q.id + " reward step " + w.step); if (w.lost != null) walk(w.lost); if (w.why) assert.ok(w.why.es && w.why.en, w.item); } }
});

test("data: boss alt flags are well-formed (Lansseax's two spots, Garris)", () => {
  const flags = JSON.parse(readFileSync("data/flags.json", "utf8")), by = new Map(flags.bosses.map(b => [b.name, b]));
  for (const b of flags.bosses) if (b.alt) { assert.ok(Array.isArray(b.alt) && b.alt.every(Number.isInteger), b.name); assert.ok(!b.alt.includes(b.id), b.name); }
  assert.deepEqual(by.get("Ancient Dragon Lansseax").alt, [1037510800]);
  assert.deepEqual(by.get("Necromancer Garris").alt, [31190850]);
});

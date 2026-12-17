// GET /api/achievements?lang=es|en → the signed-in account's Elden Ring achievements on Steam:
//   { state: "ok", total, done, pct, list: [{ id, name, name_en, desc, hidden, done, at, global }] }
//   or { state: "private" | "nostats" | "unavailable" | "error" } (game details private, no stats, no STEAM_API_KEY, Steam down).
// Steam Web API (STEAM_API_KEY secret): GetPlayerAchievements on every call (never stored), plus the achievement schema
// (localized and English, the English names key data/achievements.json) and the global unlock rates, cached a day in the
// Cache API (the cache key never carries the API key). STEAM_MOCK (tests/run.sh) answers with made-up data instead.
import { handler, requireUser, json } from "../_lib.js";

const APPID = 1245620, DAY = 86400;
const LANG = { es: "spanish", en: "english" };

// tests: three made-up achievements + one that names a real boss (data/achievements.json links it), one hidden
const MOCK = {
  schema: l => ({ game: { availableGameStats: { achievements: [
    { name: "ACH_A", displayName: l === "spanish" ? "Logro de prueba A" : "Test achievement A", hidden: 0, description: "A" },
    { name: "ACH_B", displayName: l === "spanish" ? "Logro de prueba B" : "Test achievement B", hidden: 0, description: "B" },
    { name: "ACH_C", displayName: "Shardbearer Godrick", hidden: 1, description: "" },
    { name: "ACH_D", displayName: l === "spanish" ? "Logro de prueba D" : "Test achievement D", hidden: 1, description: "" },
  ] } } }),
  player: { playerstats: { success: true, achievements: [{ apiname: "ACH_A", achieved: 1, unlocktime: 1700000000 }, { apiname: "ACH_B", achieved: 0, unlocktime: 0 }, { apiname: "ACH_C", achieved: 0, unlocktime: 0 }, { apiname: "ACH_D", achieved: 1, unlocktime: 1710000000 }] } },
  global: { achievementpercentages: { achievements: [{ name: "ACH_A", percent: "80.5" }, { name: "ACH_B", percent: 12.3 }, { name: "ACH_C", percent: "60" }, { name: "ACH_D", percent: "2.1" }] } },
};

async function cached(key, ttl, load) {
  const cache = typeof caches !== "undefined" && caches.default, req = new Request("https://cache.nextgrace.internal/steam/" + key);
  if (cache) { const hit = await cache.match(req); if (hit) return hit.json(); }
  const data = await load();
  if (cache && data) await cache.put(req, new Response(JSON.stringify(data), { headers: { "content-type": "application/json", "cache-control": `max-age=${ttl}` } }));
  return data;
}
async function getJson(url) { const r = await fetch(url, { headers: { accept: "application/json" } }); let d = null; try { d = await r.json(); } catch (e) {} return { status: r.status, ok: r.ok, data: d }; }

async function schema(env, l) {
  if (env.STEAM_MOCK) return MOCK.schema(l).game.availableGameStats.achievements;
  return cached("schema-" + l, DAY, async () => {
    const r = await getJson(`https://api.steampowered.com/ISteamUserStats/GetSchemaForGame/v2/?key=${encodeURIComponent(env.STEAM_API_KEY)}&appid=${APPID}&l=${l}&format=json`);
    const a = r.ok && r.data && r.data.game && r.data.game.availableGameStats && r.data.game.availableGameStats.achievements;
    return a && a.length ? a.map(x => ({ name: x.name, displayName: x.displayName, hidden: x.hidden, description: x.description || "" })) : null;
  });
}
async function globalRates(env) {
  if (env.STEAM_MOCK) return MOCK.global.achievementpercentages.achievements;
  return cached("global", DAY, async () => {
    const r = await getJson(`https://api.steampowered.com/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v0002/?gameid=${APPID}&format=json`);
    return (r.ok && r.data && r.data.achievementpercentages && r.data.achievementpercentages.achievements) || null;
  }).catch(() => null);
}
/** → { state, list? } for the player's unlocks */
async function player(env, steamid) {
  if (env.STEAM_MOCK) return { state: "ok", list: MOCK.player.playerstats.achievements };
  const r = await getJson(`https://api.steampowered.com/ISteamUserStats/GetPlayerAchievements/v1/?key=${encodeURIComponent(env.STEAM_API_KEY)}&steamid=${steamid}&appid=${APPID}&format=json`);
  const ps = r.data && r.data.playerstats;
  if (r.ok && ps && ps.success) return { state: "ok", list: ps.achievements || [] };
  const err = String((ps && ps.error) || "");
  if (r.status === 403 || /not public/i.test(err)) return { state: "private" };
  if (r.status === 401) return { state: "unavailable" };
  if (r.status === 400 || /no stats/i.test(err)) return { state: "nostats" };
  return { state: "error" };
}

export const onRequestGet = handler(async context => {
  const { env, request } = context;
  const u = await requireUser(context);
  if (!env.STEAM_API_KEY && !env.STEAM_MOCK) return json({ state: "unavailable" });
  const lang = new URL(request.url).searchParams.get("lang") === "en" ? "en" : "es";
  try {
    const [p, loc, en, rates] = await Promise.all([player(env, u.steamid), schema(env, LANG[lang]), lang === "en" ? null : schema(env, "english"), globalRates(env)]);
    if (p.state !== "ok") return json({ state: p.state });
    const sch = loc || en; if (!sch) return json({ state: "error" });
    const enBy = new Map((en || loc).map(x => [x.name, x])), rate = new Map((rates || []).map(x => [x.name, Math.round(parseFloat(x.percent) * 10) / 10]));
    const got = new Map(p.list.map(x => [x.apiname, x]));
    const list = sch.map(x => { const g = got.get(x.name) || {}; const e = enBy.get(x.name) || x;
      return { id: x.name, name: x.displayName, name_en: e.displayName, desc: x.description || e.description || "", hidden: !!x.hidden, done: !!g.achieved, at: g.achieved && g.unlocktime ? new Date(g.unlocktime * 1000).toISOString() : null, global: rate.has(x.name) ? rate.get(x.name) : null }; });
    const done = list.filter(x => x.done).length;
    return json({ state: "ok", total: list.length, done, pct: list.length ? Math.round(100 * done / list.length) : 0, list });
  } catch (e) { console.error("achievements", e); return json({ state: "error" }); }
});

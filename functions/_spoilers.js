// Spoiler-free mode on the Worker side (tl-v194): the advisor's context (buildContext) and the MCP tools hide what the character
// has not discovered yet, with the same fog of war as the site (src/spoilers.js: everything within RADIUS map pixels of a grace
// the save has touched or of a boss it has beaten, same map layer). Keep RADIUS and the rules in step with that file.
//
// The switch is the menu's "Modo sin spoilers", stored in the account (users.nospoil, PATCH /api/me) so the advisor and the
// MCP follow it with nothing else to set. What is already done always shows; pending things outside the fog are left out and
// counted. A grace or boss with no position in the game data falls back to "its region has been visited"; an item with no
// pickup position stays hidden (as on the site).
import { ensureSchema } from "./_lib.js";
import { gameData } from "./_routes.js";

export const RADIUS = 600;

/** Is the spoiler-free mode on for this account? */
export async function noSpoil(env, steamid) {
  if (!env.DB || !steamid) return false;
  await ensureSchema(env);
  const r = await env.DB.prepare("SELECT nospoil FROM users WHERE steamid = ?").bind(steamid).first();
  return !!(r && r.nospoil);
}

const layer = l => /gugr/i.test(l || "") ? "gugr" : /sote/i.test(l || "") ? "sote" : "tlb";

/** The fog for a character summary S (S.progress) and flags.json. gpos / bpos: graces_pos / bosses_pos entries ({ flag, x, y,
 * layer }); pickups: pickups_pos entries ({ x, y, layer, items: [{ id }] }), only needed for item(). */
export function makeFog(S, FLAGS, gpos, bpos, pickups) {
  const p = (S && S.progress) || {}, gv = new Set(p.graces || []), bd = new Set(p.bosses || []), points = [];
  for (const g of gpos || []) if (gv.has(g.flag) && g.x != null) points.push({ x: g.x, y: g.y, l: layer(g.layer) });
  for (const b of bpos || []) if (bd.has(b.flag) && b.x != null) points.push({ x: b.x, y: b.y, l: layer(b.layer) });
  const r2 = RADIUS * RADIUS;
  const seen = (x, y, l) => { if (x == null || y == null) return false; l = layer(l); for (const q of points) { if (q.l !== l) continue; const dx = q.x - x, dy = q.y - y; if (dx * dx + dy * dy <= r2) return true; } return false; };
  // regions the save has been to: the fallback for a grace or boss with no position
  const regs = new Set((FLAGS.graces || []).filter(g => gv.has(g.id)).map(g => g.region).concat((FLAGS.bosses || []).filter(b => bd.has(b.id)).map(b => b.region)));
  const gp = new Map((gpos || []).map(g => [g.flag, g])), bp = new Map((bpos || []).map(b => [b.flag, b]));
  const itemPos = new Map(); for (const pk of pickups || []) for (const x of pk.items || []) (itemPos.get(x.id) || itemPos.set(x.id, []).get(x.id)).push(pk);
  const at = (q, region) => q && q.x != null ? seen(q.x, q.y, q.layer) : regs.has(region);
  return {
    seen, regions: regs,
    grace: g => gv.has(g.id) || at(gp.get(g.id), g.region),
    boss: b => bd.has(b.id) || at(bp.get(b.id), b.region),
    item: id => (itemPos.get(+id) || []).some(pk => seen(pk.x, pk.y, pk.layer)),
    region: r => regs.has(r),
  };
}

/** Loads the positions from the bucket and builds the fog (items: also load pickups_pos.json, a bigger file). */
export async function loadFog(env, S, FLAGS, { items = false } = {}) {
  const [G, B, PK] = await Promise.all([gameData(env, "gamedata/graces_pos.json"), gameData(env, "gamedata/bosses_pos.json"), items ? gameData(env, "gamedata/pickups_pos.json") : null]);
  return makeFog(S, FLAGS, (G && G.graces) || [], (B && B.bosses) || [], (PK && PK.pickups) || []);
}

/** What the MCP tells Claude when the mode is on (initialize instructions and the end of every tool answer). */
export const MCP_NOTE = "The user has spoiler-free mode ON (Next Grace menu): the data only shows what this character has already discovered (areas near the graces touched and the bosses beaten) and, for NPC quests, the next step only. Don't name areas, bosses, NPCs or items that the data doesn't show, even if you know them, and don't reveal story events or twists; vague hints are fine (\"there is an optional boss near your last grace\"). Route stops only with names the tools returned.";

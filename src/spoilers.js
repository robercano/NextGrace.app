/* spoilers.js — spoiler-free mode ("Sin spoilers", menu switch in src/shell.js; guide.html reads it too).
 *
 * When on, what the character has not discovered yet is hidden: pending bosses, graces, unique items and places far from where
 * the save has been, the future steps of NPC quests, and the gated paragraphs of the guide's lore summaries (sealed folds, data/lore.json `gates`). What is
 * already done always shows, and the counters and percentages stay as they are (numbers spoil nothing).
 *
 * "Discovered" is a fog of war over the map: everything within RADIUS map pixels (the 9645-px map of the Lands Between) of a grace
 * the save has touched or of a boss it has beaten, on the same map layer (surface, underground, Realm of Shadow). Positions come
 * from the game data (gamedata/graces_pos.json, bosses_pos.json; flags are the event flags of data/flags.json).
 *
 * The switch is also stored in the Steam account (users.nospoil, PATCH /api/me) so the advisor and the MCP connector follow it
 * (functions/_spoilers.js does the same fog on the Worker). With a session, the account wins: src/cloud.js calls
 * Spoilers.adopt(user) after /api/me; an account that never chose takes this browser's choice.
 *
 *   Spoilers.on()                      → true when the mode is on (localStorage tl.nospoil = "1")
 *   Spoilers.set(bool)                 → switch it (and the account's, when signed in); calls every Spoilers.onChange(fn) listener
 *   Spoilers.adopt(user)               → align with the account (user from /api/me: user.nospoil 1 / 0 / null)
 *   Spoilers.fog(c, { graces, bosses }) → { seen(x, y, layer), points }: c is a prepared character (c.progress), graces and
 *                                        bosses the `graces` / `bosses` arrays of those files ({ flag, x, y, layer })
 *   Spoilers.layer(name)               → "tlb" | "gugr" | "sote" (same rule as map.html's layerFromName)
 */
(function (root) {
  const KEY = "tl.nospoil", RADIUS = 600, subs = []; // RADIUS: keep in step with functions/_spoilers.js
  const on = () => { try { return root.localStorage.getItem(KEY) === "1"; } catch (e) { return false; } };
  const save = v => { const C = root.Cloud; if (C && C.user && C.user() && C.setPrefs) C.setPrefs({ nospoil: !!v }).catch(() => {}); };
  function set(v, local) { try { if (v) root.localStorage.setItem(KEY, "1"); else root.localStorage.removeItem(KEY); } catch (e) {} if (!local) save(v); for (const f of subs) try { f(!!v); } catch (e) {} }
  function adopt(u) {
    if (!u || !("nospoil" in u)) return;
    if (u.nospoil == null) { if (on()) save(true); return; } // never chosen in the account: this browser's choice goes up
    if (!!u.nospoil !== on()) set(!!u.nospoil, true);
  }
  const onChange = f => { subs.push(f); };
  const layer = l => /gugr/i.test(l || "") ? "gugr" : /sote/i.test(l || "") ? "sote" : "tlb";

  function fog(c, pos) {
    pos = pos || {};
    const pr = (c && c.progress) || {}, gv = new Set(pr.graces || []), bd = new Set(pr.bosses || []), points = [];
    for (const g of pos.graces || []) if (gv.has(g.flag) && g.x != null) points.push({ x: g.x, y: g.y, l: layer(g.layer) });
    for (const b of pos.bosses || []) if (bd.has(b.flag) && b.x != null) points.push({ x: b.x, y: b.y, l: layer(b.layer) });
    const r2 = RADIUS * RADIUS;
    const seen = (x, y, l) => { if (x == null || y == null) return false; l = layer(l); for (const p of points) { if (p.l !== l) continue; const dx = p.x - x, dy = p.y - y; if (dx * dx + dy * dy <= r2) return true; } return false; };
    return { seen, points };
  }

  root.Spoilers = { on, set, adopt, onChange, fog, layer, RADIUS };
})(typeof self !== "undefined" ? self : this);

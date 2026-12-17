/* spoilers.js — spoiler-free mode ("Sin spoilers", menu switch in src/shell.js; guide.html reads it too).
 *
 * When on, what the character has not discovered yet is hidden: pending bosses, graces, unique items and places far from where
 * the save has been, the future steps of NPC quests, and the lore summaries of the guide (behind a "Mostrar" button). What is
 * already done always shows, and the counters and percentages stay as they are (numbers spoil nothing).
 *
 * "Discovered" is a fog of war over the map: everything within RADIUS map pixels (the 9645-px map of the Lands Between) of a grace
 * the save has touched or of a boss it has beaten, on the same map layer (surface, underground, Realm of Shadow). Positions come
 * from the game data (gamedata/graces_pos.json, bosses_pos.json; flags are the event flags of data/flags.json).
 *
 *   Spoilers.on()                      → true when the mode is on (localStorage tl.nospoil = "1")
 *   Spoilers.set(bool)                 → switch it; calls every Spoilers.onChange(fn) listener
 *   Spoilers.fog(c, { graces, bosses }) → { seen(x, y, layer), points }: c is a prepared character (c.progress), graces and
 *                                        bosses the `graces` / `bosses` arrays of those files ({ flag, x, y, layer })
 *   Spoilers.layer(name)               → "tlb" | "gugr" | "sote" (same rule as map.html's layerFromName)
 */
(function (root) {
  const KEY = "tl.nospoil", RADIUS = 600, subs = [];
  const on = () => { try { return root.localStorage.getItem(KEY) === "1"; } catch (e) { return false; } };
  function set(v) { try { if (v) root.localStorage.setItem(KEY, "1"); else root.localStorage.removeItem(KEY); } catch (e) {} for (const f of subs) try { f(!!v); } catch (e) {} }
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

  root.Spoilers = { on, set, onChange, fog, layer, RADIUS };
})(typeof self !== "undefined" ? self : this);

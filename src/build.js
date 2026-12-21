/* build.js — build planner logic (pure: no DOM, no i18n), used by the "Build" tab of the sheet (renderBuild in src/app.js).
 * The numbers come from src/ar.js (gamedata/ar.json, the game's params); this file only plans on top of them.
 *
 *   Build.AFFINITIES                         → ["Standard", "Heavy", …] in the game's order (row offset / 100 in EquipParamWeapon)
 *   Build.WHETBLADE                          → affinity → the whetblade that unlocks it at a site of grace
 *   Build.affinities(AR, baseId)             → [{ i, name, id }] affinities this weapon has a param row for (somber
 *                                              weapons have only Standard)
 *   Build.effective(base, bonus, add)        → stats: base + planned points + equipment bonus, each attribute capped at 99
 *   Build.levelsCost(level, n, levelCost)    → runes to go from `level` to `level + n`
 *   Build.optimize(AR, opts)                 → { add: {stat: n}, ar, spent, left, met }
 *       opts: { id, level, base, bonus, points, minVigor, twoHand }
 *       Spends `points` levels on the base attributes: first Vigor up to minVigor, then the weapon's requirements
 *       (two-handing counts strength × 1.5), then one step at a time on whichever damage attribute gives the most AR per
 *       point (looking ahead up to 10 points, so flat stretches of the curves and integer rounding don't stop it).
 *       Points that no longer raise the AR are left unspent (`left`).
 *   Build.compareAffinities(AR, baseId, level, stats, twoHand) → [{ i, name, id, ar, unmet }] sorted by AR, best first
 *   Build.somberLevel(level) / Build.regularLevel(level) → the matching upgrade level of a somber (+10) / regular (+25) weapon
 *                                              (same tier of stones: +25 ↔ +10, +20 ↔ +8, +10 ↔ +4…)
 *   Build.rank(AR, weapons, opts)            → [{ base, name, sub, dlc, owned, lv, best, affs }] best first
 *       weapons: [{ id (base row), name, sub, dlc, max, owned }]; opts: { stats, level (regular scale; somber weapons use
 *       somberLevel), twoHand }. Every affinity of every weapon is computed; `affs` = [{ i, name, id, r: AR.compute result }]
 *       sorted (requirements met first, then AR) and `best` = affs[0]. Weapons without param rows are left out.
 *   Build.loadArmor()                        → Promise<table|null>: gamedata/armor.json ({fields, rows: {saveItemId: [...]}}, made by
 *                                              tools/game/equip_from_params.py from EquipParamProtector; private repo → R2)
 *   Build.armorStats(table, ids)             → { pieces, weight, poise, neg: {phys…holy}, res: {immunity…vitality} } for the worn
 *       pieces: poise and resistances add up; damage negation multiplies like in the game: 100 × (1 − Π(1 − n/100))
 *   Build.ARMOR_SLOTS, Build.NEG, Build.RES   → slot names, negation keys, resistance keys (in armor.json's order)
 */
(function (root) {
  "use strict";
  const AFFINITIES = ["Standard", "Heavy", "Keen", "Quality", "Fire", "Flame Art", "Lightning", "Sacred", "Magic", "Cold", "Poison", "Blood", "Occult"];
  // whetblade needed to apply each affinity (Standard needs none): the game's five whetblades
  const WHETBLADE = { Heavy: "Iron Whetblade", Keen: "Iron Whetblade", Quality: "Iron Whetblade", Fire: "Red-Hot Whetblade", "Flame Art": "Red-Hot Whetblade",
    Lightning: "Sanctified Whetblade", Sacred: "Sanctified Whetblade", Magic: "Glintstone Whetblade", Cold: "Glintstone Whetblade",
    Poison: "Black Whetblade", Blood: "Black Whetblade", Occult: "Black Whetblade" };
  const STATS = ["vigor", "mind", "endurance", "strength", "dexterity", "intelligence", "faith", "arcane"];
  const DMG = ["strength", "dexterity", "intelligence", "faith", "arcane"];
  const REQ_KEY = { str: "strength", dex: "dexterity", int: "intelligence", fai: "faith", arc: "arcane" };

  const baseOf = id => id - (id % 10000);
  function affinities(AR, baseId) {
    const d = AR && AR.data; if (!d || !d.weapons) return [];
    const b = baseOf(baseId), out = [];
    AFFINITIES.forEach((name, i) => { if (d.weapons[b + 100 * i]) out.push({ i, name, id: b + 100 * i }); });
    return out;
  }
  function effective(base, bonus, add) {
    const S = {};
    for (const k of STATS) S[k] = Math.min(99, (base[k] | 0) + (add && add[k] | 0) + (bonus && bonus[k] | 0));
    return S;
  }
  function levelsCost(level, n, levelCost) { let t = 0; for (let l = level; l < level + n; l++) t += levelCost(l); return t; }

  const total = (AR, id, level, S, twoHand) => { const r = AR.compute(id, level, S, twoHand); return r ? r : null; };

  function optimize(AR, o) {
    const add = {}, base = o.base, bonus = o.bonus || {};
    let left = Math.max(0, o.points | 0);
    const room = k => 99 - ((base[k] | 0) + (add[k] | 0));
    const put = (k, n) => { n = Math.max(0, Math.min(n, left, room(k))); if (n) { add[k] = (add[k] | 0) + n; left -= n; } return n; };
    // 1. Vigor floor
    if (o.minVigor) put("vigor", (o.minVigor | 0) - (base.vigor | 0));
    // 2. requirements (on effective stats: equipment bonuses count, as in the game)
    const rq = AR.weaponReq(o.id, o.level, null);
    if (rq) for (const [rk, need] of Object.entries(rq.req)) {
      if (!need) continue; const k = REQ_KEY[rk], have = effective(base, bonus, add)[k];
      if (o.twoHand && k === "strength") { if (Math.floor(have * 1.5) < need) put(k, Math.ceil(need / 1.5) - have); }
      else if (have < need) put(k, need - have);
    }
    // 3. greedy on AR per point, with look-ahead
    let cur = total(AR, o.id, o.level, effective(base, bonus, add), o.twoHand);
    if (!cur) return null;
    while (left > 0) {
      let best = null;
      for (const k of DMG) {
        const max = Math.min(left, room(k)); if (max <= 0) continue;
        for (const n of [1, 2, 3, 5, 10]) {
          if (n > max) break;
          const trial = Object.assign({}, add); trial[k] = (trial[k] | 0) + n;
          const r = total(AR, o.id, o.level, effective(base, bonus, trial), o.twoHand); if (!r) continue;
          const gain = (r.total - cur.total) / n;
          if (gain > 0 && (!best || gain > best.gain + 1e-9)) best = { k, n, gain, r };
        }
      }
      if (!best) break;
      put(best.k, best.n); cur = best.r;
    }
    const spent = Object.values(add).reduce((a, b) => a + b, 0);
    return { add, ar: cur, spent, left, met: !cur.unmet.length };
  }

  function compareAffinities(AR, baseId, level, stats, twoHand) {
    return affinities(AR, baseId).map(a => { const r = AR.compute(a.id, level, stats, twoHand); return r ? Object.assign({}, a, { ar: r.total, unmet: r.unmet }) : null; })
      .filter(Boolean).sort((x, y) => (x.unmet.length - y.unmet.length) || (y.ar - x.ar));
  }

  const somberLevel = l => Math.max(0, Math.min(10, Math.round((l | 0) * 0.4))), regularLevel = l => Math.max(0, Math.min(25, Math.round((l | 0) * 2.5)));
  const byAr = (x, y) => (x.r.unmet.length ? 1 : 0) - (y.r.unmet.length ? 1 : 0) || y.r.total - x.r.total;
  function rank(AR, weapons, o) {
    const out = [];
    for (const w of weapons) {
      const lv = (w.max || 25) <= 10 ? somberLevel(o.level) : Math.min(w.max || 25, Math.max(0, o.level | 0));
      const affs = affinities(AR, w.id).map(a => Object.assign(a, { r: AR.compute(a.id, lv, o.stats, o.twoHand) })).filter(a => a.r).sort(byAr);
      if (affs.length) out.push({ base: w.id, name: w.name, sub: w.sub, dlc: w.dlc, owned: w.owned, lv, best: affs[0], affs });
    }
    return out.sort((x, y) => byAr(x.best, y.best) || x.name.localeCompare(y.name));
  }

  const ARMOR_SLOTS = ["head", "chest", "arms", "legs"];
  const NEG = ["phys", "strike", "slash", "pierce", "magic", "fire", "lightning", "holy"], RES = ["immunity", "robustness", "focus", "vitality"];
  let armorP = null;
  function loadArmor() {
    return armorP || (armorP = fetch("gamedata/armor.json").then(r => r.ok ? r.json() : null).then(j => j && j.rows ? j : null).catch(() => null));
  }
  function armorStats(table, ids) {
    const out = { pieces: 0, weight: 0, poise: 0, neg: {}, res: {} }, keep = {};
    for (const k of NEG) keep[k] = 1; for (const k of RES) out.res[k] = 0;
    if (!table) { for (const k of NEG) out.neg[k] = 0; return out; }
    const F = table.fields, at = f => F.indexOf(f);
    for (const id of ids) {
      const r = id && table.rows[id]; if (!r) continue; out.pieces++;
      out.weight += +r[at("weight")] || 0; out.poise += +r[at("poise")] || 0;
      for (const k of NEG) keep[k] *= 1 - (+r[at(k)] || 0) / 100;
      for (const k of RES) out.res[k] += +r[at(k)] || 0;
    }
    for (const k of NEG) out.neg[k] = Math.round((1 - keep[k]) * 1000) / 10;
    out.weight = Math.round(out.weight * 10) / 10;
    return out;
  }

  root.Build = { AFFINITIES, WHETBLADE, STATS, DMG, affinities, effective, levelsCost, optimize, compareAffinities, baseOf, somberLevel, regularLevel, rank, ARMOR_SLOTS, NEG, RES, loadArmor, armorStats };
})(typeof self !== "undefined" ? self : this);

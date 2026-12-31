/* pipeline.js — from a parsed save to what the sheet and the account summary need, with no DOM. Used by the sheet (src/app.js)
 * and by the desktop companion (companion/nextgrace-sync.mjs), which runs these same files from nextgrace.app under Node so
 * both read a save the same way.
 *
 *   const P = Pipeline.create({ DB, FLAGS, REQS, UNOBT, PICKUPS, QUESTS, lang })   (data/*.json and gamedata/*.json, as loaded)
 *   P.prep(save, { probe })   → enriches every character in place: enriched, all, progress, gone, spent, quests (event flags dropped)
 *   P.R                       → Rules.create(DB, REQS)
 *   P.computeGone(c, flag)    → Map id → why, items this playthrough can no longer obtain (data/unobtainable.json; prep adds the quest rewards lost, quests.json `rewards`)
 *   P.computeSpent(c, flag)   → Map id → why, key items the character had and used up or handed to an NPC (unobtainable.json "spent")
 *   P.publish(root)           → sets root.TL_ITEM_NAME/TL_USE/TL_WEIGHT/TL_LOAD/TL_QUESTS/TL_AR, read by Cloud.summarize (src/cloud.js)
 *   P.slim(c)                 → what is kept of a prepared character (localStorage tl.last, and the account's copy of the
 *                               sheet, /api/sheet): JSON-safe, without the raw save structures; P.restore(c) undoes it
 *
 * Needs ERSave (src/ersave.js) and Rules (src/rules.js); Quests (src/quests.js) and AR (src/ar.js) are optional.
 */
(function (root) {
  function create(o) {
    const { DB, FLAGS, REQS, UNOBT, PICKUPS, QUESTS } = o, lang = () => (typeof o.lang === "function" ? o.lang() : o.lang) || "es";
    const ERSave = root.ERSave, R = root.Rules.create(DB, REQS), { garment, unleveled } = root.Rules;
    // names owned; an altered garment and its original are the same one (Rules.garment), whichever of the two is asked for;
    // a spirit ash counts at any level (upgrading replaces the basic one)
    const ownedNames = c => { const s = new Set(c.all.map(i => garment(i.name))); for (const i of c.all) if (i.cat === "ashes") s.add(unleveled(i.name)); return { has: n => s.has(garment(n)) }; };
    const BY_NAME = new Map(); for (const [id, e] of Object.entries(DB.items)) if (!BY_NAME.has(e.n)) BY_NAME.set(e.n, +id);
    // same, but the catalogue entry when a name has several ids (Rya's Necklace, Unalloyed Gold Needle: hidden `f` copies first)
    const CAT_BY_NAME = new Map(); for (const [id, e] of Object.entries(DB.items)) if (!e.f && !CAT_BY_NAME.has(e.n)) CAT_BY_NAME.set(e.n, +id);

    // A boss counts as defeated when its flag is set, or any of its alternative flags (b.alt): some fights set a different flag
    // depending on where they end (Lansseax killed at Abandoned Coffin vs at Rampartside Path), or the 9xxx boss flag and the
    // map's "defeated" flag can disagree. See tools/extract_flags.py (ALT_FLAGS).
    function bossDone(b, flag) { return !!b && (flag(b.id) === true || (b.alt || []).some(f => flag(f) === true)); }
    // Graces work the same way: the Royal Capital ones carry the Ashen Capital flags as `alt` (the game clears the royal flags when
    // Leyndell burns, so any ashen grace lit means they were all passed). See tools/extract_flags.py.
    function graceDone(g, flag) { return flag(g.id) === true || (g.alt || []).some(f => flag(f) === true); }

    // repeated names (four Deathbirds, two Dancing Lions…): the first in flags.json wins, the extra field bosses go last
    const bossesByName = () => { const m = new Map(); for (const b of FLAGS.bosses) if (!m.has(b.name)) m.set(b.name, b); return m; };
    // a rule's `flags` {item: lot flag}: the flag set = it was picked up in time (and sold since), so it is not gone
    function computeGone(c, flag) { // called while the save's event flags are still in memory (they are dropped after the progress is computed)
      const gone = new Map(); if (!UNOBT || !UNOBT.rules) return gone;
      const bossByName = bossesByName(), haveNames = ownedNames(c);
      const holds = w => w.boss ? bossDone(bossByName.get(w.boss), flag) : w.owns ? haveNames.has(w.owns) : w.flag ? !!flag(w.flag) : false;
      for (const r of UNOBT.rules) if (holds(r.when || {})) for (const n of r.items) { const id = BY_NAME.get(garment(n)), lot = r.flags && r.flags[n]; if (id && !haveNames.has(n) && !(lot && flag(lot) === true)) gone.set(id, r.why && (r.why[lang()] || r.why.es) || ""); }
      return gone;
    }
    // Key items that leave the inventory once used or handed over (Alexander's Innards to Jar-Bairn, the Dark Moon Ring to Ranni…):
    // the save no longer holds them, but the character did get them. UNOBT.spent rules: { items, when, why }; `when` is a flag id,
    // {any|all: [...]}, {boss: name}, {item: name} (owned now). Not owned + condition holds → spent (counts as obtained).
    function computeSpent(c, flag) {
      const spent = new Map(); if (!UNOBT || !Array.isArray(UNOBT.spent)) return spent;
      const bossByName = bossesByName(), haveNames = ownedNames(c);
      const holds = w => w == null ? false : typeof w === "number" ? flag(w) === true : Array.isArray(w.any) ? w.any.some(holds) : Array.isArray(w.all) ? w.all.length > 0 && w.all.every(holds)
        : w.boss ? bossDone(bossByName.get(w.boss), flag) : w.item ? haveNames.has(w.item) : false;
      for (const r of UNOBT.spent) if (holds(r.when)) for (const n of r.items) { const id = CAT_BY_NAME.get(n); if (id && !haveNames.has(n)) spent.set(id, r.why && (r.why[lang()] || r.why.es) || ""); }
      return spent;
    }

    // Quest rewards that can no longer be obtained (quests.json `rewards`, Quests.evaluate → r.lost) join c.gone, with the quest's
    // reason; a rule in unobtainable.json for the same item keeps its own text.
    function questGone(c) {
      const byId = new Map(QUESTS.quests.map(q => [q.id, q]));
      for (const r of c.quests || []) { const q = byId.get(r.id); if (!q) continue;
        for (const n of r.lost || []) { const id = BY_NAME.get(garment(n)); if (id && !c.gone.has(id)) c.gone.set(id, root.Quests.lostWhy(q, r, n, lang())); } }
    }

    // opts.probe: event-flag ids to report per character (diagnostics, index.html#flags=…) → c.flagProbe
    function prep(save, opts) {
      opts = opts || {};
      for (const c of save.chars) {
        if (c.error) continue;
        c.steamId = save.steamId || "0";
        c.enriched = ERSave.enrich(c, DB);
        c.all = c.enriched.inventory.concat(c.enriched.keyItems, c.enriched.storage, c.enriched.storageKeys).filter(R.real);
        if (c.eventFlags) {
          const flag = ERSave.makeFlagReader(FLAGS.bst, c.eventFlags);
          c.progress = { graces: FLAGS.graces.filter(g => graceDone(g, flag)).map(g => g.id), bosses: FLAGS.bosses.filter(b => bossDone(b, flag)).map(b => b.id),
            picked: Object.entries(FLAGS.pickups || {}).filter(([, f]) => flag(f)).map(([id]) => +id), regions: Object.keys(FLAGS.mapRegions || {}).filter(k => flag(+k)).map(Number),
            // flags of the world pickups the game data knows (gamedata/pickups_pos.json): lets the map tell a looted spot from an untouched one
            pickedFlags: PICKUPS && PICKUPS.pickups ? [...new Set(PICKUPS.pickups.map(p => p.flag).filter(f => f && flag(f)))] : [],
            // one-off shop items bought, from any seller (PICKUPS.shops: id → stock flags, tools/game/shopflags_from_gamesrc.py): obtained,
            // even if the character sold or altered them since
            bought: Object.entries(PICKUPS && PICKUPS.shops || {}).filter(([, fs]) => fs.some(f => flag(f) === true)).map(([id]) => +id),
            // merchants the game says are dead: [Bell Bearing id, 1 if the character picked that bearing up] (PICKUPS.merchants, same script)
            merchants: Object.entries(PICKUPS && PICKUPS.merchants || {}).filter(([, m]) => flag(m[1]) === true).map(([id, m]) => [+id, flag(m[0]) === true ? 1 : 0]),
            // Scadutree Fragments and Revered Spirit Ashes already picked up (FLAGS.blessings: [flag, count, nearest grace, how] per source)
            bless: [...new Set(Object.values(FLAGS.blessings || {}).flat().map(b => b[0]).filter(f => flag(f) === true))],
            // Golden Seeds and Sacred Tears picked up, same shape (FLAGS.flask, since tl-v249)
            flask: [...new Set(Object.values(FLAGS.flask || {}).flat().map(b => b[0]).filter(f => flag(f) === true))] };
          c.gone = computeGone(c, flag);
          c.spent = computeSpent(c, flag);
          if (QUESTS && root.Quests) { const bossByName = bossesByName(), haveNames = ownedNames(c);
            c.quests = root.Quests.evaluate(QUESTS, { flag, boss: n => bossDone(bossByName.get(n), flag), item: n => haveNames.has(n) });
            questGone(c); }
          if (opts.probe && opts.probe.length) c.flagProbe = { set: opts.probe.filter(i => flag(i) === true), unknown: opts.probe.filter(i => flag(i) === null) };
          delete c.eventFlags;
        }
      }
      return save;
    }

    // what Cloud.summarize reads from the page (kept as globals so cloud.js stays independent of the sheet)
    function publish(r) {
      r.TL_ITEM_NAME = id => DB.items[id] ? DB.items[id].n : null; r.TL_USE = (c, it) => R.canUse(c, it); r.TL_WEIGHT = it => R.weightOf(it); r.TL_LOAD = c => R.equipLoad(c); r.TL_QUESTS = QUESTS;
      // attack rating from the game params (gamedata/ar.json) with the character's effective stats, one- and two-handed, and the
      // real scaling letters of this weapon and affinity; null until ar.json is loaded (or when it is not published)
      r.TL_AR = (c, it) => { const AR = root.AR; if (!AR || !AR.ready) return null; const st = R.effStats(c), a1 = AR.compute(it.id, it.level, st, false); if (!a1) return null; const a2 = AR.compute(it.id, it.level, st, true); return { ar: a1.total, ar2: a2 && a2.total !== a1.total ? a2.total : undefined, sc: Object.fromEntries(Object.entries(a1.scaling).filter(([, v]) => v !== "-")) }; };
    }

    // kept: the enriched character (inventory with quantities, equipment, spells…), stats, progress, gone, quests
    const DROP = ["gaMap", "inventory", "storage", "equipHandles", "equipIndex", "equipIds", "weapons", "missing", "eventFlags", "all", "flagProbe"];
    function slim(c) {
      if (c.error) return c; const o = Object.assign({}, c); for (const k of DROP) delete o[k];
      if (c.gone && !Array.isArray(c.gone) && typeof c.gone.entries === "function") o.gone = [...c.gone.entries()]; // a Map would turn into {} in JSON
      if (c.spent && !Array.isArray(c.spent) && typeof c.spent.entries === "function") o.spent = [...c.spent.entries()];
      return o;
    }
    function restore(c) {
      if (c.error) return c;
      // kept before tl-v132: its Great Rune came from event flags 9800–9807 (wrong); drop it until the save is opened again
      if (c.greatRuneHandle === undefined && c.enriched && c.enriched.equipped) { c.enriched.equipped.greatRune = null; c.grStale = true; }
      c.all = c.enriched.inventory.concat(c.enriched.keyItems, c.enriched.storage, c.enriched.storageKeys).filter(R.real);
      c.gone = new Map(Array.isArray(c.gone) ? c.gone : []);
      c.spent = new Map(Array.isArray(c.spent) ? c.spent : []); // sheets kept before tl-v167 have none until the save is read again
      if (QUESTS && root.Quests && c.quests) c.quests = root.Quests.reconcile(QUESTS, c.quests); // results kept from an older quests.json
      return c;
    }

    return { R, prep, computeGone, computeSpent, publish, slim, restore };
  }
  root.Pipeline = { create };
})(typeof self !== "undefined" ? self : this);

// NPC quest tracker: evaluates gamedata/quests.json (private repo nextgrace-assets → R2, served as /gamedata/quests.json)
// against a character while its event flags are still in memory. Pure: works in the browser (window.Quests) and in Node.
// A step's `when` is a condition: a number = that event flag is set; {boss: name} = boss defeated; {item: name} = owned now;
// {any: [...]} / {all: [...]} / {not: cond}. Flags only record what happened, and some steps can be skipped (e.g. never meeting Renna at the
// church), so a required step also counts as done when a later required step is done ("implied").
// A required step that the save never confirmed is "missed" (it can no longer be done, but it no longer blocks the quest either)
// when a LATER OPTIONAL step has been done (e.g. D's brother got his armour: D is dead, so the Weathered Dagger can't be given),
// or when its own `miss` condition holds. Missed steps count towards completion; they are listed apart from `done`.
(function (root) {
  function test(cond, ctx) {
    if (cond == null) return false;
    if (typeof cond === "number") return ctx.flag(cond) === true;
    if (Array.isArray(cond.any)) return cond.any.some(c => test(c, ctx));
    if (Array.isArray(cond.all)) return cond.all.length > 0 && cond.all.every(c => test(c, ctx));
    if (cond.not != null) return !test(cond.not, ctx);
    if (cond.boss) return !!ctx.boss(cond.boss);
    if (cond.item) return !!ctx.item(cond.item);
    return false;
  }
  // ctx: { flag(id) → true/false/null, boss(name) → bool, item(name) → bool }
  // → [{ id, done: [stepId], missed: [stepId] (can no longer be done), seen: [stepId] (set by the save itself), started, complete, failed, why: [lockId] (only when failed), next: stepId|null,
//      got / lost: [item name] (quest rewards obtained / no longer obtainable; only for quests with `rewards`) }]
  function evaluate(Q, ctx) {
    if (!Q || !Array.isArray(Q.quests)) return [];
    return Q.quests.map(q => { const steps = q.steps || [];
      const r = resolve(q, steps.map(s => test(s.when, ctx)), steps.map(s => s.miss != null && test(s.miss, ctx)), () => test(q.fail, ctx));
      if (r.failed) r.why = (q.locks || []).filter(l => l.kind === "lock" && l.when != null && test(l.when, ctx)).map(l => l.id); // which locks failed it (texts in quest_locks.json); [] = only the quest's own `fail`
      if (Array.isArray(q.rewards) && q.rewards.length) { // items the quest gives: got (owned, or its lot flag is set) / lost (can no longer be obtained; `nofail`: a death drop the NPC still carries, not lost by a failed quest)
        const got = q.rewards.filter(w => ctx.item(w.item) || (w.flag != null && ctx.flag(w.flag) === true));
        r.got = got.map(w => w.item);
        r.lost = q.rewards.filter(w => !got.includes(w) && !w.alt && ((r.failed && !w.nofail) || (w.step && r.missed.includes(w.step)) || (w.lost != null && test(w.lost, ctx)))).map(w => w.item);
      }
      return r; });
  }
  // hit[i]: the save confirms step i; miss[i]: its `miss` condition holds; failed(): the quest-level fail condition
  function resolve(q, hit, miss, failed) {
    const steps = q.steps || [];
    let lastReq = -1, last = -1; steps.forEach((s, i) => { if (hit[i]) { last = i; if (!s.opt) lastReq = i; } });
    const done = steps.filter((s, i) => hit[i] || (!s.opt && i < lastReq)).map(s => s.id);
    const missed = steps.filter((s, i) => !done.includes(s.id) && (miss[i] || (!s.opt && i < last))).map(s => s.id);
    const req = steps.filter(s => !s.opt), next = req.find(s => !done.includes(s.id) && !missed.includes(s.id));
    const complete = req.length > 0 && !next, f = !complete && !!failed(); // fail: optional quest-level condition (NPC dead, quest closed)
    return { id: q.id, done, missed, seen: steps.filter((s, i) => hit[i]).map(s => s.id), started: done.length > 0, complete, failed: f, next: next && !f ? next.id : null };
  }
  // Locks and dependencies live in their own source of truth, gamedata/quest_locks.json (one entry per known fact, with its
  // evidence and how sure we are). Merge it into the quest list: every `lock` with a `when` becomes part of the quest's fail
  // condition (any of them), and the quest gets `locks` (lock + dep entries, for the texts). `none` entries are only records.
  function withLocks(Q, L) {
    if (!Q || !Array.isArray(Q.quests) || !L || !Array.isArray(L.locks)) return Q;
    const by = new Map(); for (const l of L.locks) { if (l.kind === "none") continue; if (!by.has(l.quest)) by.set(l.quest, []); by.get(l.quest).push(l); }
    return Object.assign({}, Q, { quests: Q.quests.map(q => { const ls = by.get(q.id); if (!ls) return q;
      const conds = ls.filter(l => l.kind === "lock" && l.when != null).map(l => l.when).concat(q.fail != null ? [q.fail] : []);
      return Object.assign({}, q, { locks: ls, fail: conds.length ? { any: conds } : q.fail }); }) });
  }
  // A character kept from an earlier visit (localStorage tl.last) carries results computed with an older quests.json: a step added
  // since then is missing from `done` even when a later step is confirmed (Ranni's Astel step, 2026-12-13). The flags are gone, so
  // rebuild done / next / complete from the steps the save confirmed (`seen`) with the same "implied" rule as evaluate; `failed`
  // and its `why` are kept as they were. Quests that did not exist then come back as not started.
  function reconcile(Q, results) {
    if (!Q || !Array.isArray(Q.quests) || !Array.isArray(results)) return results;
    const byId = new Map(results.map(r => [r.id, r]));
    return Q.quests.map(q => {
      const old = byId.get(q.id) || { seen: [], failed: false }, steps = q.steps || [], seen = new Set(old.seen || []), was = new Set(old.missed || []);
      const r = resolve(q, steps.map(s => seen.has(s.id)), steps.map(s => s.miss != null && was.has(s.id)), () => old.failed); // a `miss` condition can't be re-tested without flags: keep what it said
      if (r.failed && Array.isArray(old.why)) r.why = old.why; // results from before tl-v166 have no `why`: the UI asks to re-read the save
      if (Array.isArray(old.got)) r.got = old.got; if (Array.isArray(old.lost)) r.lost = old.lost; // rewards need the flags too: keep them as they were
      return r;
    });
  }
  // Whether a quest reward can be got right now, as far as its quest goes (the map's "Disponibilidad" row): "got" | "lost" |
  // "now" | "wait". Works from stored results, so rewards added to quests.json later need no new save read (only `got` / `lost`
  // do). "now" = nothing required comes before the step that gives it, or that step is done. A reward without a step (an NPC's
  // death drop) waits until the quest is closed, so the map never suggests killing someone early. `after: [quest, step]` = that
  // step must be done; `alt` = there is another source outside the quest. Being able to reach the place is not checked.
  // → { state, quest, r } (quest / r: the quest it waits for and its result)
  function avail(Q, results, q, w) {
    const res = id => (results || []).find(x => x.id === id), r = res(q.id), out = (state, qq, rr) => ({ state, quest: qq || q, r: rr || r });
    if (!r) return out(w.alt ? "now" : "wait");
    if ((r.got || []).includes(w.item)) return out("got");
    if (w.alt) return out("now");
    const missed = r.missed || [];
    if ((r.lost || []).includes(w.item) || (!w.nofail && (r.failed || (w.step && missed.includes(w.step))))) return out("lost");
    if (w.after) { const q2 = Q.quests.find(x => x.id === w.after[0]), r2 = res(w.after[0]); return out(r2 && r2.done.includes(w.after[1]) ? "now" : "wait", q2, r2); }
    if (r.failed) return out(w.nofail === "unsure" ? "wait" : "now"); // a death drop: the NPC is gone and left it behind
    if (r.complete || (w.step && r.done.includes(w.step))) return out("now");
    const i = q.steps.findIndex(s => s.id === w.step); if (i < 0) return out("wait");
    return out(q.steps.slice(0, i).every(s => s.opt || r.done.includes(s.id) || missed.includes(s.id)) ? "now" : "wait");
  }
  // Why a quest reward can no longer be obtained, for the item's "gone" note: the quest's failure reason (the locks that failed
  // it) when it failed, else the reward's own text, else a generic line. lang: "es" | "en".
  function lostWhy(q, r, item, lang) {
    const L = lang === "en" ? "en" : "es", g = n => String(n || "").replace(/ \(Altered\)$/, ""), w = (q.rewards || []).find(x => g(x.item) === g(item)); // an altered garment is its original
    const locks = (q.locks || []).filter(l => (r.why || []).includes(l.id)).map(l => l.t[L] || l.t.es).join(" ");
    if (r.failed) return (L === "en" ? `${q.npc}'s quest failed.` : `Misión de ${q.npc} fallida.`) + (locks ? " " + locks : w && w.why ? " " + (w.why[L] || w.why.es) : "");
    if (w && w.why) return w.why[L] || w.why.es;
    return L === "en" ? `${q.npc}'s quest went on without this step.` : `La misión de ${q.npc} siguió adelante sin este paso.`;
  }
  const cut = s => s.length > 80 ? s.slice(0, 79) + "…" : s; // the server keeps 80 characters per string (functions/api/characters.js)
  // Compact form for the account summary (Cloud.summarize → the advisor and the MCP read it); texts in Spanish like the context.
  function summarize(Q, results) {
    const byId = new Map(((Q && Q.quests) || []).map(q => [q.id, q]));
    return results.map(r => { const q = byId.get(r.id); if (!q || (q.dlc && !r.started)) return null; /* unstarted DLC quests: noise for the advisor, and a base-game save cannot start them */ const req = q.steps.filter(s => !s.opt), nx = q.steps.find(s => s.id === r.next);
      const x = req.filter(s => (r.missed || []).includes(s.id)).length;
      return { npc: q.npc, d: req.filter(s => r.done.includes(s.id)).length + x, x: x || undefined, t: req.length, st: r.complete ? "done" : r.failed ? "failed" : r.started ? "on" : "new", next: nx ? cut(nx.t.es) : undefined, where: nx && nx.h ? cut(nx.h.es) : undefined }; }).filter(Boolean);
  }
  // Status for the UI filters and the "right now" ordering: done / failed / on (in progress) / new (not started)
  const status = r => r.complete ? "done" : r.failed ? "failed" : r.started ? "on" : "new";
  // Urgency of an in-progress quest (higher first): the next step is a choice that closes paths, then quests with a warning,
  // then the ones closest to the end (fraction of required steps done).
  function urgency(q, r) { const nx = q.steps.find(s => s.id === r.next), req = q.steps.filter(s => !s.opt);
    return (nx && nx.choice ? 100 : 0) + (q.warn ? 10 : 0) + req.filter(s => r.done.includes(s.id) || (r.missed || []).includes(s.id)).length / (req.length || 1); }
  const api = { test, evaluate, withLocks, reconcile, summarize, status, urgency, lostWhy, avail };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Quests = api;
})(typeof self !== "undefined" ? self : this);

/* cloud.js — optional account layer on top of the local app (Steam login, sync of marks, character summaries, community markers).
 * Everything keeps working without login; this module only adds sync when a session exists.
 */
(function (root) {
  const api = async (path, opts = {}) => {
    const r = await fetch("/api" + path, Object.assign({ credentials: "same-origin", headers: opts.body ? { "content-type": "application/json" } : {} }, opts, opts.body ? { body: JSON.stringify(opts.body) } : {}));
    if (r.status === 401) return { error: "login", status: 401 };
    let data = null; try { data = await r.json(); } catch (e) {}
    if (!r.ok) return Object.assign({ error: (data && data.error) || r.statusText, status: r.status }, data || {});
    return data;
  };
  let me = null, available = null, pushP = Promise.resolve(null);
  const Cloud = {
    async init() { try { const r = await api("/me"); available = !r.error || r.status === 401; me = r.user || null; if (me && root.Spoilers) root.Spoilers.adopt(me); return me; } catch (e) { available = false; return null; } },
    // account preferences ({ nospoil }: spoiler-free mode, src/spoilers.js) so the advisor and the MCP follow them
    async setPrefs(p) { const r = await api("/me", { method: "PATCH", body: p }); if (me && r && !r.error) Object.assign(me, p.nospoil === undefined ? {} : { nospoil: p.nospoil ? 1 : 0 }); return r; },
    user() { return me; },
    available() { return available !== false; },
    isAdmin() { return !!(me && me.role === "admin"); },
    // Beta: features still on trial, shown only to the administrator. The header's Beta / Producción button (src/shell.js)
    // switches them off on this device (tl.beta = "0") to compare with what everyone else sees.
    beta() { try { return this.isAdmin() && localStorage.getItem("tl.beta") !== "0"; } catch (e) { return false; } },
    setBeta(on) { try { localStorage.setItem("tl.beta", on ? "1" : "0"); } catch (e) {} },
    login() { location.href = "/api/auth/steam"; },
    async logout() { await api("/auth/logout", { method: "POST" }); me = null; },
    // Deletes the account server-side (see privacy.html) and forgets the session locally.
    async deleteAccount() { const r = await api("/me", { method: "DELETE" }); if (r && !r.error) me = null; return r; },

    // Character summaries (no save file is uploaded): what the account needs for sync and the map.
    summarize(c) {
      const eq = c.enriched && c.enriched.equipped || {};
      const n = x => x && x.display || null;
      return { level: c.level, class: c.className, ng: c.clearCount, playtime: c.playtimeSec, deaths: c.deaths, totalRunes: c.totalRunes, stats: c.stats, hp: c.maxHp, fp: c.maxFp, sp: c.maxSp,
        equipped: { rh: (eq.rh || []).map(n), lh: (eq.lh || []).map(n), head: n(eq.head), chest: n(eq.chest), arms: n(eq.arms), legs: n(eq.legs), talismans: (eq.talismans || []).map(n), greatRune: n(eq.greatRune) },
        progress: c.progress || null, itemCount: (c.all || []).length, haveKeys: (c.all || []).map(i => i.id).slice(0, 3000),
        // for the advisor: what matters for build/route advice, by name (ids are resolved client-side already)
        weapons: (c.all || []).filter(i => i.kind === "weapon" && i.maxLevel > 0 && i.cat !== "arrows_and_bolts").map(i => { const u = root.TL_USE ? root.TL_USE(c, i) : null, a = root.TL_AR ? root.TL_AR(c, i) : null; return { n: i.name.replace(/\s*\+\s*\d+\s*$/, ""), inf: i.infusion && i.infusion !== "Standard" ? i.infusion : undefined, lvl: i.level, max: i.maxLevel, cat: i.sub || i.cat, stored: i.stored || undefined,
          ar: a ? a.ar : undefined, ar2: a ? a.ar2 : undefined, // AR now (game params, effective stats; ar2 two-handed if it differs); sc below: the game's letters for this affinity when ar.json is loaded, else the wiki's
          req: u ? u.req : undefined, sc: a && Object.keys(a.sc).length ? a.sc : u && u.scale ? u.scale : undefined, use: u ? (u.boosted ? "boost" : u.ok ? "ok" : u.twoHand ? "2h" : "no") : undefined, via: u && u.boosted ? u.via.join(" + ") : undefined, miss: u && !u.ok && !u.twoHand ? u.missing.map(m => m.k + "+" + (m.need - m.have)).join(" ") : undefined }; }),
        talismans: (c.all || []).filter(i => i.kind === "talisman").map(i => i.name),
        // armor owned, by slot, with weight (the advisor and the MCP list them; the equipped set is in `equipped`)
        armor: (c.all || []).filter(i => ["head", "chest", "arms", "legs"].includes(i.cat)).map(i => ({ n: i.name, s: i.cat, w: root.TL_WEIGHT ? root.TL_WEIGHT(i) : undefined, stored: i.stored || undefined })),
        load: root.TL_LOAD ? (l => ({ load: Math.round(l.load * 10) / 10, max: Math.round(l.max * 10) / 10, roll: l.roll, pct: Math.round(l.ratio * 100),
          boosts: l.boosts.map(b => b.src), base: l.boosts.length ? { max: Math.round(l.base.max * 10) / 10, roll: l.base.roll, pct: Math.round(l.base.ratio * 100) } : undefined }))(root.TL_LOAD(c)) : undefined,
        spells: (c.enriched && c.enriched.spells || []).map(n).filter(Boolean),
        spellsOwned: (c.all || []).filter(i => i.cat === "sorceries" || i.cat === "incantations").map(i => { const u = root.TL_USE ? root.TL_USE(c, i) : null; return u && !u.ok ? i.name + " (faltan " + u.missing.map(m => m.k + "+" + (m.need - m.have)).join(" ") + ")" : i.name; }),
        ashes: (c.all || []).filter(i => i.cat === "ashes" || i.cat === "ashes_of_war").map(i => i.name),
        stones: Object.fromEntries((c.all || []).filter(i => /Smithing Stone/.test(i.name)).map(i => [i.name, i.qty || 1])),
        keyItems: (c.all || []).filter(i => i.cat === "key_items").map(i => i.name).slice(0, 300),
        // key items used up or handed to an NPC (Pipeline.computeSpent): obtained though the save no longer holds them; the MCP counts them as owned
        spentItems: (c.all || []).length && c.spent instanceof Map ? [...c.spent.keys()].map(id => root.TL_ITEM_NAME ? root.TL_ITEM_NAME(id) : null).filter(Boolean).slice(0, 200) : undefined,
        flasks: { crimson: c.crimsonFlasks, cerulean: c.ceruleanFlasks }, talismanSlots: 1 + (c.talismanSlots || 0), greatRuneActive: !!c.greatRuneActive, matchmakingWpnLvl: c.matchmakingWpnLvl, blessings: { scadutree: c.scadutree || 0, revered: c.revered || 0 }, lastGrace: c.lastGrace,
        // NPC quests (pilot, src/quests.js): per NPC steps done / total and the next step, in Spanish like the rest of the context
        quests: c.quests && root.Quests && root.TL_QUESTS ? root.Quests.summarize(root.TL_QUESTS, c.quests) : undefined };
    },
    pushed() { return pushP.catch(() => null); },
    // The account's copy of each character sheet (Pipeline.slim, gzip JSON; /api/sheet): uploaded when a save is opened, read
    // by the account's other devices. Needs CompressionStream (every current browser); without it nothing is uploaded.
    async pushSheets(chars) {
      if (!me || typeof CompressionStream === "undefined") return null;
      const out = [];
      for (const c of chars) {
        try {
          const gz = await new Response(new Blob([JSON.stringify(c)]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
          const r = await fetch("/api/sheet/" + encodeURIComponent(Marks.charKey(c)), { method: "PUT", credentials: "same-origin", headers: { "content-type": "application/octet-stream", "x-playtime": String(c.playtimeSec | 0) }, body: gz });
          out.push(r.ok);
        } catch (e) { out.push(false); }
      }
      return out;
    },
    sheets() { return me ? api("/sheets") : Promise.resolve(null); },
    async sheet(charKey) {
      if (typeof DecompressionStream === "undefined") return null;
      const r = await fetch("/api/sheet/" + encodeURIComponent(charKey), { credentials: "same-origin", cache: "no-store" }); if (!r.ok) return null;
      return JSON.parse(await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).text());
    },
    // Account sheets newer than this browser's copy (localStorage tl.last, passed in as `last`): downloads those with more playtime
    // (or not held here) and returns { chars, at, got } — the merged list for tl.last, the newest upload time (D1 "YYYY-MM-DD hh:mm:ss",
    // UTC) and the characters downloaded — or null when nothing is newer. Shared by the sheet (index.html) and the map.
    async freshSheets(last) {
      if (!me) return null;
      const list = await Cloud.sheets(); if (!list || list.error || !list.sheets || !list.sheets.length) return null;
      const mine = last && last.chars ? last.chars.filter(c => !c.error && c.steamId === me.steamid) : [];
      const have = new Map(mine.map(c => [Marks.charKey(c), c]));
      const newer = list.sheets.filter(s => !have.has(s.char_key) || (s.playtime | 0) > (have.get(s.char_key).playtimeSec | 0));
      if (!newer.length) return null;
      const got = (await Promise.all(newer.map(s => Cloud.sheet(s.char_key).catch(() => null)))).filter(c => c && c.enriched);
      if (!got.length) return null;
      for (const c of got) have.set(Marks.charKey(c), c);
      return { chars: [...have.values()].sort((a, b) => a.slot - b.slot), at: newer.map(s => s.updated_at).sort().pop(), got };
    },
    // Live refresh shared by every open tab (sheet and map): while a tab is on screen, ask /api/sheets (metadata only) after
    // 1 min, then 2, 4… up to 5 min while nothing changes, back to 1 min after an upload. One check covers every tab of this
    // browser: the poll state lives in localStorage tl.sheetsPoll, and a tab that downloads a newer sheet writes tl.last, which
    // the other tabs see through the `storage` event (no network). opts.busy() → true holds the update (typing, a sheet open)
    // until a later tick; opts.onFresh(last, names) gets the new tl.last ({ name, when, account, chars }) and the characters
    // that changed (empty when the change came from a file opened in another tab).
    watchSheets(opts) {
      const MIN = 60e3, MAX = 300e3, KEY = "tl.sheetsPoll";
      const rd = k => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } };
      const wr = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
      let pending = null, running = false;
      const apply = () => { if (!pending || (opts.busy && opts.busy())) return; const p = pending; pending = null; opts.onFresh(p.last, p.names); };
      async function check(now) {
        if (!me || running || document.visibilityState !== "visible") return;
        const st = rd(KEY) || { at: 0, gap: MIN };
        if (!now && Date.now() - st.at < st.gap) return;
        if (now && Date.now() - st.at < 30e3) return; // another tab (or this one) just looked
        running = true; wr(KEY, { at: Date.now(), gap: st.gap });
        try {
          const f = await Cloud.freshSheets(rd("tl.last"));
          wr(KEY, { at: Date.now(), gap: f ? MIN : Math.min((st.gap || MIN) * 2, MAX) });
          if (!f) return;
          const when = f.at ? new Date(f.at.replace(" ", "T") + "Z").toLocaleString(root.I18N ? root.I18N.locale() : undefined, { dateStyle: "medium", timeStyle: "short" }) : "";
          const last = { name: root.T ? root.T("tu cuenta") : "tu cuenta", when, account: true, chars: f.chars };
          wr("tl.last", last);
          pending = { last, names: f.got.map(c => c.name) }; apply();
        } catch (e) {} finally { running = false; }
      }
      addEventListener("storage", e => { if (e.key !== "tl.last" || !e.newValue) return; try { pending = { last: JSON.parse(e.newValue), names: [] }; apply(); } catch (x) {} });
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { apply(); check(true); } });
      setInterval(() => { apply(); check(false); }, 15e3); // local tick: the network is only used when the shared gap has passed
      return { now: () => check(true), soon: () => wr(KEY, { at: 0, gap: MIN }), drop: () => { pending = null; } }; // soon: look again on the next tick; drop: forget a held update
    },
    // A tab left open for days keeps running the code it loaded. Compare the site's version (VERSION in sw.js) with the one found
    // on load: on returning to the tab and every 5 min while visible. When it changes, reload once opts.busy() is false and
    // nobody has touched the page for 10 s. opts.before() keeps what is on screen; if it throws, the page is not reloaded.
    watchVersion(opts) {
      const GAP = 300e3, IDLE = 10e3; let base = null, stale = false, at = 0, touched = Date.now(), done = false;
      const apply = () => { if (!stale || done || opts.busy() || Date.now() - touched < IDLE) return;
        try { opts.before(); } catch (e) { return; } done = true; location.reload(); };
      async function check(gap) {
        if (stale || document.visibilityState !== "visible" || Date.now() - at < gap) return;
        at = Date.now();
        try { const r = await fetch("sw.js", { cache: "no-store" }); if (!r.ok) return;
          const m = /VERSION = "([^"]+)"/.exec(await r.text()); if (!m) return;
          if (!base) base = m[1]; else if (m[1] !== base) stale = true; } catch (e) {}
      }
      for (const ev of ["pointerdown", "pointermove", "wheel", "keydown", "touchmove"]) addEventListener(ev, () => { touched = Date.now(); }, { passive: true, capture: true });
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") check(30e3).then(apply); });
      setInterval(() => { apply(); check(GAP); }, 5e3);
      check(0);
    },
    pushCharacters(chars) {
      if (!me) return Promise.resolve(null);
      // ar.json first (when published) so the summary carries the weapons' attack rating; a missing file just leaves it out
      const arReady = root.AR && !root.AR.ready ? root.AR.load().catch(() => false) : Promise.resolve();
      return pushP = arReady.then(() => api("/characters", { method: "PUT", body: { characters: chars.filter(c => !c.error).map(c => ({ char_key: Marks.charKey(c), name: c.name, level: c.level, class: c.className, playtime: c.playtimeSec, summary: Cloud.summarize(c) })) } }));
    },
    // Marks: push local → remote, then merge remote → local (union; remote wins only for new entries).
    async syncMarks(charKey) {
      if (!me) return null;
      await pushP.catch(() => {});
      const local = Marks.all(charKey);
      const r = await api("/marks/" + encodeURIComponent(charKey), { method: "PUT", body: { marks: local.map(e => ({ kind: e.k, ref: e.id, state: e.s, at: e.at })) } });
      if (r.error) return r;
      for (const m of r.marks || []) if (!Marks.has(charKey, m.kind, m.ref)) Marks.set(charKey, m.kind, m.ref, true, m.at || undefined);
      return r;
    },
    async removeMark(charKey, k, id) { if (!me) return null; return api("/marks/" + encodeURIComponent(charKey), { method: "PUT", body: { remove: [{ kind: k, ref: id }] } }); },
    // Community markers
    async markers(layer) { const r = await api("/markers" + (layer ? "?layer=" + layer : "")); return r.markers || []; },
    async proposeMarker(m) { return api("/markers", { method: "POST", body: m }); },
    async deleteMarker(id) { return api("/markers/" + id, { method: "DELETE" }); },
    async pending() { const r = await api("/admin/markers"); return r.markers || []; },
    async history(charKey) { const r = await api("/history/" + encodeURIComponent(charKey)); return r.history || []; },
    // Advisor (server-side report cached in the account)
    async advice(charKey) { return api("/advice/" + encodeURIComponent(charKey) + "?lang=" + (root.I18N ? root.I18N.lang : "es")); },
    // OAuth connections (MCP clients such as claude.ai): list and revoke
    async achievements() { if (!me) return null; return api("/achievements?lang=" + (root.I18N ? root.I18N.lang : "es")); },
    async connections() { return api("/connections"); },
    async connectionRevoke(client_id) { return api("/connections", { method: "POST", body: { action: "revoke", client_id } }); },
    // Route (ordered stops for the map): written by the advisor, the user or an agent; see functions/_routes.js
    async route(charKey) { return api("/route/" + encodeURIComponent(charKey)); },
    async routePut(charKey, body) { return api("/route/" + encodeURIComponent(charKey), { method: "PUT", body }); },
    async routeDone(charKey, i, done) { return api("/route/" + encodeURIComponent(charKey), { method: "PATCH", body: { i, done } }); },
    async routeDelete(charKey) { return api("/route/" + encodeURIComponent(charKey), { method: "DELETE" }); },
    // Player profile (speedrun, completionist…) the advisor follows; see functions/_profile.js
    async profile(charKey) { return api("/profile/" + encodeURIComponent(charKey) + "?lang=" + (root.I18N ? root.I18N.lang : "es")); },
    async profilePut(charKey, body) { return api("/profile/" + encodeURIComponent(charKey), { method: "PUT", body }); },
    async adviceContext(charKey) { return api("/advice/" + encodeURIComponent(charKey) + "?ctx=1&lang=" + (root.I18N ? root.I18N.lang : "es")); },
    // POST streams ndjson: {beat}/{progress} lines while the model works, then {advice} or {error}
    // opts: {force} regenerate even if the save is unchanged ("another opinion"); {auto} started by the app after uploading a save.
    // Non-stream answers: {advice, unchanged} (same save) or {running:{seconds}} (a job is already in progress: poll advice()).
    async adviceRefresh(charKey, onProgress, opts) {
      const r = await fetch("/api/advice/" + encodeURIComponent(charKey), { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(Object.assign({ lang: root.I18N ? root.I18N.lang : "es" }, opts || {})) });
      if (r.status === 401) return { error: "login", status: 401 };
      const ct = r.headers.get("content-type") || "";
      if (!ct.includes("ndjson")) { let d = null; try { d = await r.json(); } catch (e) {} return r.ok ? d : Object.assign({ error: (d && d.error) || r.statusText, status: r.status }, d || {}); }
      const reader = r.body.getReader(), dec = new TextDecoder(); let buf = "", last = null;
      for (;;) { const { value, done } = await reader.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i; while ((i = buf.indexOf("\n")) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue; try { const o = JSON.parse(line); if (o.advice || o.error) last = o; else if (onProgress) onProgress(o); } catch (e) {} } }
      if (buf.trim()) { try { const o = JSON.parse(buf.trim()); if (o.advice || o.error) last = o; } catch (e) {} }
      return last || { error: "la conexión se cortó antes de recibir el informe" };
    },
    async review(id, action) { return api("/admin/markers", { method: "POST", body: { id, action } }); },
    // Advisor access (who may spend the Claude key): state from the Steam ownership check or a moderator's decision
    async advisor() { return api("/advisor"); },
    async advisorCheck() { return api("/advisor", { method: "POST", body: { action: "check" } }); },
    async advisorRequest(contact, note, previous) { return api("/advisor", { method: "POST", body: { action: "request", contact, note, previous } }); },
    async adminAdvisor() { return api("/admin/advisor"); },
    // Icon pack → R2 (admin). name = "<file>.webp" or "map/<file>.webp"
    async adminIcons() { return api("/admin/icons"); },
    async adminIconPut(name, blob) { const r = await fetch("/api/admin/icons/" + name.split("/").map(encodeURIComponent).join("/"), { method: "PUT", credentials: "same-origin", headers: { "content-type": blob.type || "application/octet-stream" }, body: blob }); let d = null; try { d = await r.json(); } catch (e) {} return r.ok ? d : { error: (d && d.error) || r.statusText, status: r.status }; },
    async adminAdvisorReview(steamid, action, note) { return api("/admin/advisor", { method: "POST", body: { steamid, action, note } }); },
  };
  root.Cloud = Cloud;
})(typeof self !== "undefined" ? self : this);

/*
 * app.js — Next Grace UI (the character sheet: index.html). Plain script, no bundler.
 *
 * main(DB, FLAGS, REQS) is called from index.html once data/items.json, data/flags.json and data/reqs.json are loaded.
 * Globals it relies on (loaded before it): ERSave (src/ersave.js, save parser), Rules (src/rules.js, game rules),
 * Icons (src/icons.js), T/I18N (src/i18n.js), GLOSSARY (src/glossary.js), Marks (src/marks.js), Cloud (src/cloud.js).
 *
 * Sections, in order (search for "// ----"):
 *   state & helpers · icons · catalogue (what "No tengo" compares against) · tabs · glossary tips · requirement tags
 *   Status tab: renderChar → renderUnused, renderPlanner, renderEquip, renderProgress, renderForge, renderInv
 *   Equipment tab (renderEquip) · Build tab (renderBuild, src/build.js) · Smithing tab (renderForge, planUpdate, renderSpirits) · Progress tab (renderProgress, renderDiary)
 *   Inventory tab (renderInv, chips) · loading a save (prep, showSave, pick, loadFile) · Advisor tab · account sheet · start-up
 *
 * Conventions: every user-visible string is Spanish wrapped in T() (English in src/i18n.js); HTML is built with template
 * strings and esc() for any value that comes from the save; CUR is the character on screen, SAVE the parsed file.
 */
async function main(DB, FLAGS, REQS, UNOBT, PICKUPS, QUESTS){ // PICKUPS: gamedata/pickups_pos.json (positions extracted from the game, served from R2) or null; QUESTS: gamedata/quests.json (NPC quest steps, src/quests.js) or null
  // ---- state & helpers ---------------------------------------------------------
  const $ = s => document.querySelector(s);
  I18N.apply();
  const esc = s => String(s).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
  let SAVE = null, CUR = null, FILENAME = "";
  const WIKI = "https://eldenring.wiki.gg/wiki/";
  const P = Pipeline.create({ DB, FLAGS, REQS, UNOBT, PICKUPS, QUESTS, lang: () => I18N.lang }); // save → enriched characters (src/pipeline.js), shared with the desktop companion
  const R = P.R; // game rules (requirements, loads, costs…): see src/rules.js
  // game numbers (gamedata/ar.json): requirements, scaling, AR and upgrade costs; optional, the wiki data covers until it loads
  if (self.AR && !AR.asked) { AR.asked = true; AR.load().then(ok => { if (ok && CUR) renderChar(CUR); }); }
  const { wikiName, baseKey, isAltered, isUpgradedAsh, weightOf, canUse, statBonuses, effStats, stoneCounts, costRange, levelCost, spiritInfo, gloveName, RUNE_VALUE, real } = R;
  const SOFT = R.SOFT_CAPS;
  const link = (i, text) => `<a class="wl" href="${WIKI}${encodeURIComponent(wikiName(i).replace(/ /g, "_"))}" target="_blank" rel="noopener">${text}</a>`;

  // ---- icons (src/icons.js) -----------------------------------------------------
  const ic = i => Icons.img(i), iconUrl = i => Icons.find(i);
  $("#icons").addEventListener("change", e => {
    if (!e.target.files.length) return;
    Icons.import(Array.from(e.target.files)).then(n => { $("#iconsMsg").textContent = T("{0} iconos guardados en este navegador.", n); if (CUR) renderChar(CUR); })
      .catch(err => { $("#iconsMsg").textContent = err.code === "zip" ? T("No se pudo cargar el lector de zip; sube las imágenes sueltas.") : err.code === "idb" ? T("Este navegador no permite guardar los iconos.") : T("Error al importar: {0}", err.message); });
  });


  // ---- catalogue & names ------------------------------------------------------
  // weapon / item classes as the Spanish version of the game names them
  const SUB_ES = { Arrows: "Flechas", Bolts: "Virotes", Greatarrows: "Flechas grandes", Greatbolts: "Virotes grandes", "Flask Enhancers": "Mejoras de frasco", "Ghost Glovewort": "Glovewort fantasma", "Grave Glovewort": "Glovewort sepulcral", "Shadow Realm Blessings": "Bendiciones del Reino de las Sombras", "Smithing Stones": "Piedras de forja", Somberstones: "Piedras sombrías", "World Maps": "Mapas",
    Axes: "Hachas", "Backhand Blades": "Hojas de revés", "Beast Claws": "Garras de bestia", Claws: "Garras", "Colossal Swords": "Espadas colosales", "Colossal Weapons": "Armas colosales", "Curved Greatswords": "Espadones curvos", "Curved Swords": "Espadas curvas", Daggers: "Dagas", Fists: "Puños", Flails: "Manguales", "Great Hammers": "Martillos grandes", "Great Katanas": "Katanas grandes", "Great Spears": "Lanzas grandes", Greataxes: "Hachas grandes", Greatswords: "Espadones", Halberds: "Alabardas", Hammers: "Martillos", "Hand-to-Hand": "Cuerpo a cuerpo", "Heavy Thrusting Swords": "Estoques pesados", Katanas: "Katanas", "Light Greatswords": "Espadones ligeros", "Perfume Bottles": "Frascos de perfume", Reapers: "Guadañas", Spears: "Lanzas", "Straight Swords": "Espadas rectas", "Throwing Blades": "Hojas arrojadizas", "Thrusting Swords": "Estoques", Twinblades: "Hojas dobles", Whips: "Látigos",
    Ballistas: "Balistas", Bows: "Arcos", Crossbows: "Ballestas", "Glintstone Staffs": "Bastones de glintstone", Greatbows: "Arcos grandes", "Light Bows": "Arcos ligeros", "Sacred Seals": "Sellos sagrados", Greatshields: "Escudos grandes", "Medium Shields": "Escudos medianos", "Small Shields": "Escudos pequeños", "Thrusting Shields": "Escudos de estocada", Torches: "Antorchas",
    Consumables: "Consumibles", Flasks: "Frascos", "Golden Runes": "Runas doradas", Grease: "Grasas", "Miscellaneous Tools": "Herramientas varias", "Multiplayer Items": "Objetos multijugador", "Perfume Arts": "Artes de perfume", Remembrances: "Remembranzas", "Reusable Tools": "Herramientas reutilizables", Throwables: "Arrojadizos", "Throwing Pots": "Vasijas arrojadizas" };
  const subEs = s => s ? (I18N.lang === "en" ? s : (SUB_ES[s] || s)) : s;
  const CAT_ES0 = { melee_armaments: "Armas", ranged_and_catalysts: "Arcos y catalizadores", shields: "Escudos", arrows_and_bolts: "Munición", head: "Cascos", chest: "Pechos", arms: "Brazos", legs: "Piernas", talismans: "Talismanes", ashes_of_war: "Cenizas de guerra", ashes: "Cenizas espirituales", sorceries: "Hechicerías", incantations: "Encantamientos", tools: "Herramientas", key_items: "Objetos clave", crafting_materials: "Materiales", bolstering_materials: "Mejora", info: "Información", gestures: "Gestos" };
  const CAT_ES = new Proxy(CAT_ES0, { get: (o, k) => typeof k === "string" && o[k] ? T(o[k]) : o[k] });
  const GROUPS = [["Todo", null], ["Armas", ["melee_armaments", "ranged_and_catalysts", "shields", "arrows_and_bolts"]], ["Armadura", ["head", "chest", "arms", "legs"]], ["Talismanes", ["talismans"]], ["Cenizas", ["ashes_of_war", "ashes"]], ["Magia", ["sorceries", "incantations"]], ["Consumibles", ["tools", "crafting_materials", "bolstering_materials"]], ["Clave", ["key_items", "info", "gestures"]]];
  let group = "Armas", limit = 250, mode = "have", useFilter = "all";
  // Catálogo de coleccionables para "No tengo"
  const CATALOG_CATS = new Set(["melee_armaments", "ranged_and_catalysts", "shields", "head", "chest", "arms", "legs", "talismans", "ashes_of_war", "ashes", "sorceries", "incantations", "key_items"]);
  const CATALOG = [];
  for (const [id, e] of Object.entries(DB.items)) {
    if (e.f || !CATALOG_CATS.has(e.c) || isAltered(e.n)) continue; // altered garments: the original counts for both
    if (e.k === "weapon" && (+id) % 10000) continue;
    if (isUpgradedAsh(e)) continue; // the basic ash counts at any level
    CATALOG.push({ id: +id, name: e.n, display: e.n, kind: e.k, cat: e.c, sub: e.s || "", dlc: !!e.dlc, qty: 0, missing: true });
  }
  CATALOG.sort((a, b) => a.cat.localeCompare(b.cat) || a.name.localeCompare(b.name));
  function missingFor(c) {
    if (!c.missing) { const have = new Set(c.all.map(baseKey)), sp = spentFor(c); c.missing = CATALOG.filter(i => !have.has(baseKey(i)) && !sp.has(i.id)); }
    return c.missing;
  }
  // Items this playthrough can no longer obtain (data/unobtainable.json: closed quests, exclusive choices): id → why
  const goneFor = c => c.gone || new Map(); // items this playthrough can no longer obtain (P.computeGone, data/unobtainable.json)
  // Key items the character used up or handed to an NPC (P.computeSpent, unobtainable.json "spent"): obtained, though no longer in the save
  const spentFor = c => c.spent || new Map();
  const spentItems = c => { const sp = spentFor(c); return CATALOG.filter(i => sp.has(i.id)).map(i => Object.assign({}, i, { missing: false, spent: sp.get(i.id) })); };
  let hideGone = false; try { hideGone = localStorage.getItem("tl.hideGone") === "1"; } catch (e) {}
  const FOLD = new Set(["head", "chest", "arms", "legs", "key_items"]); // categories folded in "No tengo · Todo" until tapped

  // ---- tabs ----------------------------------------------------------------
  let TAB = "status";
  function showTab(t) { TAB = t; for (const b of document.querySelectorAll(".tab")) b.setAttribute("aria-selected", b.dataset.t === t); for (const s of document.querySelectorAll(".screen")) s.setAttribute("aria-hidden", s.id !== "s-" + t); try { localStorage.setItem("tl.tab", t); } catch (e) {} if (location.hash !== "#" + t) history.replaceState(null, "", "#" + t); }
  // shared header (src/shell.js): account button → account sheet, drawer → pick(); the sheet sets its own tabs below it
  Shell.mount({ current: "sheet", openFile: true, onPick: slot => { if (SAVE) pick(SAVE.chars.filter(c => !c.error), slot); }, onAccount: openAcct, onDrive: openDrive });
  $("#tabs").addEventListener("click", e => { const b = e.target.closest(".tab"); if (b) { showTab(b.dataset.t); if (b.dataset.t === "advice" && CUR) renderAdvice(CUR); } });
  window.addEventListener("hashchange", () => { const t = location.hash.slice(1); if (document.getElementById("s-" + t)) showTab(t); });

  // ---- small inline SVG icons (own drawings) --------------------------------
  const SVG = {
    vigor: '<path d="M9 2l2 4 2-4 3 5-1 5-4 6-4-6-1-5z"/>', mind: '<circle cx="9" cy="9" r="5"/><path d="M9 1v3M9 14v3M1 9h3M14 9h3"/>', endurance: '<path d="M3 13l3-8 3 5 3-7 3 10"/>', strength: '<path d="M4 15l4-6-2-3 4-3 2 4-3 1 4 7"/>', dexterity: '<path d="M3 15l6-12 6 12M6 10h6"/>', intelligence: '<path d="M9 2l6 7-6 7-6-7z"/>', faith: '<path d="M9 2v14M4 7h10"/>', arcane: '<circle cx="9" cy="9" r="6"/><circle cx="9" cy="9" r="2"/>',
  };
  const svg = k => `<i class="ic"><svg viewBox="0 0 18 18" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round">${SVG[k] || ""}</svg></i>`;
  // kvr(label, value, sub?, glossaryKey?) — with a glossary key the label becomes tappable and expands a short explanation + wiki link
  const kvr = (k, v, sub, g, extra) => `<div class="kvr${g ? " g" : ""}"${g ? ` data-g="${g}"` : ""}${extra ? ` data-extra="${esc(extra)}"` : ""}><span>${k}${g ? '<i class="qi" aria-hidden="true">i</i>' : ""}</span><b>${v}</b>${sub ? `<div class="sub" style="grid-column:1/-1">${sub}</div>` : ""}</div>`;
  const wlink = (page, text) => `<a class="wl" href="${WIKI}${encodeURIComponent(String(page).replace(/ /g, "_"))}" target="_blank" rel="noopener">${text}</a>`;
  document.addEventListener("click", e => {
    if (e.target.closest("a")) return;
    const row = e.target.closest(".kvr.g, .bar.g"); if (!row) return;
    const g = GLOSSARY[row.dataset.g]; if (!g) return;
    let tip = row.querySelector(".tip");
    if (tip) { tip.remove(); row.classList.remove("open"); return; }
    tip = document.createElement("div"); tip.className = "tip"; tip.innerHTML = `${row.dataset.extra ? `<div style="color:#e08a3c;margin-bottom:4px">${esc(row.dataset.extra)}</div>` : ""}${esc(I18N.lang === "en" && g.en ? g.en : g.es)} ${wlink(g.w, T("Ver en la wiki ↗"))}`; row.appendChild(tip); row.classList.add("open");
  });

  // ---- requirement tags (data from src/rules.js canUse) ------------------------
  const STAT_SHORT0 = { str: "FUE", dex: "DES", int: "INT", fai: "FE", arc: "ARC" }; const STAT_SHORT = new Proxy(STAT_SHORT0, { get: (o, k) => o[k] ? T(o[k]) : o[k] });
  P.publish(self); // TL_USE/TL_WEIGHT/TL_LOAD/TL_QUESTS/TL_AR: read by cloud.js when building the account summary
  const useCls = u => !u ? "" : u.boosted ? " boost" : u.ok ? "" : u.twoHand ? " use2h" : " nope";
  const useTag = u => !u ? "" : u.boosted ? `<span class="tag boost">${T("con {0}", esc(u.via.join(" + ")))}${u.twoHand ? T(", a dos manos") : ""}</span>` : u.ok ? "" : u.twoHand ? `<span class="tag use2h">${T("a dos manos")}</span>` : `<span class="tag nope">${T("faltan {0}", u.missing.map(m => `${STAT_SHORT[m.k]} ${m.need - m.have}`).join(", "))}</span>`;
  const useMeta = u => !u ? "" : u.boosted ? T("solo gracias a {0}{1}: tus atributos base no llegan", u.via.join(I18N.lang === "en" ? " and " : " y "), u.twoHand ? T(" (y a dos manos)") : "") : u.ok ? "" : u.twoHand ? T("solo a dos manos") : T("no cumples: {0}", u.missing.map(m => T("{0} {1} (tienes {2})", STAT_SHORT[m.k], m.need, m.have)).join(", "));
  // one line each: requirements, scaling, (spells) FP and memory slots
  const reqLine = u => { if (!u) return ""; const req = Object.entries(u.req).filter(([, v]) => v).map(([k, v]) => `${STAT_SHORT[k]} ${v}`).join(" · "); const sc = u.scale ? Object.entries(u.scale).map(([k, v]) => `${STAT_SHORT[k]} ${v}`).join(" · ") : "";
    const lines = [req ? T("Requisitos: {0}", req) : T("Sin requisitos")]; if (sc) lines.push(T("Escalado: {0}", sc)); if (u.info.fp != null || u.info.slots) lines.push([u.info.fp != null ? "FP " + u.info.fp : null, u.info.slots ? T("huecos {0}", u.info.slots) : null].filter(Boolean).join(" · ")); return lines.join("\n"); };
  // the last grace rested at: the save stores its BonfireWarpParam entity id + 1000 (flags.json graces[].ent, tools/game/graces_from_param.py)
  const lastGraceOf = c => { const v = c && c.lastGrace; return v ? FLAGS.graces.find(g => g.ent && g.ent + 1000 === v) || FLAGS.graces.find(g => g.ent === v) || null : null; };
  function renderChar(c) {
    CUR = c;
    $("#cName").textContent = c.name || ("Slot " + (c.slot + 1));
    $("#cLevel").textContent = c.level;
    $("#cRunes").textContent = c.runes.toLocaleString(I18N.locale());
    const ng = c.clearCount ? "NG+" + c.clearCount : "NG";
    $("#cSub").textContent = `${c.className} · ${ng} · ${ERSave.fmtTime(c.playtimeSec)} · ${T("{0} muertes", c.deaths)}`;
    const gauge = (label, v, max, color, g) => `<div class="bar g" data-g="${g}"><span>${label}</span><i><b style="width:${max ? Math.min(100, 100 * v / max) : 0}%;background:${color}"></b></i><span class="num">${v} / ${max}</span></div>`;
    $("#gauges").innerHTML = gauge("HP", c.hp, c.maxHp, "var(--hp)", "hp") + gauge("FP", c.fp, c.maxFp, "var(--fp)", "fp") + gauge("SP", c.sp, c.maxSp, "var(--sp)", "sp");
    const S = c.stats, names = STAT_ES;
    const BN = statBonuses(c);
    // like the game's status screen: the effective total, tinted when equipment raises it; the breakdown shows when the row is expanded
    $("#stats").innerHTML = Object.keys(names).map(k => { const b = BN[k] ? BN[k].reduce((a, x) => a + x.v, 0) : 0;
      return kvr(svg(k) + names[k], b ? `<span class="bonus" title="${T("Base {0} + {1}", S[k], b)}">${S[k] + b}</span>` : S[k], null, k, b ? T("Base {0} · {1}", S[k], BN[k].map(x => "+" + x.v + " " + x.src).join(" · ")) : null); }).join("");
    const gr = c.enriched.equipped.greatRune;
    // counters with a known in-game maximum show it as "value (max)"
    const cap = (v, max) => `${v} <span class="muted" title="${esc(T("Máximo alcanzable: {0}", max))}">(${max})</span>`;
    const owned = new Set((c.all || []).map(i => i.name));
    const hasDlc = (c.all || []).some(i => i.dlc && i.cat !== "info");
    const GREAT_RUNES = ["Godrick's Great Rune", "Radahn's Great Rune", "Morgott's Great Rune", "Rykard's Great Rune", "Mohg's Great Rune", "Malenia's Great Rune"]; // the six shardbearer runes a Divine Tower can restore
    const grOwned = GREAT_RUNES.filter(n => owned.has(n)).length, grMax = GREAT_RUNES.length;
    const flaskLvl = Math.max(0, ...(c.all || []).map(i => (/^Flask of (Crimson|Cerulean) Tears(?: \+(\d+))?$/.exec(i.name) || [])[2]).filter(x => x !== undefined).map(Number));
    const memSlots = Math.min(10, 2 + (c.all || []).filter(i => i.name === "Memory Stone").reduce((a, i) => a + (i.qty || 1), 0));
    $("#kv").innerHTML = kvr(T("Nivel"), c.level, null, "level") + kvr(T("Clase"), wlink(c.className, esc(c.className)), null, "class") + kvr(T("Regalo"), c.gift ? wlink(c.giftName, esc(c.giftName)) : T("ninguno"), null, "gift") + kvr(T("Runas totales"), c.totalRunes.toLocaleString(I18N.locale()), null, "runes") + kvr(T("Muertes"), c.deaths, null, "deaths") + kvr(T("Última gracia"), (g => g ? `<a href="map.html#here=1" title="${T("Ver en el mapa")}">${esc(g.name)}</a> <span class="muted small">${esc(g.region)}</span>` : c.lastGrace ? T("desconocida") : T("ninguna"))(lastGraceOf(c)), null, "lastgrace") + kvr(T("Ciclo"), ng, null, "ng") + kvr(T("Nivel de arma (matchmaking)"), "+" + c.matchmakingWpnLvl, null, "mmlvl") + kvr(T("Runa mayor equipada"), c.grStale ? T("vuelve a abrir el .sl2 para verla") : gr ? wlink(gr.name, esc(gr.name)) : T("ninguna"), null, "greatrune") + kvr(T("Runa mayor activa (Arco de Runa)"), c.greatRuneActive ? T("sí") : T("no"), null, "runearc") + kvr(T("Huecos de talismán"), cap(1 + c.talismanSlots, 4), null, "talismans") + kvr(T("Runas mayores conseguidas"), cap(grOwned, grMax), null, "greatrunes")
      // DLC blessings (PlayerGameData +0xF4/+0xF5): only once the save has them or owns DLC items, so base-game sheets stay as they were
      + (c.scadutree || c.revered || hasDlc ? kvr(T("Bendición del Árbol Umbrío"), c.scadutree === undefined ? T("vuelve a abrir el .sl2 para verla") : cap(c.scadutree, 20), null, "scadutree") + kvr(T("Bendición de ceniza venerada"), c.revered === undefined ? T("vuelve a abrir el .sl2 para verla") : cap(c.revered, 10), null, "revered") : "");
    const B = c.buildups;
    $("#resist").innerHTML = kvr(T("Veneno"), B.poison, null, "poison") + kvr(T("Putrefacción"), B.rot, null, "rot") + kvr(T("Hemorragia"), B.bleed, null, "bleed") + kvr(T("Congelación"), B.frost, null, "frost") + kvr(T("Sueño"), B.sleep, null, "sleep") + kvr(T("Locura"), B.madness, null, "madness") + kvr(T("Muerte"), B.deathblight, null, "deathblight");
    const E = c.enriched.equipped;
    const { load, max: maxLoad, ratio, roll: rollK, boosts, base } = R.equipLoad(c);
    const ROLL = { light: [T("Carga ligera"), "#7fc8ff"], medium: [T("Carga media"), "var(--fg)"], heavy: [T("Carga pesada"), "#e0b23c"], over: [T("Sobrecargado"), "var(--bad)"] }; // the game's colours
    const loadNote = `<span style="color:${ROLL[rollK][1]};font-weight:600">${ROLL[rollK][0]}</span> · ${Math.round(ratio * 100)} % ${T("(aprox.)")}` + (boosts.length ? `<br><span class="muted">${T("Sin {0}: {1} · {2} %", boosts.map(b => b.src).join(" + "), ROLL[base.roll][0].toLowerCase(), Math.round(base.ratio * 100))}</span>` : "");
    $("#misc").innerHTML = kvr(T("Carga de equipo"), `${load.toFixed(1)} / ${maxLoad.toFixed(1)}`, loadNote, "load") + kvr(T("Frasco carmesí"), c.crimsonFlasks, null, "crimson") + kvr(T("Frasco cerúleo"), c.ceruleanFlasks, null, "cerulean") + kvr(T("Cargas de frasco (total)"), cap(c.crimsonFlasks + c.ceruleanFlasks, 14), null, "flaskcharges") + kvr(T("Mejora de frasco"), cap("+" + flaskLvl, "+12"), null, "flasklevel") + kvr(T("Huecos de memoria"), cap(memSlots, 10), null, "memslots") + kvr(T("Hechizos memorizados"), c.enriched.spells.length + " / " + memSlots, null, "spells");

    renderUnused(c);
    if (!c.soft) PLAN.add = {}; renderPlanner(c); // a live refresh (refreshInPlace) keeps the points you were planning
    renderEquip(c);
    renderProgress(c);
    renderForge(c);
    renderBuild(c);
    renderInv();
  }

  // ---- level planner ---------------------------------------------------------
  const STAT_ES0 = { vigor: "Vigor", mind: "Mente", endurance: "Resistencia", strength: "Fuerza", dexterity: "Destreza", intelligence: "Inteligencia", faith: "Fe", arcane: "Arcano" };
  const STAT_ES = new Proxy(STAT_ES0, { get: (o, k) => typeof k === "string" && o[k] ? T(o[k]) : o[k], ownKeys: o => Reflect.ownKeys(o), getOwnPropertyDescriptor: (o, k) => Reflect.getOwnPropertyDescriptor(o, k) });
  const PLAN = { open: false, add: {} };
  function renderPlanner(c) {
    const box = $("#planner"); if (!box) return; box.hidden = !PLAN.open; $("#planBtn").setAttribute("aria-pressed", PLAN.open); if (!PLAN.open) return;
    const S = c.stats, add = PLAN.add, BNp = statBonuses(c); const n = Object.values(add).reduce((a, b) => a + b, 0);
    let cost = 0; for (let l = c.level; l < c.level + n; l++) cost += levelCost(l);
    const pocket = c.all.filter(i => RUNE_VALUE[i.name]).reduce((a, i) => a + RUNE_VALUE[i.name] * (i.qty || 1), 0);
    const avail = c.runes + pocket, left = avail - cost;
    let nextLv = c.level + n, affordable = 0, acc = 0; for (let l = c.level; l < 713; l++) { acc += levelCost(l); if (acc > avail) break; affordable++; }
    const row = k => { const v = S[k] + (add[k] || 0), [s1, s2] = SOFT[k]; const cls = v >= 99 ? "cap" : v >= s2 ? "cap" : v >= s1 ? "soft" : "";
      const bn = (BNp[k] || []).reduce((a, x) => a + x.v, 0);
      return `<div class="pr"><span>${svg(k)}${STAT_ES[k]}<span class="help" style="margin-left:6px">${T("cap {0}/{1}", s1, s2)}</span></span><span class="cur" title="${bn ? T("base; con bonus {0}", S[k] + bn) : ""}">${S[k]}${bn ? `<small class="help"> (${S[k] + bn})</small>` : ""}</span><span class="new ${cls}" title="${v >= s2 ? T("por encima del segundo soft cap: rinde muy poco") : v >= s1 ? T("por encima del primer soft cap: rinde menos") : ""}">${v}</span><span class="pm"><button data-pl-stat="${k}" data-d="-1" ${add[k] ? "" : "disabled"}>−</button><button data-pl-stat="${k}" data-d="1" ${v >= 99 ? "disabled" : ""}>+</button></span></div>`; };
    box.className = "planner";
    box.innerHTML = Object.keys(STAT_ES).map(row).join("") + `<div class="sum">
      <span>${T("Nivel")}</span><span><b>${c.level}</b> → <b>${nextLv}</b> (+${n})</span>
      <span>${T("Coste en runas")}</span><span><b>${cost.toLocaleString(I18N.locale())}</b></span>
      <span>${T("Runas disponibles")}${pocket ? T(" (incl. {0} en objetos)", pocket.toLocaleString(I18N.locale())) : ""}</span><span><b>${avail.toLocaleString(I18N.locale())}</b></span>
      <span>${left >= 0 ? T("Te sobrarían") : T("Te faltarían")}</span><span class="${left < 0 ? "neg" : ""}"><b>${Math.abs(left).toLocaleString(I18N.locale())}</b></span>
      <span>${T("Con lo que tienes puedes subir")}</span><span>${T("{0} nivel{1} (hasta {2})", `<b>${affordable}</b>`, affordable === 1 ? "" : T("es"), c.level + affordable)}</span></div>
      <div style="display:flex;gap:8px;margin-top:8px"><button class="btn" id="planReset">${T("Reiniciar")}</button><button class="btn" id="planFill" title="${T("Reparte los niveles que puedes pagar en los atributos que ya has tocado, o en Vigor si no has tocado ninguno")}">${T("Gastar lo disponible")}</button></div>
      <p class="help" style="margin-top:6px">${T("Soft caps: a partir del primero cada punto rinde menos; a partir del segundo, casi nada. El coste por nivel es el del juego (crece con el nivel, no con el atributo). Se planifica sobre el valor base; entre paréntesis, el efectivo con tu equipo.")}</p>`;
    $("#planReset").onclick = () => { PLAN.add = {}; renderPlanner(c); };
    $("#planFill").onclick = () => { const keys = Object.keys(add).filter(k => add[k] > 0); const target = keys.length ? keys : ["vigor"]; let i = 0; while (Object.values(PLAN.add).reduce((a, b) => a + b, 0) < affordable) { const k = target[i++ % target.length]; if (S[k] + (PLAN.add[k] || 0) >= 99) { if (target.every(t => S[t] + (PLAN.add[t] || 0) >= 99)) break; continue; } PLAN.add[k] = (PLAN.add[k] || 0) + 1; } renderPlanner(c); };
  }
  document.addEventListener("click", e => {
    if (e.target.id === "planBtn" && CUR) { PLAN.open = !PLAN.open; renderPlanner(CUR); return; }
    const b = e.target.closest("[data-pl-stat]"); if (b && CUR) { const k = b.dataset.plStat, d = +b.dataset.d; PLAN.add[k] = Math.max(0, (PLAN.add[k] || 0) + d); if (!PLAN.add[k]) delete PLAN.add[k]; renderPlanner(CUR); }
  });

  // ---- spirit ashes (Roderika) -------------------------------------------------
  function renderSpirits(c) {
    const el = $("#spirits"); if (!el) return;
    const have = {}; for (const it of c.all) if (/^(Great )?(Grave|Ghost) Glovewort/.test(it.name)) have[it.name] = (have[it.name] || 0) + (it.qty || 1);
    const tile = (n, lbl) => `<div class="${have[n] ? "" : "zero"}" title="${esc(n)}"><b>${have[n] || 0}</b><span>${lbl}</span></div>`;
    $("#gloveN").innerHTML = [1,2,3,4,5,6,7,8,9].map(n => tile("Grave Glovewort [" + n + "]", "[" + n + "]")).join("") + tile("Great Grave Glovewort", "Great");
    $("#gloveS").innerHTML = [1,2,3,4,5,6,7,8,9].map(n => tile("Ghost Glovewort [" + n + "]", "[" + n + "]")).join("") + tile("Great Ghost Glovewort", "Great");
    const ashes = c.all.filter(i => i.cat === "ashes").map(i => Object.assign({ it: i }, spiritInfo(i.name)));
    ashes.sort((a, b) => (a.level >= 10) - (b.level >= 10) || b.level - a.level || a.base.localeCompare(b.base));
    el.innerHTML = ashes.map(a => {
      let reach = a.level, next = null; const pool = Object.assign({}, have);
      while (reach < 10) { const g = gloveName(a.ghost, reach + 1); if (pool[g] > 0) { pool[g]--; reach++; } else { next = g; break; } }
      const status = a.level >= 10 ? `<span class="tag max">${T("máx")}</span>` : reach > a.level ? `<span class="tag" style="color:var(--ok);border-color:var(--ok)">${T("puedes subir a +{0}", reach)}</span>` : "";
      const miss = a.level < 10 && next ? `<div class="m">${T("para +{0} falta {1}", reach > a.level ? reach + 1 : a.level + 1, link({ name: next, kind: "goods" }, esc(next)))}</div>` : "";
      return `<div class="row"><div class="n">${ic(a.it)}${link({ name: a.base, kind: "goods" }, esc(a.base))} <b>+${a.level}</b>${status}</div><div class="q">${a.ghost ? "Ghost" : "Grave"}</div>${miss}</div>`;
    }).join("") || `<p class="help">${T("Sin cenizas de espíritu.")}</p>`;
  }

  // ---- unused upgrades / deliverables ---------------------------------------
  function renderUnused(c) {
    const pane = $("#unusedPane"), el = $("#unused"); if (!pane) return;
    const qty = name => c.all.filter(i => i.name === name).reduce((a, i) => a + (i.qty || 1), 0);
    const list = pred => { const m = new Map(); for (const i of c.all) if (pred(i.name)) m.set(i.name, (m.get(i.name) || 0) + (i.qty || 1)); return [...m]; };
    const row = (label, items, g, how) => items.length ? kvr(label, items.reduce((a, x) => a + x[1], 0), items.map(([n, q]) => `${link({ name: n, kind: "goods" }, esc(n))}${q > 1 ? " ×" + q : ""}`).join(" · ") + (how ? `<div class="help" style="margin-top:2px">${how}</div>` : ""), g) : "";
    const rows = [];
    const grace = [["Golden Seed", qty("Golden Seed")], ["Sacred Tear", qty("Sacred Tear")], ["Scadutree Fragment", qty("Scadutree Fragment")], ["Revered Spirit Ash", qty("Revered Spirit Ash")]].filter(x => x[1] > 0);
    const maxed = (c.crimsonFlasks + c.ceruleanFlasks) >= 14;
    rows.push(row(T("En un lugar de gracia"), grace, "unused_grace", T("Se aplican desde el menú de la gracia: más cargas y curación de los frascos; en la expansión, la bendición del Scadutree y de las cenizas.") + (maxed && qty("Golden Seed") ? T(" Ya tienes las 14 cargas máximas: las semillas sobrantes no se pueden usar.") : "")));
    const runes = list(n => RUNE_VALUE[n]).sort((x, y) => RUNE_VALUE[y[0]] - RUNE_VALUE[x[0]]); const total = runes.reduce((a, [n, q]) => a + RUNE_VALUE[n] * q, 0);
    rows.push(row(T("Runas sin consumir"), runes, "unused_runes", total ? T("Valen {0} runas en total; úsalas cuando vayas a subir de nivel o comprar.", total.toLocaleString(I18N.locale())) : ""));
    rows.push(row(T("Remembranzas"), list(n => /^Remembrance of /.test(n)), "unused_rem", T("Enia (Mesa Redonda) las cambia por el arma o hechizo del jefe; también se pueden consumir por runas.")));
    rows.push(row(T("Entregar a un PNJ"), list(n => /Prayerbook$|Scroll$/.test(n) || n === "Deathroot" || n === "Dragon Heart"), "unused_npc", T("Libros de oración → Corhyn o Miriel; pergaminos → Sellen o Thops; Deathroot → Gurranq; Dragon Heart → altares de Comunión Dragón.")));
    rows.push(row(T("Campanas de vendedor"), list(n => /Bell Bearing/.test(n)), "unused_bell", T("Entrégalas a las Gemelas Vendedoras de la Mesa Redonda para comprar lo que vendía ese mercader (piedras incluidas).")));
    const glove = list(n => /^(Great )?(Grave|Ghost) Glovewort/.test(n));
    rows.push(row(T("Para Roderika (espíritus)"), glove, "unused_glove", T("Mejoran las cenizas de espíritu en la Mesa Redonda.")));
    const dragon = list(n => /Ancient Dragon Smithing Stone$/.test(n));
    rows.push(row(T("Piedras de dragón"), dragon, "unused_dragon", T("Suben un arma al máximo (+25 o +10 sombría). Elige bien: no se compran.")));
    const other = list(n => n === "Larval Tear" || n === "Rune Arc");
    rows.push(row(T("Otros"), other, "unused_other", T("Larval Tear: redistribuir atributos con Rennala. Rune Arc: activa la runa mayor equipada.")));
    const html = rows.join("");
    pane.hidden = !html; el.innerHTML = html || "";
  }

  // ---- equipment screen -----------------------------------------------------
  const EQSEL = { k: null };
  function slot(it, lbl, extra) { const has = it && real(it); const img = has ? iconUrl(it) : null; const u = has ? canUse(CUR, it) : null;
    return `<div class="slot${has ? "" : " empty"}${useCls(u)}" data-item="${has ? esc(JSON.stringify({ id: it.id, n: it.display, w: wikiName(it), d: [subEs(it.sub), it.infusion && it.infusion !== "Standard" ? it.infusion : null, it.aow ? T("Ceniza: {0}", it.aow) : null, weightOf(it) ? T("Peso {0}", weightOf(it)) : null, useMeta(u)].filter(Boolean).join(" · "), r: reqLine(u), i: img || "" })) : ""}" role="button" tabindex="0">${img ? `<img src="${img}" alt="">` : has ? `<span style="font-size:.6rem;text-align:center;padding:4px;color:var(--fg-2)">${esc(it.display)}</span>` : ""}${has && it.kind === "weapon" && it.level ? `<span class="lvl">+${it.level}</span>` : ""}<span class="lbl">${lbl}</span></div>`; }
  function renderEquip(c) {
    const E = c.enriched.equipped;
    $("#eqArms").innerHTML = [0, 1, 2].map(i => slot(E.rh[i], T("Dcha {0}", i + 1))).join("") + [0, 1, 2].map(i => slot(E.lh[i], T("Izq {0}", i + 1))).join("") + slot(E.arrows[0], T("Flecha {0}", 1)) + slot(E.arrows[1], T("Flecha {0}", 2)) + slot(E.bolts[0], T("Virote {0}", 1)) + slot(E.bolts[1], T("Virote {0}", 2));
    $("#eqArmor").innerHTML = slot(E.head, T("Cabeza")) + slot(E.chest, T("Pecho")) + slot(E.arms, T("Brazos")) + slot(E.legs, T("Piernas")) + slot(E.greatRune, T("Runa mayor")) + E.talismans.slice(0, Math.max(1 + (c.talismanSlots || 0), E.talismans.filter(t => t && real(t)).length)).map((t, i) => slot(t, T("Talismán {0}", i + 1))).join(""); // only the slots unlocked (1 + talisman pouches)
    const Q = c.enriched.quick, P = c.enriched.pouch;
    $("#eqQuick").innerHTML = Array.from({ length: Math.max(3, Q.length) }, (_, i) => slot(Q[i], T("Rápido {0}", i + 1))).join("") + Array.from({ length: Math.max(6, P.length) }, (_, i) => slot(P[i], T("Bolsa {0}", i + 1))).join("");
    const Sp = c.enriched.spells, phys = c.physick.map(id => { const e = DB.items[id]; return e ? { id, name: e.n, display: e.n, kind: e.k, cat: e.c, sub: e.s || "" } : null; });
    $("#eqSpells").innerHTML = Sp.map((s, i) => slot(s, T("Hechizo {0}", i + 1))).join("");
    $("#eqPhysick").innerHTML = phys.map((p, i) => slot(p, T("Lágrima {0}", i + 1))).join(""); // the two crystal tears mixed in the Flask of Wondrous Physick
    $("#eqDetail").innerHTML = `<div class="d help">${T("Toca un hueco para ver el objeto.")}</div>`;
  }
  document.addEventListener("click", e => { const s = e.target.closest(".slot[data-item], .cell[data-item]"); if (!s) return; const d = JSON.parse(s.dataset.item); const box = s.classList.contains("slot") ? $("#eqDetail") : $("#invDetail");
    for (const x of s.parentElement.querySelectorAll(".sel")) x.classList.remove("sel"); s.classList.add("sel");
    box.innerHTML = `${d.i ? `<img src="${d.i}" alt="">` : ""}<div><div class="t">${esc(d.n)}${d.u ? ` <span class="chip-spent">${esc(T("Entregado"))}</span>` : ""}</div><div class="d">${esc(d.d || "")}</div>${d.r ? d.r.split("\n").map(l => `<div class="d" style="color:var(--gold-2)">${esc(l)}</div>`).join("") : ""}${d.g ? `<div class="d" style="color:var(--bad)">${esc(d.g)}</div>` : ""}${d.u ? `<div class="d" style="color:var(--gold-2)">${esc(d.u)}</div>` : ""}${d.l ? `<div class="d">${esc(d.l)}</div>` : ""}<div class="lore" hidden></div>${d.id ? `<a class="wl" href="guide.html#id=${+d.id}">${T("Ver ficha en la guía")}</a> · ` : ""}<a class="wl" href="${WIKI}${encodeURIComponent(d.w.replace(/ /g, "_"))}" target="_blank" rel="noopener">${T("Ver en la wiki")}</a></div>`;
    if (d.id) itemText(d.id).then(x => { const el = box.querySelector(".lore"); if (!x || !el || !s.classList.contains("sel")) return; // still the item on screen
      el.innerHTML = (x.n && x.n !== d.n ? `<div class="on">${esc(x.n)}</div>` : "") + (x.d ? `<div class="ld">${esc(x.d)}</div>` : ""); el.hidden = !el.innerHTML; }); });
  // Official name and description from the game (gamedata/itemtext_<lang>.json, served from the bucket; optional): loaded the
  // first time an item detail opens. Weapons carry level/affinity in their id → try the id, then without level, then the base.
  let ITEMTEXT = null;
  function itemText(id) {
    ITEMTEXT = ITEMTEXT || fetch(`/gamedata/itemtext_${I18N.lang === "en" ? "en" : "es"}.json`).then(r => r.ok ? r.json() : null).catch(() => null);
    return ITEMTEXT.then(m => m && (m[id] || m[id - (id % 100)] || m[id - (id % 10000)]) || null);
  }

  // ---- build planner (src/build.js on top of src/ar.js) ------------------------------
  // one weapon (owned or any), affinity, upgrade level, planned attribute points; AR now vs planned, the AR of every
  // affinity, armor and talismans (load, poise, negation, attribute bonuses), and what is missing (weapon, whetblade, stones,
  // runes, armor, talismans) with where to get it. Saved per character in localStorage.
  const BLD = { st: null, key: null, places: null, armor: null };
  const BLD_CATS = new Set(["melee_armaments", "ranged_and_catalysts", "shields"]);
  const ALL_WEAPONS = Object.entries(DB.items).filter(([id, e]) => e.k === "weapon" && !(+id % 10000) && BLD_CATS.has(e.c)).map(([id, e]) => ({ id: +id, name: e.n, max: e.u || 25, loc: e.loc || "", sub: e.s || "", dlc: !!e.dlc })).sort((a, b) => a.name.localeCompare(b.name));
  const bldOwned = c => { const m = new Map(); for (const it of c.all || []) { if (it.kind !== "weapon" || !BLD_CATS.has(it.cat)) continue; const b = Build.baseOf(it.id), o = m.get(b); if (!o || (it.level | 0) > (o.level | 0)) m.set(b, it); } return m; };
  const bldHas = (c, name) => (c.all || []).some(i => i.name === name);
  const bldItem = id => { const e = id && DB.items[id]; return e ? { id: +id, name: e.n, display: e.n, kind: e.k, cat: e.c, sub: e.s || "" } : null; };
  const BLD_PLACEHOLDER = /^(Type \d+|Head|Body|Arms|Legs|Travel Hairstyle)$/;
  const ALL_ARMOR = {}; for (const k of Build.ARMOR_SLOTS) ALL_ARMOR[k] = Object.entries(DB.items).filter(([, e]) => e.k === "armor" && e.c === k && !BLD_PLACEHOLDER.test(e.n)).map(([id, e]) => ({ id: +id, name: e.n })).sort((a, b) => a.name.localeCompare(b.name));
  const ALL_TALISMANS = Object.entries(DB.items).filter(([, e]) => e.k === "talisman").map(([id, e]) => ({ id: +id, name: e.n })).sort((a, b) => a.name.localeCompare(b.name));
  // the planned gear: what the plan says (st.gear / st.tal), else what the character wears; the planned weapon takes the slot
  // where that weapon already is, or the first right-hand slot
  function bldGear(c, st) {
    const E = c.enriched.equipped, g = {};
    for (const k of Build.ARMOR_SLOTS) g[k] = st.gear && st.gear[k] !== undefined ? bldItem(st.gear[k]) : (E[k] && real(E[k]) ? E[k] : null);
    g.talismans = st.tal ? st.tal.map(bldItem) : [0, 1, 2, 3].map(i => (E.talismans || [])[i] || null).map(t => t && real(t) ? t : null);
    const w = DB.items[st.base], wi = { id: st.base + 100 * st.aff + st.level, name: w.n, kind: "weapon", cat: w.c };
    const rh = (E.rh || []).slice(); let at = rh.findIndex(x => x && x.kind === "weapon" && Build.baseOf(x.id) === st.base); if (at < 0) at = 0; rh[at] = wi;
    g.rh = rh; return g;
  }
  // a stand-in character with the planned attributes and gear, so the rules (statBonuses, equipLoad) work on it unchanged
  function bldChar(c, st) {
    const g = bldGear(c, st), stats = {}; for (const k of Build.STATS) stats[k] = Math.min(99, (c.stats[k] | 0) + (st.add[k] | 0));
    return { stats, greatRuneActive: c.greatRuneActive, enriched: { equipped: Object.assign({}, c.enriched.equipped, { head: g.head, chest: g.chest, arms: g.arms, legs: g.legs, talismans: g.talismans.filter(Boolean), rh: g.rh }) }, gear: g };
  }
  const bldBonus = ch => { const b = {}, BN = statBonuses(ch); for (const k in BN) b[k] = BN[k].reduce((a, x) => a + x.v, 0); return b; };
  function bldState(c) {
    const key = "tl.build." + Marks.charKey(c);
    if (BLD.key === key && BLD.st) return BLD.st;
    let st = null; try { st = JSON.parse(localStorage.getItem(key) || "null"); } catch (e) {}
    if (!st || !DB.items[st.base]) {
      const E = c.enriched.equipped, rh = (E.rh || []).find(x => x && real(x) && x.kind === "weapon"), own = bldOwned(c);
      const w = rh || [...own.values()][0] || { id: ALL_WEAPONS[0].id, level: 0 };
      st = { base: Build.baseOf(w.id), aff: Math.floor((w.id % 10000) / 100), level: w.level | 0, twoHand: false, add: {}, points: null, minVigor: null };
    }
    BLD.key = key; BLD.st = st; return st;
  }
  const bldSave = () => { try { localStorage.setItem(BLD.key, JSON.stringify(BLD.st)); } catch (e) {} };
  // where to get an item: the location text plus a map link when places.json knows its place
  function bldWhere(name) {
    const id = Object.keys(DB.items).find(k => DB.items[k].n === name), e = id && DB.items[id];
    const pl = BLD.places && BLD.places.items && id && BLD.places.items[id] ? BLD.places.places[BLD.places.items[id][0]] : null;
    return `${e && e.loc ? `<div class="muted small">${esc(I18N.loc(e.loc))}</div>` : ""}${pl ? `<a class="btn" href="map.html#focus=${encodeURIComponent(pl.name)}&q=${encodeURIComponent(name)}">${T("Ver en el mapa")}</a>` : ""}`;
  }
  function renderBuild(c) {
    const el = $("#build"); if (!el) return;
    if (!self.AR || !self.Build) { el.innerHTML = ""; return; }
    if (!AR.ready) { el.innerHTML = `<p class="help">${T("Cargando los datos del juego…")}</p>`; AR.load().then(ok => { if (CUR === c) ok ? renderBuild(c) : (el.innerHTML = `<p class="help">${T("Los datos del juego no están disponibles ahora mismo.")}</p>`); }); return; }
    if (!BLD.armor) { BLD.armor = Build.loadArmor().then(t => { BLD.armor = t || { none: true }; if (CUR === c) renderBuild(c); }); }
    if (!BLD.places) { BLD.places = fetch("data/places.json").then(r => r.ok ? r.json() : null).catch(() => null).then(p => { BLD.places = p || { places: [], items: {} }; if (CUR === c) renderBuild(c); }); }
    const st = bldState(c), own = bldOwned(c), wDb = DB.items[st.base], maxLv = wDb.u || 25, somber = maxLv <= 10;
    const affs = Build.affinities(AR, st.base); if (!affs.some(a => a.i === st.aff)) st.aff = affs.length ? affs[0].i : 0;
    st.level = Math.max(0, Math.min(maxLv, st.level | 0));
    const id = st.base + 100 * st.aff, mine = own.get(st.base);
    const pc = bldChar(c, st), G = pc.gear, bonus = bldBonus(pc);
    const S = c.stats, add = st.add, n = Object.values(add).reduce((a, b) => a + b, 0);
    const planned = Build.effective(S, bonus, add), now = effStats(c);
    const pocket = c.all.filter(i => RUNE_VALUE[i.name]).reduce((a, i) => a + RUNE_VALUE[i.name] * (i.qty || 1), 0), avail = c.runes + pocket;
    let affordable = 0, acc = 0; for (let l = c.level; l < 713; l++) { acc += levelCost(l); if (acc > avail) break; affordable++; }
    const lvCost = Build.levelsCost(c.level, n, levelCost);
    const arPlan = AR.compute(id, st.level, planned, st.twoHand), arNow = mine ? AR.compute(mine.id, mine.level | 0, now, st.twoHand) : null;
    const fmt = v => v.toLocaleString(I18N.locale());
    // weapon pickers
    const opt = (w, sel) => `<option value="${w.id}"${sel ? " selected" : ""}>${esc(w.name)}</option>`;
    const ownList = ALL_WEAPONS.filter(w => own.has(w.id));
    const wsel = `<select id="bWeapon" aria-label="${T("Arma")}"><optgroup label="${T("Tus armas")}">${ownList.map(w => opt(w, w.id === st.base)).join("")}</optgroup><optgroup label="${T("Todas las armas")}">${ALL_WEAPONS.filter(w => !own.has(w.id)).map(w => opt(w, w.id === st.base)).join("")}</optgroup></select>`;
    const asel = `<select id="bAff" aria-label="${T("Afinidad")}"${affs.length < 2 ? " disabled" : ""}>${affs.map(a => `<option value="${a.i}"${a.i === st.aff ? " selected" : ""}>${esc(a.name)}</option>`).join("")}</select>`;
    // attribute rows
    const req = (AR.weaponReq(id, st.level, null) || { req: {} }).req, RK = { strength: "str", dexterity: "dex", intelligence: "int", faith: "fai", arcane: "arc" };
    const row = k => { const v = S[k] + (add[k] || 0), [s1, s2] = SOFT[k], need = req[RK[k]] || 0, eff = planned[k];
      const short = need && (st.twoHand && k === "strength" ? Math.floor(eff * 1.5) < need : eff < need);
      const cls = short ? "cap" : v >= s2 ? "cap" : v >= s1 ? "soft" : "";
      return `<div class="pr"><span>${svg(k)}${STAT_ES[k]}${need ? `<span class="help" style="margin-left:6px">${T("req. {0}", need)}</span>` : ""}</span><span class="cur">${S[k]}${bonus[k] ? `<small class="help"> (+${bonus[k]})</small>` : ""}</span><span class="new ${cls}" title="${short ? T("no llegas al requisito") : ""}">${v}</span><span class="pm"><button data-b-stat="${k}" data-d="-1"${add[k] ? "" : " disabled"}>−</button><button data-b-stat="${k}" data-d="1"${v >= 99 ? " disabled" : ""}>+</button></span></div>`; };
    const arLine = (lbl, r) => r ? `<div class="${r.unmet.length ? "no" : "yes"}"><span>${lbl}</span><span><b>${r.total}</b></span></div><div class="muted small"><span>${r.types.map(t => `${T(AR_T[t.k])} ${t.total}`).join(" · ")}</span><span>${Object.entries(r.scaling).filter(([, l]) => l !== "-").map(([k, l]) => `${T(AR_S[k])} ${l}`).join(" · ")}</span></div>` : "";
    const delta = arPlan && arNow ? arPlan.total - arNow.total : null;
    // affinities compared with the planned stats
    const cmp = Build.compareAffinities(AR, st.base, st.level, planned, st.twoHand);
    const affRows = !affs.length ? `<p class="help">${T("No hay datos del juego para esta arma.")}</p>` : cmp.length > 1 ? cmp.map((a, i) => `<div class="row click${a.i === st.aff ? " sel" : ""}" data-b-aff="${a.i}" role="button" tabindex="0"><div class="n">${esc(a.name)}</div><div class="q">${a.ar}</div>${(() => { const tg = (i === 0 ? `<span class="tag max">${T("la mejor")}</span>` : "") + (a.unmet.length ? `<span class="tag nope">${T("requisitos sin cumplir")}</span>` : "") + (Build.WHETBLADE[a.name] && !bldHas(c, Build.WHETBLADE[a.name]) ? `<span class="tag">${T("falta {0}", esc(Build.WHETBLADE[a.name]))}</span>` : ""); return tg ? `<div class="m tags">${tg}</div>` : ""; })()}</div>`).join("") : `<p class="help">${T("Esta arma no admite cambiar de afinidad.")}</p>`;
    // what is missing
    const miss = [];
    if (!mine) miss.push(`<div class="no"><span>${T("No tienes {0}", esc(wDb.n))}</span><span></span></div>${bldWhere(wDb.n)}`);
    const whet = Build.WHETBLADE[Build.AFFINITIES[st.aff]];
    if (whet && !bldHas(c, whet)) miss.push(`<div class="no"><span>${T("Te falta {0} para la afinidad {1}", esc(whet), esc(Build.AFFINITIES[st.aff]))}</span><span></span></div>${bldWhere(whet)}`);
    const from = mine ? mine.level | 0 : 0;
    if (st.level > from) {
      const need = costRange(from, st.level, somber), have = stoneCounts(c);
      for (const [nm, q] of Object.entries(need)) if ((have[nm] || 0) < q) miss.push(`<div class="no"><span>${esc(nm)}</span><span>${have[nm] || 0} / ${q}</span></div>`);
    }
    const upRunes = st.level > from ? AR.upgradeRunes(id, from, st.level) || 0 : 0, runesNeed = lvCost + upRunes;
    if (runesNeed > avail) miss.push(`<div class="no"><span>${T("Runas (niveles + forja)")}</span><span>${fmt(avail)} / ${fmt(runesNeed)}</span></div>`);
    // armor and talismans
    const slots = 1 + Math.min(3, c.talismanSlots || 0), AT = BLD.armor && BLD.armor.rows ? BLD.armor : null, E = c.enriched.equipped;
    const ids = E2 => Build.ARMOR_SLOTS.map(k => E2[k] && E2[k].id);
    const armNow = Build.armorStats(AT, ids(E)), armPlan = Build.armorStats(AT, ids(G)), ldNow = R.equipLoad(c), ldPlan = R.equipLoad(pc);
    const SLOT_T = { head: T("Cabeza"), chest: T("Pecho"), arms: T("Brazos"), legs: T("Piernas") };
    const pick = (attr, cur, ownL, allL, lbl) => `<label class="help bgl"><span>${lbl}</span><select ${attr}><option value="0">${T("— nada —")}</option><optgroup label="${T("Lo que tienes")}">${ownL.map(w => `<option value="${w.id}"${cur && cur.id === w.id ? " selected" : ""}>${esc(w.name)}</option>`).join("")}</optgroup><optgroup label="${T("Todo")}">${allL.filter(w => !ownL.includes(w)).map(w => `<option value="${w.id}"${cur && cur.id === w.id ? " selected" : ""}>${esc(w.name)}</option>`).join("")}</optgroup></select></label>`;
    const ownNames = new Set((c.all || []).map(i => i.name));
    const armorSel = Build.ARMOR_SLOTS.map(k => pick(`data-b-gear="${k}"`, G[k], ALL_ARMOR[k].filter(a => ownNames.has(a.name)), ALL_ARMOR[k], SLOT_T[k])).join("");
    const talSel = [0, 1, 2, 3].map(i => pick(`data-b-tal="${i}"`, G.talismans[i], ALL_TALISMANS.filter(a => ownNames.has(a.name)), ALL_TALISMANS, T("Talismán {0}", i + 1) + (i >= slots ? ` <span class="tag nope">${T("bloqueado")}</span>` : ""))).join("");
    const ROLL = { light: [T("Carga ligera"), "#7fc8ff"], medium: [T("Carga media"), "var(--fg)"], heavy: [T("Carga pesada"), "#e0b23c"], over: [T("Sobrecargado"), "var(--bad)"] };
    const ldTxt = l => `${l.load.toFixed(1)} / ${l.max.toFixed(1)} · <span style="color:${ROLL[l.roll][1]}">${ROLL[l.roll][0]}</span> ${Math.round(l.ratio * 100)} %`;
    const cmpRow = (lbl, a, b, unit, better) => { const d = Math.round((b - a) * 10) / 10; return `<div><span>${lbl}</span><span>${a}${unit} → <b>${b}${unit}</b>${d ? ` <small class="${(better ? d > 0 : d < 0) ? "ok" : "bad"}">(${d > 0 ? "+" : ""}${d})</small>` : ""}</span></div>`; };
    const NEG_T = { phys: T("Física"), strike: T("Contundente"), slash: T("Cortante"), pierce: T("Perforante"), magic: T("Mágica"), fire: T("Fuego"), lightning: T("Rayo"), holy: T("Sagrada") };
    const RES_T = { immunity: T("Inmunidad"), robustness: T("Robustez"), focus: T("Concentración"), vitality: T("Vitalidad") };
    const armorOut = `<div class="need bcmp"><div class="muted small"><span></span><span>${T("ahora → plan")}</span></div>
        <div><span>${T("Carga de equipo")}</span><span></span></div><div class="muted small"><span>${ldTxt(ldNow)}</span><span></span></div><div class="small"><span>${ldTxt(ldPlan)}</span><span></span></div>
        ${AT ? cmpRow(T("Poise (armadura)"), armNow.poise, armPlan.poise, "", true) + Build.NEG.map(k => cmpRow(T("Absorción {0}", NEG_T[k]), armNow.neg[k], armPlan.neg[k], " %", true)).join("") + Build.RES.map(k => cmpRow(RES_T[k] + " " + T("(armadura)"), armNow.res[k], armPlan.res[k], "", true)).join("")
          : `<p class="help">${BLD.armor && BLD.armor.none ? T("Los datos de armaduras no están disponibles ahora mismo.") : T("Cargando los datos del juego…")}</p>`}</div>`;
    for (const k of Build.ARMOR_SLOTS) if (G[k] && !ownNames.has(G[k].name)) miss.push(`<div class="no"><span>${T("No tienes {0}", esc(G[k].name))}</span><span></span></div>${bldWhere(G[k].name)}`);
    G.talismans.forEach((t, i) => { if (t && !ownNames.has(t.name)) miss.push(`<div class="no"><span>${T("No tienes {0}", esc(t.name))}</span><span></span></div>${bldWhere(t.name)}`); });
    const usedSlots = G.talismans.reduce((m, t, i) => t ? i + 1 : m, 0);
    if (usedSlots > slots) miss.push(`<div class="no"><span>${T("Te faltan {0} huecos de talismán (Talisman Pouch)", usedSlots - slots)}</span><span></span></div>${bldWhere("Talisman Pouch")}`);
    if (ldPlan.roll === "over") miss.push(`<div class="no"><span>${T("Con este equipo vas sobrecargado: sube Resistencia o quita peso")}</span><span></span></div>`);
    if (arPlan && arPlan.unmet.length) miss.push(`<div class="no"><span>${T("Requisitos sin cumplir: {0}", arPlan.unmet.map(k => T(AR_S[k])).join(", "))}</span><span></span></div>`);
    el.innerHTML = `
      <div class="pane frame"><h3>${T("Arma")}</h3>
        <div class="bsel">${wsel}</div>
        <div class="bsel">${asel}<label class="help" for="bLvl">+</label><input id="bLvl" type="number" inputmode="numeric" min="0" max="${maxLv}" value="${st.level}" aria-label="${T("Nivel de mejora")}"><label class="help b2h"><input type="checkbox" id="b2h"${st.twoHand ? " checked" : ""}> ${T("a dos manos")}</label></div>
        <p class="help">${mine ? T("La tienes: {0}", esc(mine.display)) + (mine.stored ? T(" (está en el cofre)") : "") : T("No la tienes todavía.")}</p>
      </div>
      <div class="pane frame"><h3>${T("Poder de ataque")}</h3><div class="need ar">
        ${arNow ? arLine(T("Ahora: {0}", esc(mine.display)), arNow) : ""}
        ${arLine(T("Con el plan: {0}{1} +{2}", st.aff ? Build.AFFINITIES[st.aff] + " " : "", esc(wDb.n), st.level), arPlan)}
        ${delta !== null ? `<div class="muted small"><span>${T("Diferencia")}</span><span>${delta >= 0 ? "+" : ""}${delta}</span></div>` : ""}
        ${!arPlan ? `<p class="help">${T("No hay datos del juego para esta arma.")}</p>` : ""}
      </div><p class="help">${T("Según los datos del juego. No incluye buffs, la acumulación de estados (sangrado, veneno…) ni el escalado de hechizos.")}</p></div>
      <div class="pane frame planner bplan"><h3>${T("Atributos")}</h3>
        ${Object.keys(STAT_ES).map(row).join("")}
        <div class="sum"><span>${T("Nivel")}</span><span><b>${c.level}</b> → <b>${c.level + n}</b> (+${n})</span>
          <span>${T("Coste en runas")}</span><span><b>${fmt(lvCost)}</b></span>
          <span>${T("Runas disponibles")}</span><span><b>${fmt(avail)}</b></span></div>
        <div class="bopt"><label class="help">${T("Niveles a repartir")} <input id="bPts" type="number" inputmode="numeric" min="0" max="700" value="${st.points == null ? affordable : st.points}"></label>
          <label class="help">${T("Vigor mínimo")} <input id="bVig" type="number" inputmode="numeric" min="1" max="99" value="${st.minVigor == null ? S.vigor : st.minVigor}"></label></div>
        <div style="display:flex;gap:8px;margin-top:8px"><button class="btn" id="bOpt">${T("Optimizar AR")}</button><button class="btn" id="bReset">${T("Reiniciar")}</button></div>
        <p class="help" id="bOptMsg">${BLD.msg || T("Optimizar reparte los niveles: primero el Vigor mínimo, luego los requisitos del arma y el resto donde más AR da cada punto. Puedes retocar con +/−.")}</p>
      </div>
      <div class="pane frame"><h3>${T("Armadura y talismanes")}</h3>
        <div class="bgear">${armorSel}</div><div class="bgear">${talSel}</div>
        <div style="display:flex;gap:8px;margin:6px 0"><button class="btn" id="bWear">${T("Usar lo que llevas puesto")}</button></div>
        ${armorOut}
        <p class="help">${T("De los talismanes y la armadura solo cuentan aquí el peso, la poise, la absorción, las resistencias, los atributos que suben y la carga máxima (Arsenal Charm, Erdtree's Favor…); el resto de efectos aún no. Lo que suben a los atributos ya está en el AR del plan.")}</p></div>
      <div class="pane frame"><h3>${T("Afinidades con tus atributos del plan")}</h3><div class="list">${affRows}</div></div>
      <div class="pane frame"><h3>${T("Qué te falta")}</h3><div class="need">${miss.length ? miss.join("") : `<div class="yes"><span>${T("✓ Tienes todo lo necesario")}</span><span></span></div>`}</div>
        ${whet ? `<p class="help">${T("Para cambiar la afinidad también necesitas una ceniza de guerra que la admita.")}</p>` : ""}</div>
      ${rkPane(c, own)}`;
    BLD.msg = null;
  }
  // ---- weapon ranking (Build tab): every weapon and affinity by AR with the character's current effective stats --------
  // st.rk = { lvl: "best" | "max", all (every affinity as its own row), twoHand, unmet (include unusable), own, dlc, type, q }
  const RK_SKIP = new Set(["Glintstone Staffs", "Sacred Seals"]); // catalysts: their AR says nothing useful
  const RK_WEAPONS = ALL_WEAPONS.filter(w => w.sub && !RK_SKIP.has(w.sub)); // no subtype: Unarmed and the throwables (pots, Throwing Dagger)
  const RK_REQ = { str: "strength", dex: "dexterity", int: "intelligence", fai: "faith", arc: "arcane" };
  const rkState = st => (st.rk = Object.assign({ lvl: "best", all: false, twoHand: false, unmet: false, own: false, dlc: true, type: "", q: "" }, st.rk || {}));
  // the regular (+25 scale) level of the character's most upgraded weapon; somber ones count by their stone tier (+10 → +25)
  const rkBest = own => { let m = 0; for (const [b, it] of own) { const e = DB.items[b]; m = Math.max(m, e && (e.u || 25) <= 10 ? Build.regularLevel(it.level | 0) : it.level | 0); } return m; };
  function rkData(c, own) {
    const rk = rkState(BLD.st), level = rk.lvl === "max" ? 25 : rkBest(own), stats = effStats(c);
    const key = JSON.stringify([Marks.charKey(c), level, rk.twoHand, stats]);
    if (BLD.rkKey !== key) { BLD.rkKey = key; BLD.rkRows = Build.rank(AR, RK_WEAPONS.map(w => Object.assign({}, w, { owned: own.has(w.id) })), { stats, level, twoHand: rk.twoHand }); }
    return { level, stats, rows: BLD.rkRows };
  }
  // "faltan 4 FUE": points to add to each stat below the requirement (two-handing counts strength × 1.5, as in the game)
  function rkShort(id, lv, stats, twoHand) {
    const rq = AR.weaponReq(id, lv, null); if (!rq) return [];
    return Object.entries(rq.req).filter(([, n]) => n).map(([k, n]) => { const have = stats[RK_REQ[k]] | 0, need = twoHand && k === "str" ? Math.ceil(n / 1.5) : n; return need > have ? T("faltan {0} {1}", need - have, T(AR_S[k])) : null; }).filter(Boolean);
  }
  function rkRow(w, a, stats, rk, sub) {
    const r = a.r, short = r.unmet.length ? rkShort(a.id, w.lv, stats, rk.twoHand) : [];
    const sc = Object.entries(r.scaling).filter(([, l]) => l !== "-").map(([k, l]) => `${T(AR_S[k])} ${l}`).join(" · ");
    const tags = (sub ? "" : (w.owned ? `<span class="tag max">${T("la tienes")}</span>` : "") + (w.dlc ? `<span class="tag dlc">DLC</span>` : "")) + short.map(x => `<span class="tag nope">${esc(x)}</span>`).join("")
      + (!sub && !rk.all && w.affs.length > 1 ? `<button class="tag rkx" data-rk-x="${w.base}" aria-expanded="${BLD.rkOpen && BLD.rkOpen.has(w.base) ? "true" : "false"}">${BLD.rkOpen && BLD.rkOpen.has(w.base) ? "▾" : "▸"} ${T("{0} afinidades", w.affs.length)}</button>` : "");
    const name = sub ? `<span style="padding-left:38px">${esc(a.name)}</span>` : `${ic({ id: w.base, name: w.name, display: w.name, kind: "weapon" })}<span>${esc(w.name)} <small class="help">${a.i ? esc(a.name) + " " : ""}+${w.lv}${w.sub ? " · " + esc(subEs(w.sub)) : ""}</small></span>`;
    return `<div class="row click rk${r.unmet.length ? " rkno" : ""}${sub ? " rksub" : ""}" data-rk="${w.base}:${a.i}:${w.lv}" role="button" tabindex="0"><div class="n">${name}</div><div class="q"><b>${r.total}</b></div>
      <div class="m small"><span>${r.types.map(t => `${T(AR_T[t.k])} ${t.total}`).join(" · ")}</span>${sc ? ` <span class="muted">· ${sc}</span>` : ""}</div>${tags ? `<div class="m tags">${tags}</div>` : ""}</div>`;
  }
  function rkList(c) {
    const own = bldOwned(c), rk = rkState(BLD.st), { stats, rows } = rkData(c, own), q = (rk.q || "").trim().toLowerCase();
    let xs = rows.filter(w => (!rk.own || w.owned) && (rk.dlc || !w.dlc) && (!rk.type || w.sub === rk.type) && (!q || w.name.toLowerCase().includes(q) || subEs(w.sub || "").toLowerCase().includes(q)));
    let items = rk.all ? xs.flatMap(w => w.affs.map(a => ({ w, a }))).sort((x, y) => (x.a.r.unmet.length ? 1 : 0) - (y.a.r.unmet.length ? 1 : 0) || y.a.r.total - x.a.r.total) : xs.map(w => ({ w, a: w.best }));
    if (!rk.unmet) items = items.filter(x => !x.a.r.unmet.length);
    const n = BLD.rkN || 50, shown = items.slice(0, n);
    const html = shown.map(({ w, a }, i) => rkRow(w, a, stats, rk, false).replace('<div class="n">', `<div class="n"><span class="help" style="min-width:2em;text-align:right">${i + 1}</span>`)
      + (!rk.all && BLD.rkOpen && BLD.rkOpen.has(w.base) ? w.affs.filter(x => x !== a && (rk.unmet || !x.r.unmet.length)).map(x => rkRow(w, x, stats, rk, true)).join("") : "")).join("");
    return (html || `<p class="help">${T("Ninguna arma cumple estos filtros.")}</p>`) + (items.length > n ? `<button class="btn" id="rkMore" style="margin-top:8px">${T("Mostrar más ({0} de {1})", n, items.length)}</button>` : "");
  }
  function rkPane(c, own) {
    const rk = rkState(BLD.st), best = rkBest(own);
    const types = [...new Set(RK_WEAPONS.map(w => w.sub).filter(Boolean))].sort((a, b) => subEs(a).localeCompare(subEs(b)));
    const chk = (k, lbl) => `<label class="help b2h"><input type="checkbox" data-rk-opt="${k}"${rk[k] ? " checked" : ""}> ${lbl}</label>`;
    return `<div class="pane frame" id="bRank"><h3>${T("Ranking de armas")}</h3>
        <div class="bsel"><input id="rkQ" type="search" placeholder="${T("Buscar arma o tipo…")}" value="${esc(rk.q || "")}" aria-label="${T("Buscar arma o tipo…")}">
          <select id="rkType" aria-label="${T("Tipo de arma")}"><option value="">${T("Todos los tipos")}</option>${types.map(t => `<option value="${esc(t)}"${t === rk.type ? " selected" : ""}>${esc(subEs(t))}</option>`).join("")}</select></div>
        <div class="bsel"><select id="rkLvl" aria-label="${T("Nivel de mejora")}"><option value="best"${rk.lvl === "best" ? " selected" : ""}>${T("Como tu arma más mejorada (+{0} / +{1})", best, Build.somberLevel(best))}</option><option value="max"${rk.lvl === "max" ? " selected" : ""}>${T("Máximo (+25 / +10)")}</option></select></div>
        <div class="bsel" style="flex-wrap:wrap">${chk("twoHand", T("a dos manos"))}${chk("all", T("todas las afinidades como filas"))}${chk("unmet", T("incluir las que no puedo usar"))}${chk("own", T("solo las que tengo"))}${chk("dlc", T("con DLC"))}</div>
        <div class="list" id="rkList">${rkList(c)}</div>
        <p class="help">${T("AR con tus atributos actuales, contando los talismanes y la armadura que llevas. Toca un arma para cargarla en el planificador de arriba. No incluye la acumulación de estados (sangrado, veneno, congelación…), el daño de las habilidades ni los buffs.")}</p></div>`;
  }
  document.addEventListener("input", e => {
    if (!CUR || !BLD.st || e.target.id !== "rkQ") return; rkState(BLD.st).q = e.target.value; BLD.rkN = 50; bldSave(); $("#rkList").innerHTML = rkList(CUR);
  });
  document.addEventListener("keydown", e => { // rows are role=button: Enter/Space loads them too
    if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches("#bRank [data-rk]")) { e.preventDefault(); e.target.click(); }
  });
  document.addEventListener("change", e => {
    if (!CUR || !BLD.st || !e.target.closest("#build")) return; const st = BLD.st, t = e.target;
    if (t.closest("#bRank")) { // ranking options: only the list changes
      const rk = rkState(st);
      if (t.dataset.rkOpt) rk[t.dataset.rkOpt] = t.checked; else if (t.id === "rkType") rk.type = t.value; else if (t.id === "rkLvl") rk.lvl = t.value; else return;
      BLD.rkN = 50; bldSave(); renderBuild(CUR); return;
    }
    if (t.id === "bWeapon") { const b = +t.value, mine = bldOwned(CUR).get(b); st.base = b; st.aff = mine ? Math.floor((mine.id % 10000) / 100) : 0; st.level = mine ? mine.level | 0 : (DB.items[b].u || 25); }
    else if (t.id === "bAff") st.aff = +t.value;
    else if (t.id === "bLvl") st.level = +t.value || 0;
    else if (t.id === "b2h") st.twoHand = t.checked;
    else if (t.dataset.bGear) { st.gear = st.gear || {}; st.gear[t.dataset.bGear] = +t.value; }
    else if (t.dataset.bTal) { if (!st.tal) st.tal = bldGear(CUR, st).talismans.map(x => x ? x.id : 0); st.tal[+t.dataset.bTal] = +t.value; }
    else if (t.id === "bPts") { st.points = Math.max(0, +t.value | 0); bldSave(); return; }
    else if (t.id === "bVig") { st.minVigor = Math.max(1, Math.min(99, +t.value | 0)); bldSave(); return; }
    else return;
    bldSave(); renderBuild(CUR);
  });
  document.addEventListener("click", e => {
    if (!CUR || !BLD.st || !e.target.closest("#build")) return; const st = BLD.st;
    const x = e.target.closest("[data-rk-x]"); if (x) { const b = +x.dataset.rkX; BLD.rkOpen = BLD.rkOpen || new Set(); BLD.rkOpen.has(b) ? BLD.rkOpen.delete(b) : BLD.rkOpen.add(b); $("#rkList").innerHTML = rkList(CUR); return; }
    if (e.target.id === "rkMore") { BLD.rkN = (BLD.rkN || 50) + 50; $("#rkList").innerHTML = rkList(CUR); return; }
    const rr = e.target.closest("[data-rk]"); if (rr) { // load the ranked weapon into the planner
      const [b, i, lv] = rr.dataset.rk.split(":").map(Number); st.base = b; st.aff = i; st.level = lv; st.twoHand = !!rkState(st).twoHand;
      bldSave(); renderBuild(CUR); $("#build").scrollIntoView({ behavior: "smooth", block: "start" }); return;
    }
    const b = e.target.closest("[data-b-stat]"); if (b) { const k = b.dataset.bStat; st.add[k] = Math.max(0, (st.add[k] || 0) + +b.dataset.d); if (!st.add[k]) delete st.add[k]; bldSave(); renderBuild(CUR); return; }
    const a = e.target.closest("[data-b-aff]"); if (a) { st.aff = +a.dataset.bAff; bldSave(); renderBuild(CUR); return; }
    if (e.target.id === "bReset") { st.add = {}; bldSave(); renderBuild(CUR); return; }
    if (e.target.id === "bWear") { st.gear = null; st.tal = null; bldSave(); renderBuild(CUR); return; }
    if (e.target.id === "bOpt") {
      const c = CUR, bonus = bldBonus(bldChar(c, Object.assign({}, st, { add: {} })));
      const pts = st.points == null ? +$("#bPts").value : st.points, vig = st.minVigor == null ? c.stats.vigor : st.minVigor;
      const r = Build.optimize(AR, { id: st.base + 100 * st.aff, level: st.level, base: c.stats, bonus, points: pts, minVigor: vig, twoHand: st.twoHand });
      if (!r) return; st.add = r.add;
      BLD.msg = (r.met ? "" : T("Con {0} niveles no llegas a los requisitos. ", pts)) + (r.left ? (r.left === 1 ? T("Sobra 1 nivel que ya no sube el AR: ponlo en Vigor, Resistencia o Mente.") : T("Sobran {0} niveles que ya no suben el AR: ponlos en Vigor, Resistencia o Mente.", r.left)) : T("Reparto hecho: {0} niveles.", r.spent));
      bldSave(); renderBuild(c);
    }
  });

  // ---- forge ----------------------------------------------------------------
  function renderForge(c) {
    const sc = stoneCounts(c);
    const tile = (n, lbl) => `<div class="${sc[n] ? "" : "zero"}" title="${esc(n)}"><b>${sc[n] || 0}</b><span>${lbl}</span></div>`;
    $("#stonesN").innerHTML = [1,2,3,4,5,6,7,8].map(n => tile("Smithing Stone [" + n + "]", "[" + n + "]")).join("") + tile("Ancient Dragon Smithing Stone", T("Dragón"));
    $("#stonesS").innerHTML = [1,2,3,4,5,6,7,8,9].map(n => tile("Somber Smithing Stone [" + n + "]", "[" + n + "]")).join("") + tile("Somber Ancient Dragon Smithing Stone", T("Dragón"));
    const weapons = c.all.filter(i => i.kind === "weapon" && i.maxLevel > 0 && !["arrows_and_bolts"].includes(i.cat));
    weapons.sort((a, b) => (a.level >= a.maxLevel) - (b.level >= b.maxLevel) || b.level - a.level || a.name.localeCompare(b.name));
    const sel = $("#planWeapon");
    sel.innerHTML = weapons.map((w, i) => `<option value="${i}">${esc(w.display)} ${T("(máx +{0})", w.maxLevel)}</option>`).join("");
    sel.onchange = planUpdate;
    $("#planTo").oninput = () => planUpdate("typing"); $("#planTo").onchange = planUpdate;
    sel.selectedIndex = Math.max(0, weapons.findIndex(w => w.level > 0 && w.level < w.maxLevel));
    c.weapons = weapons; planUpdate(true);
    if (self.AR && !AR.ready && !AR.asked) { AR.asked = true; AR.load().then(ok => { if (ok && CUR) planUpdate(); }); } // game numbers (gamedata/ar.json): optional
    renderSpirits(c);
    // name + level bar on the first line; usability / ash of war tags below, so long names don't get squeezed
    const wrow = w => { const tags = useTag(canUse(c, w)) + (w.level >= w.maxLevel ? `<span class="tag max">${T("máx")}</span>` : "") + (w.aow ? `<span class="tag">${esc(w.aow)}</span>` : "");
      return `<div class="row click${w.stored ? " stored" : ""}" data-w="${weapons.indexOf(w)}" role="button" tabindex="0"><div class="n">${ic(w)}${link(w, esc(w.display))}</div><div class="q lvq"><span class="lvlbar"><b style="width:${100 * w.level / w.maxLevel}%"></b></span>+${w.level} / ${w.maxLevel}</div>${tags ? `<div class="m tags">${tags}</div>` : ""}</div>`; };
    const pending = weapons.filter(w => w.level > 0 && w.level < w.maxLevel), maxed = weapons.filter(w => w.level >= w.maxLevel);
    $("#upgradeable").innerHTML = (pending.map(wrow).join("") || `<p class="help">${T("Ninguna arma a medias: todo lo que has tocado está al máximo.")}</p>`) + (maxed.length ? `<details><summary>${T("{0} armas al máximo", maxed.length)}</summary><div class="list">${maxed.map(wrow).join("")}</div></details>` : "");
  }

  function markBtn(k, id) { const on = CUR && Marks.has(Marks.charKey(CUR), k, id); return `<button class="btn mk" data-mark="${k}|${id}" aria-pressed="${!!on}" title="${T("Marcar a mano")}">${on ? T("✓ marcado") : T("marcar")}</button>`; }
  function markName(e) { if (e.k === "boss") { const b = FLAGS.bosses.find(x => String(x.id) === e.id); return b ? b.label || b.name : e.id; } if (e.k === "grace") { const g = FLAGS.graces.find(x => String(x.id) === e.id); return g ? g.name : e.id; } if (e.k === "item") { const it = DB.items[e.id]; return it ? it.n : e.id; }
    if (e.k === "bless") for (const [id, xs] of Object.entries(Object.assign({}, FLAGS.blessings, FLAGS.flask))) { const b = xs.find(x => String(x[0]) === e.id); if (b) return `${(DB.items[id] || {}).n || id} · ${b[2]}`; } return e.id; }
  document.addEventListener("click", e => { const b = e.target.closest("[data-mark]"); if (b && CUR) { const [k, id] = b.dataset.mark.split("|"); const on = Marks.toggle(Marks.charKey(CUR), k, id); cloudMark(Marks.charKey(CUR), k, id, on); renderProgress(CUR); return; }
    const u = e.target.closest("[data-unmark]"); if (u && CUR) { const [k, id] = u.dataset.unmark.split("|"); Marks.set(Marks.charKey(CUR), k, id, false); cloudMark(Marks.charKey(CUR), k, id, false); renderProgress(CUR); return; }
    if (e.target.id === "marksExport") { const txt = Marks.export(); navigator.clipboard.writeText(txt).then(() => { e.target.textContent = T("Copiado"); setTimeout(() => e.target.textContent = T("Exportar"), 1500); }).catch(() => { prompt(T("Copia este JSON:"), txt); }); } });
  document.addEventListener("change", async e => { if (e.target.id === "marksImport" && e.target.files[0]) { try { Marks.import(await e.target.files[0].text()); if (CUR) renderProgress(CUR); } catch (err) { alert(T("JSON no válido")); } } });
  // Steam achievements (account-wide, GET /api/achievements, never stored) + our links to bosses (data/achievements.json)
  const ACH = { res: null, links: null, busy: false };
  function loadAch() {
    if (ACH.busy || ACH.res || !Cloud.user()) return; ACH.busy = true;
    Promise.all([Cloud.achievements().catch(() => null), fetch("data/achievements.json").then(r => r.ok ? r.json() : null).catch(() => null)])
      .then(([r, l]) => { ACH.res = r || { state: "error" }; ACH.links = l || {}; if (CUR) renderProgress(CUR); });
  }
  function achPane(c, bossDone) {
    if (!Cloud.user()) return `<div class="pane frame coll ach"><h3>${T("Logros de Steam")}</h3><p class="help">${T("Entra con Steam (botón de cuenta arriba) para ver tus logros y cuáles te faltan.")}</p></div>`;
    loadAch(); const r = ACH.res;
    if (!r) return `<div class="pane frame coll ach"><h3>${T("Logros de Steam")}</h3><p class="help">${T("Cargando tus logros de Steam…")}</p></div>`;
    if (r.state !== "ok") { const why = { private: T("Steam no los muestra: los detalles de juego de tu perfil son privados. En Steam → Perfil → Editar perfil → Privacidad, pon \"Detalles de juego\" en Público y recarga."), nostats: T("Steam no tiene logros de Elden Ring para esta cuenta."), unavailable: T("La consulta de logros no está disponible ahora mismo.") }[r.state] || T("Steam no respondió; prueba más tarde.");
      return `<div class="pane frame coll ach"><h3>${T("Logros de Steam")}</h3><p class="help">${why}</p></div>`; }
    const L = ACH.links || {}, BL = L.bosses || {}, CL = L.collection || {};
    const bossById = new Map(FLAGS.bosses.map(b => [b.id, b]));
    const extra = a => { const ids = BL[a.name_en]; if (ids) { const bs = ids.map(id => bossById.get(id)).filter(Boolean); if (!bs.length) return "";
        const did = bs.some(bossDone);
        return `<div class="m">${did ? T("Este personaje ya lo ha vencido, pero Steam no tiene el logro (¿lo venciste sin conexión a Steam?).") : T("Pendiente también en este personaje")} · <a href="map.html#focus=${encodeURIComponent(bs[0].name)}">${T("Ver en el mapa")}</a></div>`; }
      const grp = CL[a.name_en]; return grp ? `<div class="m"><button class="btn" data-coll="${esc(grp)}">${T("Ver los que faltan en Inventario")}</button></div>` : ""; };
    const when = a => a.at ? new Date(a.at).toLocaleDateString(I18N.lang === "en" ? "en-GB" : "es-ES") : "";
    const rate = a => a.global != null ? ` <small class="muted" title="${T("Jugadores de Steam que lo tienen")}">${a.global}%</small>` : "";
    const row = a => `<div class="row${a.done ? " done" : ""}"><div class="n">${esc(a.name)}${rate(a)}</div><div class="q">${a.done ? "✓ " + when(a) : "○"}</div>${a.desc ? `<div class="m">${esc(a.desc)}</div>` : ""}${a.done ? "" : extra(a)}</div>`;
    const todo = r.list.filter(a => !a.done).sort((a, b) => (b.global || 0) - (a.global || 0)), shown = todo.filter(a => !a.hidden), hid = todo.filter(a => a.hidden), got = r.list.filter(a => a.done).sort((a, b) => (b.at || "").localeCompare(a.at || ""));
    return `<div class="pane frame coll ach"><h3>${T("Logros de Steam")}</h3><div class="bars"><div class="bar"><span>${T("Desbloqueados")}</span><i><b style="width:${r.pct}%;background:${r.pct >= 100 ? "var(--gold)" : "var(--gold-dim, #8a7a3a)"}"></b></i><span class="num">${r.done} / ${r.total} · ${r.pct}%</span></div></div>
      <p class="help">${T("De tu cuenta de Steam (todas tus partidas), no solo de este personaje. Los pendientes van de más a menos comunes.")}</p>
      ${todo.length ? "" : `<p class="help">${T("¡Todos! Platino.")}</p>`}<div class="list">${shown.map(row).join("")}</div>
      ${hid.length ? `<details class="qgrp"><summary>${T("{0} logros ocultos pendientes (contienen spoilers)", hid.length)}</summary><div class="list">${hid.map(row).join("")}</div></details>` : ""}
      ${got.length ? `<details class="qgrp"><summary>${T("Desbloqueados")} <span class="muted">${got.length}</span></summary><div class="list">${got.map(row).join("")}</div></details>` : ""}</div>`;
  }
  // overall completion of this character: every category weighs the same (so ~1,500 catalogue items do not drown 40 quests)
  function completionPane(parts) {
    const ok = parts.filter(p => p.total > 0), pct = ok.length ? Math.round(ok.reduce((s, p) => s + p.done / p.total, 0) / ok.length * 1000) / 10 : 0;
    const bar = p => { const q = Math.round(100 * p.done / p.total); return `<div class="bar"><span>${p.label}</span><i><b style="width:${q}%;background:${q >= 100 ? "var(--gold)" : "var(--gold-dim, #8a7a3a)"}"></b></i><span class="num">${p.done} / ${p.total} · ${q}%</span></div>`; };
    return `<div class="pane frame coll compl"><h3>${T("Completado")} <b class="big">${pct}%</b></h3><div class="bars">${ok.map(bar).join("")}</div><p class="help">${T("Media de las categorías, todas con el mismo peso. Cuenta lo que dice el save más lo que has marcado a mano.")}</p></div>`;
  }
  // spoiler-free mode (src/spoilers.js): positions of graces and bosses for the fog of war, loaded the first time the mode is on
  // (until they arrive every pending entry counts as hidden; the tab renders again when they do)
  let SPOS = null, SPOS_P = null;
  function spoilFog(c) {
    if (!self.Spoilers || !Spoilers.on() || !c || !c.progress) return null;
    if (!SPOS && !SPOS_P) SPOS_P = Promise.all(["/gamedata/graces_pos.json", "/gamedata/bosses_pos.json"].map(u => fetch(u).then(r => r.ok ? r.json() : null).catch(() => null)))
      .then(([g, b]) => { SPOS = { graces: (g && g.graces) || [], bosses: (b && b.bosses) || [] }; if (CUR) renderProgress(CUR); });
    const f = Spoilers.fog(c, SPOS || {}), gpos = new Map(((SPOS && SPOS.graces) || []).map(g => [g.flag, g])), bpos = new Map(((SPOS && SPOS.bosses) || []).map(b => [b.flag, b]));
    // regions the save has been to: the fallback for a grace or boss with no position in the game data
    const gv = new Set(c.progress.graces), bd = new Set(c.progress.bosses), regs = new Set(FLAGS.graces.filter(g => gv.has(g.id)).map(g => g.region).concat(FLAGS.bosses.filter(b => bd.has(b.id)).map(b => b.region)));
    const itemPos = new Map(); for (const pk of PICKUPS && PICKUPS.pickups || []) for (const x of pk.items || []) (itemPos.get(x.id) || itemPos.set(x.id, []).get(x.id)).push(pk);
    const at = (p, region) => p ? f.seen(p.x, p.y, p.layer) : regs.has(region);
    return { grace: g => at(gpos.get(g.id), g.region), boss: b => at(bpos.get(b.id), b.region), item: id => (itemPos.get(id) || []).some(pk => f.seen(pk.x, pk.y, pk.layer)) };
  }
  if (self.Spoilers) Spoilers.onChange(() => { if (CUR) renderProgress(CUR); });
  // progress tab: tiles → tappable lists (pending / done / all) with a link to the map pre-filtered (row names: mapHref below)
  // (spoiler-free mode: pending entries outside the fog are left out of the list and counted in a "🔒 N hidden" line; PL.reveal
  // holds the lists the user chose to show anyway, for this visit only)
  const PL = { view: null, state: "todo", q: "", reveal: new Set() };
  // a row's name opens the map on it (popup there links to the wiki): graces and bosses by name, unique items at their
  // game-extracted spot; an item with no spot keeps the direct wiki link
  let PICK_IDS = null;
  const mapHref = (k, x) => { if (k === "grace" || k === "boss") return "map.html#focus=" + encodeURIComponent(x.label || x.name);
    if (k !== "item") return null; if (!PICK_IDS) PICK_IDS = new Set(((PICKUPS && PICKUPS.pickups) || []).flatMap(pk => (pk.items || []).map(i => i.id)));
    return PICK_IDS.has(x.id) ? "map.html#item=" + x.id : null; };
  // DLC blessings: every Scadutree Fragment / Revered Spirit Ash source (FLAGS.blessings: [flag, count, nearest grace, how], from
  // tools/game/blessings_from_lots.py); picked up = its flag in progress.bless (sheets read before tl-v192 have none: "?").
  // A row opens the map on the spot (map.html#bless=<flag>, gamedata/blessings_pos.json); counts add up the items (some give 2).
  // Golden Seeds / Sacred Tears (tl-v249) use the same rows: FLAGS.flask, progress.flask, map.html#bless=<flag> (marks kind "bless").
  const FRAG = 1075751824, ASH = 1075751924, SEED = 1073751834, TEAR = 1073751844, GRACE_BY_NAME = new Map(FLAGS.graces.map(g => [g.name, g]));
  function blessSet(c, id, name, key, manual, fog) {
    const flask = id === SEED || id === TEAR, P = flask ? c.progress.flask : c.progress.bless;
    const got = new Set(P || []), known = Array.isArray(P);
    const items = (((flask ? FLAGS.flask : FLAGS.blessings) || {})[id] || []).map(([f, n, near, how, es, en, ok]) => ({ id: f, n, near, how, txt: I18N.lang === "en" ? en : es, ok: ok !== 0, name: near + " " + (es || ""), item: id }));
    const lvl = id === FRAG ? c.scadutree : id === ASH ? c.revered : undefined, inv = c.all.filter(i => i.id === id).reduce((a, i) => a + (i.qty || 1), 0);
    return { title: name + "s", items, k: "bless", sum: true, known, got, map: "l=bless&b=" + key, done: x => got.has(x.id) || manual.has("bless:" + x.id),
      group: x => ((GRACE_BY_NAME.get(x.near) || {}).region || T("Otros")).replace(/^Shadow of the Erdtree( \(DLC\))? — /, ""),
      seen: fog && (x => { const g = GRACE_BY_NAME.get(x.near); return g ? fog.grace(g) : false; }),
      help: (known ? "" : T("Vuelve a abrir el .sl2 (o deja que el companion lo suba) para saber cuáles has cogido.") + " ")
        + T("Cada fila es un sitio donde hay uno (×2 si da dos); toca el título para verlo en el mapa.")
        + (lvl !== undefined ? " " + T("Bendición actual: {0}/{1}.", lvl, id === FRAG ? 20 : 10) : "")
        + (id === SEED ? " " + T("Con 30 semillas tienes las 14 cargas; el resto sobra.") : id === TEAR ? " " + T("Con las 12 lágrimas el frasco llega a +12.") : "") + (inv ? " " + T("Tienes {0} sin usar: se aplican en una gracia.", inv) : "") };
  }
  const HOW = { sapling: "Retoño dorado", npc: "Te lo da un PNJ", cross: "Cruz de Miquella", statue: "Estatua", altar: "Altar", corpse: "Cadáver", chalice: "Scadutree Chalice", chest: "Cofre", ground: "En el suelo", drop: "Lo suelta un enemigo", boss: "Al vencer al jefe" };
  // a video search for the spot (item + nearest grace): the quickest way to see a tricky one
  const blessVideo = x => "https://www.youtube.com/results?search_query=" + encodeURIComponent(`Elden Ring ${(DB.items[x.item] || {}).n || ""} ${x.near || ""}`);
  function blessRow(S, x) {
    const done = !!S.done(x), fromSave = S.got.has(x.id);
    return `<div class="row${done ? " done" : ""}"><div class="n"><a class="wl" href="map.html#bless=${x.id}" title="${T("Ver en el mapa")}">${T(HOW[x.how] || "En el suelo")}${x.n > 1 ? " ×" + x.n : ""} · ${x.near ? T("cerca de {0}", esc(x.near)) : ""}</a></div><div class="q">${done ? (fromSave ? "✓" : T("✓ a mano")) : markBtn("bless", x.id)}</div>${x.txt ? `<div class="m">${esc(x.txt)}${x.ok ? "" : ` <span class="help">${T("(por confirmar)")}</span>`}</div>` : ""}<div class="m"><a href="map.html#bless=${x.id}">${T("Ver en el mapa")}</a> · <a href="${blessVideo(x)}" target="_blank" rel="noopener">${T("Buscar vídeo")}</a></div></div>`;
  }
  function renderProgress(c) {
    const el = $("#progress"); if (!c.progress) { el.innerHTML = `<p class="muted small">${T("Sin datos de progreso (vuelve a abrir el .sl2).")}</p>`; return; }
    const CK = Marks.charKey(c), manual = Marks.load(CK);
    const gv = new Set(c.progress.graces), bd = new Set(c.progress.bosses);
    const graceDone = g => gv.has(g.id) || manual.has("grace:" + g.id), bossDone = b => bd.has(b.id) || manual.has("boss:" + b.id);
    const main = FLAGS.bosses.filter(b => b.type === "main"), field = FLAGS.bosses.filter(b => b.type !== "main"), rem = FLAGS.bosses.filter(b => b.rem);
    const picked = new Set((c.progress.picked || []).concat(c.progress.bought || [])), have = new Set(c.all.map(i => i.id).concat([...spentFor(c).keys()])); // spent: used up or handed over, obtained
    const fog = spoilFog(c);
    const world = Object.keys(FLAGS.pickups || {}).map(Number).map(id => ({ id, e: DB.items[id] })).filter(x => x.e).sort((a, b) => (a.e.c || "").localeCompare(b.e.c || "") || a.e.n.localeCompare(b.e.n));
    const worldDone = x => picked.has(x.id) || have.has(x.id) || manual.has("item:" + x.id);
    const SETS = {
      graces: { title: T("Gracias"), items: FLAGS.graces, done: graceDone, group: g => g.region, k: "grace", map: "l=grace", seen: fog && fog.grace },
      main: { title: T("Jefes principales"), items: main, done: bossDone, group: b => b.region, k: "boss", map: "l=boss&t=main", seen: fog && fog.boss, help: T("Jefes de mazmorras legado y de historia.") },
      field: { title: T("Jefes de campo y mazmorras"), items: field, done: bossDone, group: b => b.region, k: "boss", map: "l=boss&t=field", seen: fog && fog.boss, help: T("Según el save; si uno está mal (opcional ya vencido que el juego no marca), márcalo a mano.") },
      rem: { title: T("Remembranzas"), items: rem, done: bossDone, group: b => b.region, k: "boss", map: "l=boss&t=rem", seen: fog && fog.boss, help: T("Jefes que dejan una remembranza al morir.") },
      world: { title: T("Objetos únicos del mundo"), items: world, done: worldDone, group: x => CAT_ES[x.e.c] || x.e.c || T("Otros"), k: "item", map: "l=miss", seen: fog && (x => fog.item(x.id)), help: T("Notas, mapas, cartas, lágrimas, recetarios, llaves… que existen una sola vez y aún no has cogido.") },
      frag: blessSet(c, FRAG, "Scadutree Fragment", "frag", manual, fog), ash: blessSet(c, ASH, "Revered Spirit Ash", "ash", manual, fog),
      seed: blessSet(c, SEED, "Golden Seed", "seed", manual, fog), tear: blessSet(c, TEAR, "Sacred Tear", "tear", manual, fog),
    };
    const cnt = key => { const S = SETS[key]; if (S.sum) return S.known ? `${S.items.filter(S.done).reduce((a, x) => a + x.n, 0)} / ${S.items.reduce((a, x) => a + x.n, 0)}` : `? / ${S.items.reduce((a, x) => a + x.n, 0)}`;
      const d = S.items.filter(S.done).length; return `${d} / ${S.items.length}`; };
    const tile = (key, label) => `<button class="tile${PL.view === key ? " on" : ""}" data-pl="${key}"><b>${cnt(key)}</b><span>${label}</span></button>`;
    let panel = "";
    if (PL.view && SETS[PL.view]) {
      const S = SETS[PL.view], qm = I18N.matcher(PL.q);
      const nameOf = x => x.name || (x.e && x.e.n) || "";
      const rows0 = S.items.filter(x => (PL.state === "all" || (PL.state === "done") === !!S.done(x)) && qm(nameOf(x), S.group(x), x.near || ""));
      const hide = S.seen && !PL.reveal.has(PL.view) ? x => !S.done(x) && !S.seen(x) : null, rows = hide ? rows0.filter(x => !hide(x)) : rows0, nHidden = rows0.length - rows.length;
      const groups = new Map(); for (const x of rows) { const g = S.group(x); (groups.get(g) || groups.set(g, []).get(g)).push(x); }
      const row = x => { if (S.k === "bless") return blessRow(S, x);
        const done = !!S.done(x), nm = nameOf(x), fromSave = S.k === "boss" ? bd.has(x.id) : S.k === "grace" ? gv.has(x.id) : picked.has(x.id) || have.has(x.id);
        const it = S.k === "item" ? { id: x.id, name: x.e.n, kind: x.e.k } : { name: nm, kind: S.k };
        return `<div class="row${done ? " done" : ""}"><div class="n">${S.k === "item" ? ic(it) : ""}${mapHref(S.k, x) ? `<a class="wl" href="${mapHref(S.k, x)}" title="${T("Ver en el mapa")}">${esc(nm)}</a>` : link(it, esc(nm))}${x.rem ? `<span class="tag">${T("remembranza")}</span>` : ""}${x.night ? `<span class="tag">${T("solo de noche")}</span>` : ""}${x.near ? ` <small class="muted">· ${T("cerca de {0}", esc(x.near))}</small>` : ""}</div><div class="q">${done ? (fromSave ? "✓" : T("✓ a mano")) : markBtn(S.k, x.id)}</div>${S.k === "item" && x.e.loc ? `<div class="m">${esc(I18N.loc(x.e.loc))}${x.e.locd ? ` <span class="help">${T("(borrador generado por IA, sin verificar)")}</span>` : ""}</div>` : ""}</div>`; };
      const seg = (v, l) => `<button class="cat" data-pls="${v}" aria-pressed="${PL.state === v}">${l}</button>`;
      panel = `<div class="pane frame plist"><div class="plh"><h3>${S.title} <span class="muted">${rows.length}</span></h3><a class="btn" href="map.html#${S.map}&s=${PL.state}${PL.q ? "&q=" + encodeURIComponent(PL.q) : ""}">${T("Ver en el mapa")}</a></div>
        ${S.help ? `<p class="help">${S.help}</p>` : ""}
        <div class="plf">${seg("todo", T("Pendientes"))}${seg("done", T("Hechos"))}${seg("all", T("Todos"))}<input id="plq" type="search" placeholder="${T("Filtrar…")}" value="${esc(PL.q)}" autocomplete="off"></div>
        ${nHidden ? `<p class="help spoil">🔒 ${T("{0} pendientes ocultos: están en zonas que tu partida aún no ha descubierto (modo sin spoilers).", nHidden)} <button class="btn" data-spoilshow="${PL.view}">${T("Mostrar")}</button></p>` : ""}
        <div class="list">${[...groups].map(([g, xs]) => `<div class="grp"><div class="gh">${esc(g)} <span class="muted">${xs.length}</span></div>${xs.map(row).join("")}</div>`).join("") || `<p class="help">${PL.state === "todo" ? (nHidden ? T("Nada pendiente a la vista.") : T("Nada pendiente.")) : T("Nada todavía.")}</p>`}</div></div>`;
    }
    // Collection: how much of each collectible category this character owns (the catalog behind "No tengo" in the inventory)
    const haveKeys = new Set(c.all.map(baseKey)), hasDLC = c.all.some(i => i.dlc && i.cat !== "info") || (c.progress.regions || []).some(k => (FLAGS.mapRegions[k] || {}).name === "Gravesite Plain"); // "About New Inventory Features" is given to everyone; Shadow Keep's map flag shows up on base-game saves
    const COLL = [["Armas", ["melee_armaments", "ranged_and_catalysts"], "Armas"], ["Escudos", ["shields"], "Armas"], ["Armaduras", ["head", "chest", "arms", "legs"], "Armadura"], ["Talismanes", ["talismans"], "Talismanes"],
      ["Cenizas de guerra", ["ashes_of_war"], "Cenizas"], ["Cenizas de espíritu", ["ashes"], "Cenizas"], ["Hechicerías", ["sorceries"], "Magia"], ["Encantamientos", ["incantations"], "Magia"]];
    const collRow = ([label, cats, grp]) => { const xs = CATALOG.filter(i => cats.includes(i.cat)), base = xs.filter(i => !i.dlc), dlc = xs.filter(i => i.dlc);
      const nb = base.filter(i => haveKeys.has(baseKey(i))).length, nd = dlc.filter(i => haveKeys.has(baseKey(i))).length; const pct = base.length ? Math.round(100 * nb / base.length) : 0;
      return `<div class="bar g" data-coll="${esc(grp)}" title="${T("Ver los que faltan en Inventario")}"><span>${T(label)}</span><i><b style="width:${pct}%;background:${pct >= 100 ? "var(--gold)" : "var(--gold-dim, #8a7a3a)"}"></b></i><span class="num">${nb} / ${base.length}${hasDLC && dlc.length ? ` <small class="muted">+ ${T("DLC")} ${nd} / ${dlc.length}</small>` : ""}</span></div>`; };
    const coll = `<div class="pane frame coll"><h3>${T("Colección")}</h3><div class="bars">${COLL.map(collRow).join("")}</div><p class="help">${T("Objetos únicos que existen en el juego y cuántos tiene este personaje (inventario y cofre, cualquier nivel de mejora). Toca una fila para ver los que faltan y dónde se consiguen.")}${hasDLC ? "" : " " + T("El DLC se cuenta aparte cuando la partida lo tiene.")}</p></div>`;
    const qs = QUESTS && c.quests ? (() => { const byId = new Map(QUESTS.quests.map(q => [q.id, q])); let d = 0, t = 0; for (const r of c.quests) { const q = byId.get(r.id); if (!q || (!hasDLC && q.dlc)) continue; const req = q.steps.filter(s => !s.opt); t += req.length; d += req.filter(s => r.done.includes(s.id) || (r.missed || []).includes(s.id)).length; } return { done: d, total: t }; })() : { done: 0, total: 0 };
    const collCats = COLL.flatMap(x => x[1]), collXs = CATALOG.filter(i => collCats.includes(i.cat) && (hasDLC || !i.dlc));
    const S2 = k => ({ done: SETS[k].items.filter(SETS[k].done).length, total: SETS[k].items.length });
    const parts = [{ label: T("Gracias"), ...S2("graces") }, { label: T("Jefes"), done: FLAGS.bosses.filter(bossDone).length, total: FLAGS.bosses.length }, { label: T("Objetos únicos"), ...S2("world") },
      { label: T("Zonas de mapa"), done: (c.progress.regions || []).length, total: Object.keys(FLAGS.mapRegions || {}).length }, { label: T("Misiones"), ...qs }, { label: T("Colección"), done: collXs.filter(i => haveKeys.has(baseKey(i))).length, total: collXs.length }];
    el.innerHTML = `<div id="diary"></div>${completionPane(parts)}<div class="kv tiles">${tile("graces", T("Gracias"))}${tile("main", T("Jefes principales"))}${tile("field", T("Jefes de campo"))}${tile("rem", T("Remembranzas"))}${tile("world", T("Objetos únicos"))}${tile("seed", "Golden Seeds")}${tile("tear", "Sacred Tears")}${hasDLC || (c.progress.bless || []).length ? tile("frag", "Scadutree Fragments") + tile("ash", "Revered Spirit Ashes") : ""}<div><b>${(c.progress.regions || []).length} / ${Object.keys(FLAGS.mapRegions || {}).length}</b><span>${T("Zonas de mapa")}</span></div></div>
      ${panel || `<p class="help">${T("Toca una casilla para ver la lista de pendientes y hechos.")}</p>`}
      ${questPane(c, hasDLC)}
      ${coll}
      ${achPane(c, bossDone)}
      <details><summary>${T("Marcas manuales ({0})", Marks.all(CK).length)}</summary><p class="help">${T("Lo que has marcado a mano para este personaje (lugares en el mapa, jefes, gracias, objetos). Se guarda en este navegador{0}. \"Exportar\" copia el JSON.", Cloud.user() ? T(" y en tu cuenta (sincronizado con Steam)") : T("; si entras con Steam (botón de cuenta arriba) se sincroniza entre dispositivos"))}</p><div class="list">${Marks.all(CK).map(e => `<div class="row"><div class="n">${esc(e.k)} · ${esc(markName(e))}</div><div class="q">${e.at} <button class="btn" data-unmark="${esc(e.k)}|${esc(e.id)}">${T("quitar")}</button></div></div>`).join("") || `<p class="help">${T("Ninguna todavía.")}</p>`}</div><div style="display:flex;gap:8px;margin-top:8px"><button class="btn" id="marksExport">${T("Exportar")}</button><label class="btn" for="marksImport">${T("Importar")}</label><input id="marksImport" type="file" accept=".json" hidden></div></details>`;
    renderDiary(c);
    const pq = $("#plq"); if (pq) pq.oninput = () => { PL.q = pq.value; const pos = pq.selectionStart; renderProgress(c); const n = $("#plq"); if (n) { n.focus(); n.setSelectionRange(pos, pos); } };
  }
  // NPC quests: built to hold every NPC without flooding the tab. "Right now" = the in-progress quests with a next step, most
  // urgent first (a choice that closes paths, then quests with a warning, then the ones closest to the end), at most 5; below,
  // one compact row per quest (tap to unfold the steps, which spoil the story), filtered by status / base-DLC / "has a choice";
  // completed and failed quests fold away in their own groups. The map has a "Misiones" layer with each next step.
  const QF = { st: "all", dlc: "all", choice: false, open: new Set() }, ITEM_ID = new Map(); // ITEM_ID: item name → catalogue id (quest rewards → guide)
  document.addEventListener("toggle", e => { const d = e.target; if (d.dataset && d.dataset.q) { if (d.open) QF.open.add(d.dataset.q); else QF.open.delete(d.dataset.q); } }, true);
  document.addEventListener("click", e => { const b = e.target.closest("[data-qf]"); if (!b || !CUR) return; const [k, v] = b.dataset.qf.split(":"); QF[k] = k === "choice" ? !QF.choice : v; renderProgress(CUR); });
  function questPane(c, hasDLC) { // hasDLC false: the Shadow of the Erdtree quests are left out (a base-game save cannot start them)
    if (!QUESTS || !c.quests || !c.quests.length) return "";
    const L = I18N.lang === "en" ? "en" : "es", byId = new Map(QUESTS.quests.map(q => [q.id, q]));
    const all = c.quests.map(r => ({ r, q: byId.get(r.id) })).filter(x => x.q && (hasDLC || !x.q.dlc)).map(x => Object.assign(x, { st: Quests.status(x.r), choice: x.q.steps.some(s => s.choice) }));
    const ICON = { on: "◐", new: "○", done: "✓", failed: "✕" }, LBL = { on: T("En curso"), new: T("Sin empezar"), done: T("Completada"), failed: T("Fallida") };
    const nextOf = ({ q, r }) => q.steps.find(s => s.id === r.next);
    const mapLink = s => s && s.at ? ` <a class="btn" href="map.html#focus=${encodeURIComponent(s.at)}">${T("Ver en el mapa")}</a>` : "";
    const bar = ({ q, r, st }) => { const req = q.steps.filter(s => !s.opt), nd = req.filter(s => r.done.includes(s.id) || (r.missed || []).includes(s.id)).length, pct = Math.round(100 * nd / (req.length || 1));
      return `<i><b style="width:${pct}%;background:${st === "done" ? "var(--gold)" : st === "failed" ? "var(--bad)" : "var(--gold-dim, #8a7a3a)"}"></b></i><span class="num">${nd} / ${req.length}</span>`; };
    const nextLine = x => { const nx = nextOf(x); return nx ? `<p class="help"><b>${T("Siguiente:")}</b> ${esc(nx.t[L])}${nx.h ? ` · ${esc(nx.h[L])}` : ""}${nx.choice ? ` <span class="tag">${T("elección")}</span>` : ""}${mapLink(nx)}</p>` : ""; };
    // failed quest: why, in red at the top of its body (the locks whose condition holds on the save; older results carry no `why`)
    const failLine = ({ q, r, st }) => { if (st !== "failed") return "";
      const ls = (q.locks || []).filter(l => (r.why || []).includes(l.id));
      const txt = ls.length ? ls.map(l => esc(l.t[L])).join(" ") : Array.isArray(r.why) ? T("El juego la da por cerrada (la misión terminó sin completarse).") : T("Vuelve a leer la partida para ver el motivo.");
      return `<p class="help qfail">✕ <b>${T("Motivo del fallo:")}</b> ${txt}</p>`; };
    const warnLine = ({ q, r }) => (q.warn ? `<p class="help">⚠ ${esc(q.warn[L])}</p>` : "") + (q.locks || []).filter(l => !(r.complete && l.kind === "lock") && !(r.failed && (r.why || []).includes(l.id))).map(l => `<p class="help">${l.kind === "lock" ? `⛔ <b>${T("Bloqueo:")}</b>` : `<b>${T("Depende de:")}</b>`} ${esc(l.t[L])}${l.status === "community" ? ` <small class="muted">${T("(según guías; sin confirmar en los datos del juego)")}</small>` : ""}</p>`).join("");
    const step = r => s => { const ok = r.done.includes(s.id), miss = !ok && (r.missed || []).includes(s.id); return `<div class="row${ok ? " done" : miss ? " missed" : ""}"><div class="n">${esc(s.t[L])}${s.opt ? `<span class="tag">${T("opcional")}</span>` : ""}${s.choice ? `<span class="tag">${T("elección")}</span>` : ""}${miss ? `<span class="tag">${T("ya no se puede")}</span>` : ""}</div><div class="q">${ok ? (r.seen.includes(s.id) ? "✓" : `<span title="${T("Deducido: un paso posterior ya está hecho")}">✓*</span>`) : miss ? `<span title="${T("Ya no se puede hacer: la misión siguió adelante sin él. Cuenta como cerrado.")}">✕</span>` : "○"}</div>${s.h ? `<div class="m">${esc(s.h[L])}</div>` : ""}</div>`; };
    // spoiler-free mode: only the steps already done (or closed) and the next one; the rest stays folded behind a count
    const nospoil = self.Spoilers && Spoilers.on();
    // talismans and other items the quest gives (quests.json `rewards`): ✓ obtained · ✕ no longer obtainable (with why, as in
    // "No tengo") · ○ still to get (hidden in spoiler-free mode). Results kept from before tl-v239 have no got/lost: re-read the save.
    const itemId = n => { if (!ITEM_ID.size) for (const [id, e] of Object.entries(DB.items)) if (!e.f && !ITEM_ID.has(e.n)) ITEM_ID.set(e.n, +id); return ITEM_ID.get(n); };
    const rewardLine = ({ q, r }) => { if (!Array.isArray(q.rewards) || !q.rewards.length) return "";
      const got = r.got || [], lost = r.lost || [], known = Array.isArray(r.got);
      const it = w => { const g = got.includes(w.item), l = lost.includes(w.item); if (!g && !l && (nospoil || !known)) return "";
        return `<span class="qrw${g ? " got" : l ? " lost" : ""}"${l ? ` title="${esc(Quests.lostWhy(q, r, w.item, L))}"` : ""}>${g ? "✓" : l ? "✕" : "○"} ${itemId(w.item) ? `<a href="guide.html#id=${itemId(w.item)}">${esc(w.item)}</a>` : esc(w.item)}${l ? ` <span class="tag">${T("ya no se puede conseguir")}</span>` : ""}</span>`; };
      const xs = q.rewards.map(it).filter(Boolean);
      return xs.length ? `<p class="help"><b>${T("Recompensas:")}</b> ${xs.join(" · ")}</p>` : known ? "" : `<p class="help muted">${T("Vuelve a leer la partida para ver qué recompensas de esta misión tienes.")}</p>`; };
    const stepList = x => { if (!nospoil) return `<p class="help muted">${T("Todos los pasos (contiene spoilers):")}</p><div class="list">${x.q.steps.map(step(x.r)).join("")}</div>`;
      const shown = x.q.steps.filter(s => s.id === x.r.next || x.r.done.includes(s.id) || (x.r.missed || []).includes(s.id)), rest = x.q.steps.length - shown.length;
      return `<div class="list">${shown.map(step(x.r)).join("")}</div>${rest ? `<p class="help muted">🔒 ${T("{0} pasos más, ocultos por el modo sin spoilers.", rest)}</p>` : ""}`; };
    const row = x => `<details class="qrow" data-q="${esc(x.q.id)}"${QF.open.has(x.q.id) ? " open" : ""}><summary class="bar"><span><b class="qi ${x.st}" title="${LBL[x.st]}">${ICON[x.st]}</b> ${esc(x.q.npc)}${x.q.dlc ? ` <small class="muted">${T("DLC")}</small>` : ""}</span>${bar(x)}</summary>
      <div class="qbody">${failLine(x)}${rewardLine(x)}${nextLine(x)}${warnLine(x)}${stepList(x)}${x.q.steps.some(s => s.at) ? `<p class="help"><a class="btn" href="map.html#l=quest&amp;m=${encodeURIComponent(x.q.id)}">${T("Ver los pasos en el mapa")}</a></p>` : ""}${x.q.guide ? `<p class="help"><a href="${esc(x.q.guide)}" target="_blank" rel="noopener">${T("Guía detallada en Let Me Guide You (de Kat)")}</a></p>` : ""}</div></details>`;
    // right now
    const now = all.filter(x => x.st === "on" && x.r.next).sort((a, b) => Quests.urgency(b.q, b.r) - Quests.urgency(a.q, a.r)).slice(0, 5);
    const card = x => `<div class="qnow"><div class="bar"><span>${esc(x.q.npc)}</span>${bar(x)}</div>${nextLine(x)}${warnLine(x)}</div>`;
    // filters + list
    const cnt = k => all.filter(x => x.st === k).length;
    const f = all.filter(x => (QF.st === "all" || x.st === QF.st) && (QF.dlc === "all" || (QF.dlc === "dlc") === !!x.q.dlc) && (!QF.choice || x.choice));
    const open = f.filter(x => x.st === "on" || x.st === "new"), done = f.filter(x => x.st === "done"), failed = f.filter(x => x.st === "failed");
    const chip = (k, v, label) => `<button class="cat" data-qf="${k}:${v}" aria-pressed="${k === "choice" ? QF.choice : QF[k] === v}">${label}</button>`;
    const fold = (xs, label) => xs.length ? `<details class="qgrp"${QF.st === "done" || QF.st === "failed" ? " open" : ""}><summary>${label} <span class="muted">${xs.length}</span></summary>${xs.map(row).join("")}</details>` : "";
    const anyDLC = all.some(x => x.q.dlc);
    return `<div class="pane frame coll quests"><h3>${T("Misiones de NPC")} <span class="tag">${T("beta")}</span> <small class="muted">${T("{0} en curso · {1} completadas · {2} sin empezar", cnt("on"), cnt("done"), cnt("new"))}${cnt("failed") ? " · " + T("{0} fallidas", cnt("failed")) : ""}</small></h3>
      ${now.length ? `<div class="qsec"><h4>${T("Ahora mismo")}</h4>${now.map(card).join("")}</div>` : ""}
      <div class="plf qf">${chip("st", "all", T("Todas"))}${chip("st", "on", T("En curso"))}${chip("st", "new", T("Sin empezar"))}${chip("st", "done", T("Completadas"))}${cnt("failed") ? chip("st", "failed", T("Fallidas")) : ""}${anyDLC ? chip("dlc", "base", T("Juego base")) + chip("dlc", "dlc", T("DLC")) + (QF.dlc !== "all" ? chip("dlc", "all", "×") : "") : ""}${chip("choice", 1, "⚠ " + T("Con elección"))}</div>
      <div class="qlist">${open.map(row).join("")}${fold(done, T("Completadas"))}${fold(failed, T("Fallidas"))}${f.length ? "" : `<p class="help">${T("Ninguna misión con estos filtros.")}</p>`}</div>
      <p class="help">${T("Leído de los indicadores de evento de tu partida. Está en pruebas: si un paso no cuadra con lo que has hecho en el juego, avísanos.")}</p></div>`;
  }
  // ---- session diary (from the account's snapshots) ---------------------------
  const DIARY = { cache: {} };
  async function renderDiary(c) {
    const box = $("#diary"); if (!box || !Cloud.user()) return;
    const ck = Marks.charKey(c);
    let H = DIARY.cache[ck]; if (!H) { H = await Cloud.history(ck); DIARY.cache[ck] = H; }
    if (CUR !== c || !document.getElementById("diary")) return;
    if (H.length < 2) { $("#diary").innerHTML = H.length === 1 ? `<p class="help">${T("Diario: primera sesión registrada ({0}). A partir de la próxima partida que abras verás aquí qué ha cambiado.", esc(new Date(H[0].at.replace(" ", "T") + "Z").toLocaleDateString(I18N.locale(), { dateStyle: "medium" })))}</p>` : ""; return; }
    const prev = H[H.length - 2], now = H[H.length - 1];
    const bossName = id => (b => b && (b.label || b.name))(FLAGS.bosses.find(b => b.id === id));
    const newBosses = now.bosses.filter(id => !prev.bosses.includes(id)).map(bossName).filter(Boolean);
    const newGraces = now.graces.filter(id => !prev.graces.includes(id)).length;
    const pw = new Map(prev.weapons || []); const ups = (now.weapons || []).filter(([n, l]) => (pw.get(n) || 0) < l).map(([n, l]) => `${n} +${pw.get(n) || 0}→+${l}`);
    const d = (a, b) => { const v = (b || 0) - (a || 0); return v ? (v > 0 ? "+" : "") + v.toLocaleString(I18N.locale()) : "0"; };
    const sec = now.playtime - prev.playtime;
    const statD = Object.keys(now.stats || {}).filter(k => (now.stats[k] || 0) !== ((prev.stats || {})[k] || 0)).map(k => `${STAT_ES[k] || k} ${prev.stats[k]}→${now.stats[k]}`);
    // level sparkline over all snapshots
    const W = 320, Hh = 46, lv = H.map(h => h.level), min = Math.min(...lv), max = Math.max(...lv), span = Math.max(1, max - min);
    const pts = H.map((h, i) => `${(i / Math.max(1, H.length - 1)) * (W - 8) + 4},${Hh - 6 - ((h.level - min) / span) * (Hh - 14)}`).join(" ");
    const when = h => new Date(h.at.replace(" ", "T") + "Z").toLocaleDateString(I18N.locale(), { day: "numeric", month: "short" });
    $("#diary").innerHTML = `<div class="pane frame" style="margin-bottom:12px"><h3>${T("Diario · desde la sesión anterior")} <span class="muted">(${esc(when(prev))} → ${esc(when(now))})</span></h3>
      <div class="kv"><div><b>${d(prev.level, now.level)}</b><span>${T("nivel ({0})", now.level)}</span></div><div><b>${ERSave.fmtTime(sec)}</b><span>${T("jugado")}</span></div><div><b>${newBosses.length}</b><span>${T("jefes")}</span></div><div><b>${newGraces}</b><span>${T("gracias")}</span></div><div><b>${d(prev.items, now.items)}</b><span>${T("objetos")}</span></div><div><b>${d(prev.deaths, now.deaths)}</b><span>${T("muertes")}</span></div></div>
      ${newBosses.length ? `<p style="margin:8px 0 0"><span class="help">${T("Jefes vencidos:")}</span> ${newBosses.map(n => link({ name: n, kind: "boss" }, esc(n))).join(", ")}</p>` : ""}
      ${ups.length ? `<p style="margin:6px 0 0"><span class="help">${T("Armas mejoradas:")}</span> ${ups.map(esc).join(", ")}</p>` : ""}
      ${statD.length ? `<p style="margin:6px 0 0"><span class="help">${T("Atributos:")}</span> ${statD.map(esc).join(", ")}</p>` : ""}
      <svg viewBox="0 0 ${W} ${Hh}" width="100%" height="${Hh}" style="margin-top:8px;display:block" aria-label="${T("Nivel por sesión")}"><polyline fill="none" stroke="var(--gold)" stroke-width="1.5" points="${pts}"/>${H.map((h, i) => `<circle cx="${(i / Math.max(1, H.length - 1)) * (W - 8) + 4}" cy="${Hh - 6 - ((h.level - min) / span) * (Hh - 14)}" r="2.5" fill="var(--gold-2)"><title>${T("{0}: nivel {1}", esc(when(h)), h.level)}</title></circle>`).join("")}<text x="4" y="${Hh - 0}" font-size="9" fill="var(--muted)">${esc(when(H[0]))} · ${T("nv {0}", min)}</text><text x="${W - 4}" y="10" font-size="9" fill="var(--muted)" text-anchor="end">${T("nv {0}", max)}</text></svg>
      <p class="help" style="margin:6px 0 0">${T("{0} sesiones registradas (una por cada partida con tiempo de juego distinto que abres con la sesión iniciada).", H.length)}</p></div>`;
  }
  document.addEventListener("click", e => {
    const cr = e.target.closest("[data-coll]"); if (cr && CUR) { group = cr.dataset.coll; mode = "missing"; useFilter = "all"; limit = 250; $("#q").value = ""; chips(); modeChips(); showTab("inv"); renderInv(); window.scrollTo(0, 0); return; }
    const t = e.target.closest("[data-pl]"); if (t && CUR) { PL.view = PL.view === t.dataset.pl ? null : t.dataset.pl; PL.q = ""; renderProgress(CUR); return; }
    const s = e.target.closest("[data-pls]"); if (s && CUR) { PL.state = s.dataset.pls; renderProgress(CUR); return; }
    const sp = e.target.closest("[data-spoilshow]"); if (sp && CUR) { PL.reveal.add(sp.dataset.spoilshow); renderProgress(CUR); }
  });

  function planUpdate(init) {
    const c = CUR; if (!c || !c.weapons.length) { $("#need").innerHTML = ""; return; }
    const w = c.weapons[$("#planWeapon").value | 0];
    const toEl = $("#planTo"); toEl.max = w.maxLevel; toEl.min = w.level + 1;
    const v = +toEl.value;
    if (init === true) toEl.value = w.maxLevel;
    else if (init !== "typing" && (!v || v <= w.level || v > w.maxLevel)) toEl.value = w.maxLevel; // clamp only when editing ends
    const to = Math.min(w.maxLevel, Math.max(w.level + 1, +toEl.value || w.maxLevel));
    const need = costRange(w.level, to, w.maxLevel <= 10), have = stoneCounts(c);
    const lines = Object.entries(need).map(([n, q]) => { const h = have[n] || 0; return `<div class="${h >= q ? "yes" : "no"}"><span>${esc(n)}</span><span>${h} / ${q}</span></div>`; });
    const runes = w.level < w.maxLevel && self.AR && AR.ready ? AR.upgradeRunes(w.id, w.level, to) : null; // runes the smith asks for (game params)
    if (runes) lines.push(`<div class="${c.runes >= runes ? "yes" : "no"}"><span>${T("Runas")}</span><span>${c.runes.toLocaleString(I18N.locale())} / ${runes.toLocaleString(I18N.locale())}</span></div>`);
    const ok = Object.entries(need).every(([n, q]) => (have[n] || 0) >= q);
    $("#need").innerHTML = (w.level >= w.maxLevel ? `<div class="yes"><span>${T("Ya está al máximo.")}</span><span></span></div>` : `<div class="muted small"><span>${T("De +{0} a +{1}", w.level, to)}${w.stored ? T(" (está en el cofre)") : ""}</span><span>${ok ? T("✓ tienes todo") : T("faltan piedras")}</span></div>` + lines.join(""));
    $("#ar").innerHTML = arBlock(c, w, to);
  }

  // attack rating from the game's params (src/ar.js), one-handed and two-handed, now and at the target level; empty when the data is not published
  const AR_T = { phys: "Fís", mag: "Mag", fire: "Fue", ltn: "Ray", holy: "Sag" }, AR_S = { str: "FUE", dex: "DES", int: "INT", fai: "FE", arc: "ARC" };
  function arBlock(c, w, to) {
    if (!self.AR || !AR.ready) return "";
    const st = effStats(c), now1 = AR.compute(w.id, w.level, st, false); if (!now1) return "";
    const now2 = AR.compute(w.id, w.level, st, true), later1 = to > w.level ? AR.compute(w.id, to, st, false) : null, later2 = later1 && AR.compute(w.id, to, st, true);
    const twoH = now2 && now2.total !== now1.total;
    const types = r => r.types.map(t => `${T(AR_T[t.k])} ${t.total}`).join(" · ");
    const sc = Object.entries(now1.scaling).filter(([, l]) => l !== "-").map(([k, l]) => `${T(AR_S[k])} ${l}`).join(" · ");
    const unmet = now1.unmet.length ? `<span class="tag no">${T("requisitos sin cumplir: {0}", now1.unmet.map(k => T(AR_S[k])).join(", "))}</span>` : "";
    const line = (lbl, r1, r2) => `<div class="${r1.unmet.length ? "no" : "yes"}"><span>${lbl}</span><span><b>${r1.total}</b>${twoH && r2 ? ` · ${T("2 manos")} <b>${r2.total}</b>` : ""}</span></div><div class="muted small"><span>${types(r1)}</span><span></span></div>`;
    return `<div class="muted small"><span>${T("Poder de ataque")}</span><span>${T("según los datos del juego")}</span></div>` + line(T("ahora (+{0})", w.level), now1, now2) + (later1 ? line(T("a +{0}", to), later1, later2) : "") + (sc ? `<div class="muted small"><span>${T("Escalado")}</span><span>${sc}</span></div>` : "") + (unmet ? `<div class="muted small"><span>${unmet}</span><span></span></div>` : "");
  }

  function renderInv() {
    const c = CUR; if (!c) return;
    const q = ($("#q").value || "").trim(), qm = I18N.matcher(q);
    const cats = GROUPS.find(g => g[0] === group)[1];
    const src = mode === "missing" ? missingFor(c) : c.all.concat(spentItems(c)), gone = mode === "missing" ? goneFor(c) : new Map();
    let items = src.filter(i => (!cats || cats.includes(i.cat)) && qm(i.name, i.aow));
    const nGone = items.filter(i => gone.has(i.id)).length; if (hideGone) items = items.filter(i => !gone.has(i.id));
    const ORDER = ["melee_armaments", "ranged_and_catalysts", "shields", "arrows_and_bolts", "head", "chest", "arms", "legs", "talismans", "ashes_of_war", "ashes", "sorceries", "incantations", "tools", "crafting_materials", "bolstering_materials", "key_items", "info", "gestures"];
    const oi = c => { const i = ORDER.indexOf(c); return i < 0 ? 99 : i; };
    if (useFilter !== "all") items = items.filter(i => { const u = canUse(c, i); if (!u) return useFilter === "ok"; if (useFilter === "boost") return !!u.boosted; if (useFilter === "ok") return !u.boosted && (u.ok || u.twoHand); return !u.ok && !u.twoHand; });
    items = items.slice().sort((a, b) => oi(a.cat) - oi(b.cat) || a.name.localeCompare(b.name));
    if (mode === "missing") { const tot = CATALOG.filter(i => !cats || cats.includes(i.cat)).length; $("#count").innerHTML = esc(T("{0} por conseguir de {1}", items.length, tot) + (q ? T(" (filtrado)") : "")) + (nGone ? ` · <button class="lnk" id="goneToggle">${hideGone ? esc(T("mostrar {0} que ya no se pueden conseguir", nGone)) : esc(T("{0} ya no se pueden conseguir en esta partida (ocultar)", nGone))}</button>` : "");
      const gt = $("#goneToggle"); if (gt) gt.onclick = () => { hideGone = !hideGone; try { localStorage.setItem("tl.hideGone", hideGone ? "1" : "0"); } catch (e) {} renderInv(); }; }
    else $("#count").textContent = T("{0} objetos", items.length);
    const cell = i => { const img = iconUrl(i); const e = DB.items[i.id] || (i.kind === "weapon" ? DB.items[i.id - (i.id % 10000)] : null) || { loc: i.loc }; const u = canUse(c, i);
      const meta = [CAT_ES[i.cat] || i.cat, subEs(i.sub), i.infusion && i.infusion !== "Standard" ? i.infusion : null, i.aow ? T("Ceniza: {0}", i.aow) : null, i.qty > 1 ? "×" + i.qty : null, i.stored ? T("en el cofre") : null, i.kind === "weapon" && i.maxLevel ? `+${i.level}/${i.maxLevel}` : null, useMeta(u)].filter(Boolean).join(" · ");
      const g = gone.get(i.id);
      return `<div class="cell${i.missing ? " miss" : ""}${i.spent !== undefined ? " spent" : ""}${g !== undefined ? " gone" : ""}${i.stored ? " stored" : ""}${useCls(u)}" data-item="${esc(JSON.stringify({ id: i.id, n: i.display, w: wikiName(i), d: meta, r: reqLine(u), g: g !== undefined ? T("Ya no se puede conseguir en esta partida.") + (g ? " " + g : "") : "", u: i.spent !== undefined ? T("Ya no está en el inventario, pero lo conseguiste.") + (i.spent ? " " + i.spent : "") : "", l: e && e.loc ? I18N.loc(e.loc).replace(/\s+([.,;])/g, "$1").replace(/\s{2,}/g, " ") + (e.locd ? " " + T("(borrador generado por IA, sin verificar)") : "") : "", i: img || "" }))}" role="button" tabindex="0" title="${esc(i.display)}">${g !== undefined ? `<span class="gonetag">✕</span>` : ""}${i.spent !== undefined ? `<span class="spenttag" title="${esc(T("usado o entregado"))}">↪</span>` : ""}${img ? `<img src="${img}" alt="" loading="lazy">` : `<span class="nm">${esc(i.display)}</span>`}${i.qty > 1 ? `<span class="q">${i.qty}</span>` : ""}${i.kind === "weapon" && i.level ? `<span class="lv">+${i.level}</span>` : ""}</div>`; };
    if (mode === "missing" && group === "Todo") {
      // "No tengo · Todo" is long (hundreds): one header per category with its count; the big armor groups start folded
      const byCat = new Map(); for (const i of items) (byCat.get(i.cat) || byCat.set(i.cat, []).get(i.cat)).push(i);
      $("#inv").innerHTML = [...byCat].map(([cat, list]) => { const open = !FOLD.has(cat); return `<div class="cath" data-cat="${esc(cat)}" role="button" aria-expanded="${open}"><span>${open ? "▾" : "▸"}</span> ${esc(CAT_ES[cat] || cat)} <small>${list.length}</small></div>${open ? list.map(cell).join("") : ""}`; }).join("");
      $("#inv").querySelectorAll(".cath").forEach(h => h.onclick = () => { const c = h.dataset.cat; if (FOLD.has(c)) FOLD.delete(c); else FOLD.add(c); renderInv(); });
      $("#more").hidden = true; $("#invDetail").innerHTML = `<div class="d help">${T("Toca un objeto para ver el detalle.")}</div>`; return;
    }
    $("#inv").innerHTML = items.slice(0, limit).map(cell).join("");
    const more = $("#more"); more.hidden = items.length <= limit; if (!more.hidden) more.textContent = T("Mostrar {0} más ({1} restantes)", Math.min(250, items.length - limit), items.length - limit);
    $("#invDetail").innerHTML = `<div class="d help">${T("Toca un objeto para ver el detalle.")}</div>`;
  }

  function modeChips() { $("#mode").innerHTML = [["have", "Tengo"], ["missing", "No tengo"]].map(([m, l]) => `<button class="cat" aria-pressed="${m === mode}" data-m="${m}">${T(l)}</button>`).join("");
    const u = $("#useMode"); if (u) { u.hidden = !Object.keys(R.RQ.weapons).length; u.innerHTML = [["all", "Todo"], ["ok", "Puedo usar"], ["boost", "Solo con bonus"], ["no", "No cumplo"]].map(([m, l]) => `<button class="cat" aria-pressed="${m === useFilter}" data-u="${m}" title="${m === "ok" ? T("Con tus atributos base (a una o dos manos)") : m === "boost" ? T("Solo gracias a talismanes, cascos o runa mayor") : m === "no" ? T("Ni con el equipo actual") : ""}">${T(l)}</button>`).join(""); } }
  $("#useMode").addEventListener("click", e => { const b = e.target.closest(".cat"); if (!b) return; useFilter = b.dataset.u; limit = 250; modeChips(); renderInv(); });
  $("#mode").addEventListener("click", e => { const b = e.target.closest(".cat"); if (!b) return; mode = b.dataset.m; limit = 250; modeChips(); renderInv(); });
  modeChips();
  function chips() { $("#chips").innerHTML = GROUPS.map(g => `<button class="cat" aria-pressed="${g[0] === group}" data-g="${g[0]}">${T(g[0])}</button>`).join(""); }
  $("#chips").addEventListener("click", e => { const b = e.target.closest(".cat"); if (!b) return; group = b.dataset.g; limit = 250; chips(); renderInv(); });
  $("#upgradeable").addEventListener("click", e => { if (e.target.closest("a")) return; const r = e.target.closest("[data-w]"); if (!r) return; $("#planWeapon").value = r.dataset.w; planUpdate(true); $("#planWeapon").scrollIntoView({ block: "center", behavior: "smooth" }); showTab("forge"); });
  $("#q").addEventListener("input", () => { limit = 250; renderInv(); });
  $("#more").addEventListener("click", () => { limit += 250; renderInv(); });
  chips();

  // ---- loading a save -----------------------------------------------------------
  function prep(save) {
    // diagnostics: index.html#flags=9140-9199,22000800 lists which of those event flags are set (local only, nothing is sent)
    const probe = (location.hash.match(/flags=([\d,\-]+)/) || [])[1], ids = [];
    if (probe) for (const part of probe.split(",")) { const [a, b] = part.split("-").map(Number); for (let i = a; i <= (b || a) && ids.length < 5000; i++) ids.push(i); }
    P.prep(save, { probe: ids });
  }
  function showSave(save, name, when) {
    SAVE = save; FILENAME = name;
    if (save.chars.some(c => c.flagProbe)) { // #flags= diagnostics (see prep): a box with the set flags per character, to copy
      const box = document.createElement("pre"); box.style.cssText = "position:fixed;left:8px;right:8px;bottom:8px;max-height:40vh;overflow:auto;z-index:9999;background:#000e;color:#cfe;padding:10px;border:1px solid #c9a44a;border-radius:8px;font-size:12px;white-space:pre-wrap";
      box.textContent = "Flags (#" + location.hash.slice(1) + ")\n" + save.chars.filter(c => c.flagProbe).map(c => `${c.name}: set ${c.flagProbe.set.join(", ") || "—"}${c.flagProbe.unknown.length ? " | not in the flag table: " + c.flagProbe.unknown.slice(0, 20).join(", ") + (c.flagProbe.unknown.length > 20 ? "…" : "") : ""}`).join("\n");
      document.body.appendChild(box);
    }
    const chars = save.chars.filter(c => !c.error);
    const sel = $("#charSel");
    sel.innerHTML = chars.map(c => `<option value="${c.slot}">${esc(c.name || "Slot " + (c.slot + 1))} · ${c.level}</option>`).join("");
    sel.hidden = true;
    sel.onchange = () => pick(chars, sel.value);
    const bad = save.chars.filter(c => c.error);
    $("#msg").innerHTML = bad.length ? `<span class="err">${T("No se pudo leer {0} slot(s): {1}", bad.length, esc(bad[0].error))}</span>` : "";
    if (!chars.length) { $("#msg").innerHTML = `<span class="err">${T("No hay personajes legibles en este archivo.")}</span>`; return; }
    $("#app").hidden = false; $("#dropSec").hidden = true; Shell.showSaveItems(true); $("#tabs").hidden = false; let t0 = location.hash.slice(1); try { t0 = t0 || localStorage.getItem("tl.tab") || "status"; } catch (e) {} showTab(document.getElementById("s-" + t0) ? t0 : "status");
    $("#foot").textContent = `${name} · ${when}`;
    let cur = null; try { cur = localStorage.getItem("tl.cur"); } catch (e) {}
    pick(chars, chars.some(c => String(c.slot) === cur) ? +cur : chars[0].slot); // keep the character you were looking at (same as the map)
  }
  function pick(chars, slot) {
    const c = chars.find(x => x.slot == slot); if (!c) return;
    $("#charSel").value = slot; try { localStorage.setItem("tl.cur", String(slot)); } catch (e) {}
    Shell.setChars(chars.map(x => ({ slot: x.slot, name: x.name, level: x.level, className: x.className })), slot);
    group = "Armas"; limit = 250; $("#q").value = ""; chips();
    renderChar(c);
    cloudSync(c); autoAdvice(c);
    if (TAB === "advice") renderAdvice(c);
  }

  let OLD_SAVE = false; // the file on screen is older than the account's copy: it stays, with its warning, until a reload or another file
  function loadFile(file) {
    $("#msg").textContent = T("Leyendo {0}…", file.name);
    file.arrayBuffer().then(buf => {
      const save = ERSave.parse(buf);
      OLD_SAVE = false; SHEETS.drop(); // a refresh held for the previous file must not cover this one
      prep(save); AUTO.clear(); ADV.queue.length = 0; ADV.err = null; // a new file may trigger a new report
      Cloud.pushCharacters(save.chars).then(r => {
        if (r && r.stale && r.stale.length) { // an older save than the account's (Steam Cloud behind the PC, another PC…): shown, not stored
          const h = sec => (sec / 3600).toLocaleString(I18N.locale(), { maximumFractionDigits: 1 });
          const st = r.stale[0], at = st.updated_at ? new Date(st.updated_at.replace(" ", "T") + "Z").toLocaleString(I18N.locale(), { dateStyle: "medium", timeStyle: "short" }) : "";
          $("#msg").innerHTML = `<span class="err">${esc(T("Esta partida es más antigua que la de tu cuenta ({0}: {1} h aquí, {2} h en la cuenta, subida el {3}). Se muestra, pero no se guarda en la cuenta; recarga la página para volver a la de tu cuenta.", r.stale.map(x => x.name).join(", "), h(st.playtime), h(st.stored), at))}</span>`;
          OLD_SAVE = true; $("#msg").scrollIntoView({ block: "center" });
          SHEETS.soon(); // the next check brings the account's newer sheet to tl.last (what a reload shows); busyView holds it off the screen
        } else if (r && !r.error) note(T("Resumen de personajes guardado en tu cuenta."));
        if (r && !r.error) { DIARY.cache = {}; if (CUR) renderDiary(CUR); } else if (r && r.error) note(T("No se pudo guardar el resumen en tu cuenta: {0}", r.error)); });
      const when = new Date().toLocaleString(I18N.locale(), { dateStyle: "medium", timeStyle: "short" });
      showSave(save, file.name, when);
      const kept = save.chars.map(P.slim);
      try { localStorage.setItem("tl.last", JSON.stringify({ name: file.name, when, chars: kept })); } catch (e) {}
      Cloud.pushSheets(kept.filter(c => !c.error)); // the same sheet for the account's other devices (/api/sheet)
    }).catch(e => { $("#msg").innerHTML = `<span class="err">${esc(e.message || e)}</span>`; });
  }

  $("#file").addEventListener("change", e => { if (e.target.files[0]) loadFile(e.target.files[0]); });

  const drop = $("#drop");
  drop.addEventListener("dragover", e => { e.preventDefault(); });
  drop.addEventListener("drop", e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) loadFile(f); });

  // ---- advisor tab -----------------------------------------------------------
  function md(src) { // headings, lists, bold/italic, paragraphs — enough for the report
    const inline = t => esc(t).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/(^|[^*])\*(?!\s)(.+?)\*(?!\*)/g, "$1<em>$2</em>").replace(/`(.+?)`/g, "<code>$1</code>");
    const out = []; let list = null;
    const close = () => { if (list) { out.push(`</${list}>`); list = null; } };
    for (const raw of src.split(/\r?\n/)) {
      const l = raw.trim(); if (!l) { close(); continue; }
      let m;
      if ((m = l.match(/^(#{1,4})\s+(.*)$/))) { close(); out.push(`<h2>${inline(m[2])}</h2>`); }
      else if ((m = l.match(/^[-*•]\s+(.*)$/))) { if (list !== "ul") { close(); out.push("<ul>"); list = "ul"; } out.push(`<li>${inline(m[1])}</li>`); }
      else if ((m = l.match(/^\d+[.)]\s+(.*)$/))) { if (list !== "ol") { close(); out.push("<ol>"); list = "ol"; } out.push(`<li>${inline(m[1])}</li>`); }
      else { close(); out.push(`<p>${inline(l)}</p>`); }
    }
    close(); return out.join("");
  }
  const ADV = { busy: false, key: null, status: "", err: null, linker: null, queue: [], gate: null, follow: null, retried: {} }; // follow: char whose server-side job this page is watching
  // Turn known place / boss / grace names inside the report into links to the map (longest names first).
  async function reportLinker() {
    if (ADV.linker) return ADV.linker;
    // name → map target: places, bosses and graces by their own name; items by the place where the map puts them
    const target = new Map();
    try { const P = await fetch("data/places.json").then(r => r.json());
      for (const p of P.places) target.set(p.name, { focus: p.name });
      for (const [id, idxs] of Object.entries(P.items || {})) { const e = DB.items[id], pl = P.places[idxs[0]]; if (e && pl && !target.has(e.n)) target.set(e.n, { focus: pl.name, q: e.n }); }
    } catch (e) {}
    for (const b of FLAGS.bosses) for (const n of [b.label, b.name]) if (n && !target.has(n)) target.set(n, { focus: n });
    for (const g of FLAGS.graces) if (!target.has(g.name)) target.set(g.name, { focus: g.name });
    // Short boss names as the report writes them ("Godrick", "Rennala", "Radahn"): the part before a comma / " the " / " of ",
    // plus a few last-word names. First boss in game order wins when two share a short name (Radahn, Astel, Loretta…).
    const LAST = ["Makar", "Niall", "Placidusax", "Fortissax", "Gaius", "Radahn"];
    for (const b of FLAGS.bosses) {
      const al = new Set(); const m = b.name.match(/^([A-Z][\w'-]+)(?:,| the | of )/); if (m) al.add(m[1]);
      const w = b.name.split(" ").pop(); if (LAST.includes(w)) al.add(w);
      for (const a of al) if (a.length > 3 && !target.has(a) && !["Soldier", "Beastman", "Beastmen", "Kindred"].includes(a)) target.set(a, { focus: b.name });
    }
    const uniq = [...target.keys()].filter(n => n.length > 3).sort((a, b) => b.length - a.length);
    const re = new RegExp("(?<![\\w'])(" + uniq.map(n => esc(n).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")(?![\\w'])", "g");
    const link = text => text.replace(re, m => { const t = target.get(m.replace(/&amp;/g, "&")); if (!t) return m; return `<a class="ml" href="map.html#focus=${encodeURIComponent(t.focus)}${t.q ? "&q=" + encodeURIComponent(t.q) : ""}" title="${T("Ver en el mapa")}">${m}</a>`; });
    // only the text outside existing links (the model may link to the wiki itself) and outside tags
    return ADV.linker = html => html.replace(/(<a\b[^>]*>[\s\S]*?<\/a>)|([^<]+)/g, (m, a, t) => a ? a : link(t));
  }
  const ERR_ES0 = { "summary too old: open the save again while logged in": "el resumen guardado es de una versión anterior; vuelve a abrir el .sl2 con la sesión iniciada.", "advisor not configured (ANTHROPIC_API_KEY)": "falta la clave de la API en el servidor.", "daily cap reached": "has llegado al máximo diario.", "unknown character; open the save while logged in first": "este personaje no está en tu cuenta todavía; abre el .sl2 con la sesión iniciada.", "not your character": "este personaje pertenece a otra cuenta de Steam: el consejero solo trabaja con los personajes de la cuenta con la que has entrado.", "global daily cap reached": "el consejero ha agotado el cupo compartido de hoy; vuelve mañana.", "advisor not enabled for this account": "el consejero no está activado para esta cuenta." };
  const ERR_ES = new Proxy(ERR_ES0, { get: (o, k) => o[k] ? T(o[k]) : o[k] });
  // Generation state shared by the Consejero tab, the auto-start after uploading a save and the status note.
  // ADV.key: character being generated by THIS page; the server also reports jobs started elsewhere (r.running).
  const AUTO = new Set();
  async function renderAdvice(c) {
    const el = $("#advice"); if (!el) return;
    if (!Cloud.user()) { el.innerHTML = `<div class="pane frame"><p class="help">${T("Entra con Steam (botón de cuenta, arriba) y abre tu .sl2 una vez: el consejero trabaja sobre el resumen del personaje guardado en tu cuenta.")}</p><button class="btn primary" id="advLogin">${T("Entrar con Steam")}</button></div>`; $("#advLogin").onclick = () => Cloud.login(); return; }
    const ck = Marks.charKey(c);
    el.innerHTML = `<p class="help">${T("Cargando…")}</p>`;
    const [r, rt, pf] = await Promise.all([Cloud.advice(ck), Cloud.route(ck).catch(() => null), Cloud.profile(ck).catch(() => null)]); if (CUR !== c) return;
    const prof = pf && !pf.error ? pf : null;
    const route = rt && rt.route && rt.route.stops && rt.route.stops.length ? rt.route : null;
    if (r.error) { el.innerHTML = `<div class="pane frame"><p class="help">${esc(r.status === 404 ? T("Este personaje aún no está en tu cuenta: vuelve a abrir el .sl2 con la sesión iniciada.") : (ERR_ES[r.error] || r.error))}</p></div>`; return; }
    if (r.enabled === false) { renderAdvisorGate(c, el); if (askAllowed()) el.insertAdjacentHTML("beforeend", askPane()); wireAsk(c); return; }
    if (r.globalFull && !Cloud.isAdmin()) r.cooldown = r.cooldown || 1; // the shared daily budget is spent: no button today
    const mine = ADV.busy && ADV.key === ck, busy = mine || !!r.running;
    // We were watching a job started elsewhere and it is gone without a fresh report: the Worker that ran it died (the browser
    // that started it went away mid-stream). Take over: start a new run from this page.
    if (ADV.follow === ck && !r.running && !mine) { ADV.follow = null; if (r.stale && r.configured && (Cloud.isAdmin() || (r.cooldown === 0 && r.used < r.cap))) { note(T("La generación anterior se interrumpió; se vuelve a pedir el informe."), true); generateAdvice(c, { auto: true }); return; } }
    if (r.running && !mine) ADV.follow = ck;
    const when = r.advice ? new Date(r.advice.created_at.replace(" ", "T") + "Z").toLocaleString(I18N.locale(), { dateStyle: "medium", timeStyle: "short" }) : null;
    const same = r.advice && !r.stale; // the report already matches this save: another run only gives a variant
    if (same && ADV.key === ck) ADV.err = null; // a fresh report makes any earlier failure moot (e.g. the stream dropped but the server finished)
    const canRefresh = r.configured && !busy && (Cloud.isAdmin() || (r.cooldown === 0 && r.used < r.cap));
    const why = !r.configured ? T("El consejero no está configurado en el servidor (falta la clave de la API).") : r.globalFull && !Cloud.isAdmin() ? T("El consejero ha agotado el cupo compartido de hoy; vuelve mañana.") : r.cooldown > 0 && !Cloud.isAdmin() ? T("Podrás pedir otro informe en {0} h.", Math.ceil(r.cooldown / 3600)) : r.used >= r.cap && !Cloud.isAdmin() ? T("Has llegado al máximo diario de informes.") : r.stale && r.advice && !busy ? (prof && prof.profile && prof.profile.updated_at > r.advice.created_at ? T("Has cambiado tu perfil de jugador desde este informe: pulsa «Actualizar» para que lo tenga en cuenta.") : T("Has abierto una partida más reciente que la de este informe.")) : "";
    const status = mine ? ADV.status : r.running && r.running.queued ? T("La generación se interrumpió (se cerró la página que la pidió); el servidor la retomará en menos de un minuto y el informe quedará guardado aunque cierres esta página.") : r.running ? T("El informe se está generando en el servidor (lo pidió otra pestaña, otro dispositivo o esta página antes de recargarse)… {0} s", r.running.seconds) + (r.running.progress ? " · " + T("{0} caracteres escritos", r.running.progress) : "") : "";
    el.innerHTML = `<div class="advh"><span class="help">${r.advice ? `${T("Generado el {0}", when)}${r.stale ? T(" · desactualizado") : ""}` : T("Todavía no hay informe para este personaje.")}${T(" · {0}/{1} hoy", r.used, r.cap)}</span><button class="btn primary" id="advRefresh" ${canRefresh ? "" : "disabled"}>${busy ? T("Generando…") : !r.advice ? T("Generar informe") : same ? T("Otra opinión") : T("Actualizar")}</button></div>
      ${status ? `<p class="help" id="advStatus">${esc(status)}</p>` : ""}
      ${prof ? profilePane(prof) : ""}
      ${why ? `<p class="help">${esc(why)}</p>` : ""}
      ${same && !busy ? `<p class="help">${T("Este informe ya corresponde a la partida abierta; se genera solo cuando abres un save nuevo.")}</p>` : ""}
      ${ADV.err && ADV.key === ck ? `<p class="err">${T("No se pudo generar el informe: {0}", esc(ADV.err))}</p>` : ""}
      ${route ? `<p class="help"><a class="ml" href="map.html#route=1">${T("Ruta en el mapa: {0} paradas ({1} hechas)", route.stops.length, route.stops.filter(s => s.done).length)}</a>${route.source === "advisor" ? " · " + T("la propone el informe") : ""}</p>` : ""}
      ${r.advice ? `<div class="pane frame md">${md(r.advice.text)}</div>` : ""}${askAllowed() ? askPane() : ""}`;
    wireAsk(c); if (prof) wireProfile(c, prof);
    if (r.advice) { const link = await reportLinker(); const box = el.querySelector(".md"); if (box && CUR === c) { for (const n of [...box.querySelectorAll("h2, p, li")]) n.innerHTML = link(n.innerHTML); } }
    if (r.running && !mine) setTimeout(() => { if (CUR === c && TAB === "advice" && !(ADV.busy && ADV.key === ck)) renderAdvice(c); }, 5000); // follow a job started elsewhere
    $("#advRefresh").onclick = () => {
      if (same && !confirm(T("El informe ya corresponde a esta partida: generar otro solo dará una variante y cuenta para el cupo diario. ¿Generar de todos modos?"))) return;
      generateAdvice(c, { force: !!same });
    };
  }
  // ---- player profile (speedrun, completionist, no-hit…): per character, stored in the account; the advisor follows it and a change
  // makes the report stale (functions/_profile.js has the catalogue and what each one tells the model).
  function profilePane(pf) {
    const p = pf.profile || { tags: [], note: "" }, on = new Set(p.tags);
    const names = pf.options.filter(o => on.has(o.id)).map(o => o.label).concat(p.note ? ["«" + (p.note.length > 40 ? p.note.slice(0, 40) + "…" : p.note) + "»"] : []);
    return `<details class="pane frame prof" ${pf.profile ? "" : "open"}><summary>${T("Tu perfil de jugador")}${names.length ? ": " + esc(names.join(", ")) : ""}</summary>
      <p class="help">${T("Cómo quieres jugar con este personaje. El consejero adapta el informe y la ruta: qué priorizar, qué saltarse y qué riesgos evitar. Puedes marcar varios.")}</p>
      <div class="chips">${pf.options.map(o => `<label class="chip"><input type="checkbox" value="${esc(o.id)}" ${on.has(o.id) ? "checked" : ""}> ${esc(o.label)}</label>`).join("")}</div>
      <textarea id="profNote" rows="2" maxlength="${pf.noteMax || 300}" placeholder="${esc(T("Otro reto o matiz, con tus palabras (opcional): p. ej. «solo armas de destreza», «sin escudos»"))}">${esc(p.note || "")}</textarea>
      <div class="profrow"><button class="btn primary" id="profSave">${T("Guardar perfil")}</button><span class="help" id="profMsg"></span></div></details>`;
  }
  function wireProfile(c, pf) {
    const b = $("#profSave"); if (!b) return;
    b.onclick = async () => {
      const box = b.closest(".prof"), tags = [...box.querySelectorAll(".chip input:checked")].map(i => i.value), note = $("#profNote").value.trim();
      b.disabled = true; const r = await Cloud.profilePut(Marks.charKey(c), { tags, note });
      if (r && r.error) { b.disabled = false; $("#profMsg").textContent = T("Error: {0}", r.error); return; }
      renderAdvice(c);
    };
  }
  async function renderConnections() {
    const box = $("#conns"); if (!box) return; const r = await Cloud.connections(); if (!box.isConnected) return;
    if (!r || r.error) { box.textContent = T("Error: {0}", r && r.error || "?"); return; }
    if (!r.connections.length) { box.textContent = T("Ninguna app conectada."); return; }
    box.innerHTML = r.connections.map(c => `<div class="row"><div class="n"><b>${esc(c.name || c.client_id)}</b><span class="help"> · ${T("desde {0}", c.since.slice(0, 10))} · ${esc(c.scope || "")}</span></div><button class="btn" data-revoke="${esc(c.client_id)}">${T("Revocar")}</button></div>`).join("");
    box.querySelectorAll("[data-revoke]").forEach(b => b.onclick = async () => { b.disabled = true; await Cloud.connectionRevoke(b.dataset.revoke); renderConnections(); });
  }
  // ---- "Ask an AI yourself": the advisor's context (and the current report) packed as text for the user's own chat (claude.ai with
  // the prompt prefilled, or the clipboard for any AI). Costs the site nothing: the user's own subscription pays. Beta: moderators.
  const ASK_BETA = "admins"; // "admins" | "all"
  const askAllowed = () => Cloud.user() && (ASK_BETA === "all" || Cloud.isAdmin());
  const ASK_URL_MAX = 7000; // claude.ai/new?q= takes a few KB; the clipboard takes everything
  function askPane() {
    return `<div class="pane frame ask"><h3>${T("Pregunta tú a una IA")}</h3><p class="help">${T("Prepara el estado de este personaje (lo mismo que recibe el consejero, más el informe actual) para pegarlo en tu propio chat. Con tu suscripción, no con la clave del sitio.")}</p>
      <textarea id="askQ" rows="2" placeholder="${esc(T("Tu pregunta (opcional): p. ej. «¿qué me conviene hacer antes de entrar en Leyndell?»"))}"></textarea>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"><button class="btn primary" id="askClaude">${T("Abrir en Claude")}</button><button class="btn" id="askCopy">${T("Copiar contexto")}</button></div>
      <p class="help" id="askMsg">${T("«Abrir en Claude» lleva un resumen (el enlace tiene límite); «Copiar» lleva todo, informe incluido, para pegarlo donde quieras.")}</p></div>`;
  }
  async function askText(c, full) {
    const r = await Cloud.adviceContext(Marks.charKey(c)); if (!r || r.error) throw new Error(r && r.error || "no context");
    const q = ($("#askQ") && $("#askQ").value.trim()) || "";
    const pre = I18N.lang === "en" ? "You are my Elden Ring advisor. Below is the real state of my character, read from my save by Next Grace (nextgrace.app). Use it to answer; don't invent items I don't have. No story spoilers."
      : "Eres mi consejero de Elden Ring. Abajo va el estado real de mi personaje, leído de mi partida por Next Grace (nextgrace.app). Úsalo para responder; no inventes objetos que no tengo. Sin spoilers de la historia.";
    // spoiler-free mode (account switch): the context already leaves out what the save hasn't discovered; say the rule too
    const ns = !r.nospoil ? "" : " " + (I18N.lang === "en" ? "Spoiler-free mode: name only areas, bosses, NPCs and items that appear in the data, never others even if you know them; vague hints are fine."
      : "Modo sin spoilers: nombra solo zonas, jefes, PNJ y objetos que aparecen en los datos, nunca otros aunque los conozcas; las pistas vagas sí valen.");
    let ctx = r.context || "";
    if (!full && ctx.length > ASK_URL_MAX) ctx = ctx.slice(0, ASK_URL_MAX) + "\n…";
    const rep = full && r.advice ? "\n\n" + (I18N.lang === "en" ? "Latest report from the site's advisor" : "Último informe del consejero del sitio") + ":\n" + r.advice : "";
    const ask = q ? "\n\n" + (I18N.lang === "en" ? "My question: " : "Mi pregunta: ") + q : "\n\n" + (I18N.lang === "en" ? "Say \"ready\" and wait for my question." : "Di «listo» y espera mi pregunta.");
    return pre + ns + "\n\n" + ctx + rep + ask;
  }
  function wireAsk(c) {
    const a = $("#askClaude"), b = $("#askCopy"); if (!a) return;
    a.onclick = async () => { const w = window.open("", "_blank"); /* opened on the tap, before the await, or the browser blocks it */ try { const t = await askText(c, false); const u = "https://claude.ai/new?q=" + encodeURIComponent(t); if (w) w.location = u; else location.href = u; } catch (e) { if (w) w.close(); $("#askMsg").textContent = T("No se pudo preparar el contexto: {0}", e.message); } };
    b.onclick = async () => { try { const t = await askText(c, true); await navigator.clipboard.writeText(t); $("#askMsg").textContent = T("Copiado ({0} caracteres). Pégalo en tu chat.", t.length); } catch (e) { $("#askMsg").textContent = T("No se pudo copiar: {0}", e.message); } };
  }
  // The advisor spends the site's Claude key, so it is only for accounts that own Elden Ring on Steam (checked with the Steam Web
  // API at login) or that a moderator activated by hand. This screen explains the state and offers the re-check and the request.
  async function renderAdvisorGate(c, el) {
    const g = ADV.gate || (ADV.gate = await Cloud.advisor()); if (CUR !== c) return;
    if (g.error) { el.innerHTML = `<div class="pane frame"><p class="help">${esc(g.error)}</p></div>`; return; }
    if (g.enabled) { ADV.gate = null; renderAdvice(c); return; }
    const when = g.checkedAt ? new Date(g.checkedAt.replace(" ", "T") + "Z").toLocaleString(I18N.locale(), { dateStyle: "medium", timeStyle: "short" }) : null;
    const steps = `<ol class="help" style="margin:6px 0 0;padding-left:20px"><li>${T("En Steam, abre tu perfil → <b>Editar perfil</b> → <b>Configuración de privacidad</b>.")}</li><li>${T("Pon <b>Detalles del juego</b> en <b>Público</b> (es un ajuste aparte de la visibilidad del perfil; el resto puede seguir privado).")}</li><li>${T("Vuelve aquí y pulsa \"Volver a comprobar\". Después puedes dejarlo como estaba: la comprobación se guarda.")}</li></ol>`;
    const reqForm = `<details class="help" style="margin-top:8px"><summary>${g.mode === "closed" ? T("Solicitar acceso") : T("Solicitar activación manual")}</summary><p class="help" style="margin:6px 0">${g.mode === "closed" ? T("Déjanos un correo para avisarte cuando esté activado.") : T("Si no quieres cambiar la privacidad o crees que es un error, pide la activación: un moderador revisará tu cuenta de Steam. Necesitamos un correo para avisarte.")}</p>
      <div class="row"><input id="advReqMail" type="email" placeholder="${T("tu@correo.com")}" value="${esc(g.contact || "")}" autocomplete="email" style="flex:1"></div>
      <div class="row"><input id="advReqNote" placeholder="${T("Nota (opcional): dónde tienes el juego, cuántas horas…")}" style="flex:1"></div>
      <div class="row"><button class="btn primary" id="advReqSend">${T("Enviar solicitud")}</button></div><p class="err" id="advReqErr" hidden></p></details>`;
    const check = `<button class="btn primary" id="advCheck">${T("Volver a comprobar")}</button>${when ? `<span class="help" style="margin-left:8px">${T("Última comprobación: {0}", when)}</span>` : ""}`;
    let body;
    const closed = g.mode === "closed" && !["requested", "denied"].includes(g.state);
    if (closed) body = `<h3>${T("Consejero: acceso con aprobación")}</h3><p class="help">${T("El consejero genera el informe con la clave de Claude del sitio, así que se activa cuenta a cuenta, tras revisar cada solicitud. Requisitos: tener Elden Ring en esta cuenta de Steam. Si tu lista de juegos de Steam es pública podemos comprobarlo solos y la activación es más rápida; si es privada, dinos en la nota dónde tienes el juego.")}</p>${g.owns === "owner" ? `<p class="help">✓ ${T("Hemos comprobado que esta cuenta tiene Elden Ring.")}</p>` : g.owns === "private" ? `<p class="help">${T("Tu lista de juegos es privada (Steam → Editar perfil → Configuración de privacidad → Detalles del juego). No es obligatorio cambiarla para pedir acceso.")}</p>` : ""}${reqForm.replace("<details", "<details open")}`;
    else if (g.state === "private") body = `<h3>${T("Necesitamos ver tu lista de juegos de Steam")}</h3><p class="help">${T("El consejero usa la clave de Claude del sitio, así que solo está activo para cuentas de Steam que tienen Elden Ring. Tu lista de juegos es privada y no podemos comprobarlo. Para hacerla pública:")}</p>${steps}<div class="row" style="margin-top:8px">${check}</div>${reqForm}`;
    else if (g.state === "none") body = `<h3>${T("Elden Ring no aparece en tu cuenta de Steam")}</h3><p class="help">${T("Tu lista de juegos es pública, pero Elden Ring no está en ella y el consejero solo está activo para quien tiene el juego. Si lo tienes en otra cuenta de Steam, entra con esa. Si crees que es un error, vuelve a comprobar o pide la activación manual.")}</p><div class="row" style="margin-top:8px">${check}</div>${reqForm}`;
    else if (g.state === "requested") body = `<h3>${T("Solicitud enviada")}</h3><p class="help">${T("Un moderador revisará tu cuenta y te avisará en {0}. Mientras tanto, el resto de la web funciona igual.", esc(g.contact || ""))}</p>${g.owns === "owner" ? `<p class="help">✓ ${T("Hemos comprobado que esta cuenta tiene Elden Ring.")}</p>` : ""}`;
    else if (g.state === "denied") body = `<h3>${T("Activación denegada")}</h3><p class="help">${T("Un moderador ha revisado tu solicitud y no ha podido activar el consejero para esta cuenta. Si crees que es un error, escribe a {0}.", `<a href="mailto:${SITE.contact}">${SITE.contact}</a>`)}</p>`;
    else body = `<h3>${T("No se ha podido comprobar tu cuenta")}</h3><p class="help">${g.configured ? T("Steam no ha respondido; prueba de nuevo en un momento.") : T("La comprobación automática con Steam no está disponible ahora mismo. Puedes pedir la activación manual.")}</p><div class="row" style="margin-top:8px">${check}</div>${reqForm}`;
    el.innerHTML = `<div class="pane frame">${body}</div>`;
    const chk = $("#advCheck"); if (chk) chk.onclick = async () => { chk.disabled = true; chk.textContent = T("Comprobando…"); const n = await Cloud.advisorCheck(); if (n && n.error) { chk.disabled = false; chk.textContent = T("Volver a comprobar"); note(T("Error: {0}", n.error), true); return; } ADV.gate = n; if (n.enabled) { ADV.gate = null; AUTO.delete(Marks.charKey(c)); note(T("Consejero activado: tu cuenta tiene Elden Ring."), true); renderAdvice(c); autoAdvice(c); } else renderAdvisorGate(c, el); };
    const snd = $("#advReqSend"); if (snd) snd.onclick = async () => { const mail = $("#advReqMail").value.trim(), err = $("#advReqErr"); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) { err.textContent = T("Escribe un correo válido."); err.hidden = false; return; } snd.disabled = true; const n = await Cloud.advisorRequest(mail, $("#advReqNote").value.trim(), g.state); if (n && n.error) { err.textContent = n.error; err.hidden = false; snd.disabled = false; return; } ADV.gate = n; renderAdvisorGate(c, el); };
  }
  function advStatus(t) { ADV.status = t; const st = $("#advStatus"); if (st) st.textContent = t; }
  // Runs the whole thing: push the current summary (unless it was just pushed), ask for the report, show the result.
  async function generateAdvice(c, opts) {
    opts = opts || {}; const ck = Marks.charKey(c); if (ADV.busy) return;
    ADV.busy = true; ADV.key = ck; ADV.err = null; advStatus(T("Pidiendo el informe a Claude (suele tardar entre 15 y 40 segundos)…"));
    if (CUR === c && TAB === "advice") renderAdvice(c); else if (opts.auto) note(T("Generando el informe del consejero en segundo plano…"), true);
    let x = null;
    if (!opts.auto && SAVE && SAVE.chars) { advStatus(T("Guardando el resumen del personaje en tu cuenta…")); const p = await Cloud.pushCharacters(SAVE.chars).catch(e => ({ error: String(e && e.message || e) })); if (p && p.error) x = { error: T("no se pudo guardar el resumen ({0})", p.error) }; else if (p && p.skipped && !p.count) x = { error: T("este personaje pertenece a otra cuenta de Steam") }; }
    if (!x) {
      advStatus(T("Pidiendo el informe a Claude (suele tardar entre 15 y 40 segundos)…")); const t0 = Date.now();
      try { x = await Cloud.adviceRefresh(ck, o => { const sec = Math.round((Date.now() - t0) / 1000); advStatus(o.progress ? T("Claude está escribiendo el informe… ({0} s)", sec) : T("Claude está pensando… ({0} s)", sec)); }, { force: !!opts.force, auto: !!opts.auto }); } catch (e) { x = { error: String(e && e.message || e) }; }
    }
    ADV.busy = false;
    const netErr = x && x.error && !x.status && /network|fetch|load failed|abort/i.test(String(x.error));
    if (netErr && (ADV.retried[ck] || 0) < 1) { ADV.retried[ck] = 1; ADV.err = null; ADV.follow = ck; } // the stream dropped (phone changed network…): the server may still finish — follow the job instead of failing
    else if (x && x.error) { ADV.err = opts.auto && (x.status === 429 || x.error === "login") ? null : (ERR_ES[x.error] || x.error); }
    else { ADV.err = null; if (x && x.advice && !(CUR === c && TAB === "advice")) note(T("Informe del consejero listo."), true); }
    if (CUR === c && TAB === "advice") renderAdvice(c);
    const next = ADV.queue.shift(); if (next) generateAdvice(next, { auto: true });
  }
  // After a save is uploaded: start the report for the character on screen if the stored one no longer matches (once per character and page load).
  async function autoAdvice(c) {
    if (!c || !Cloud.user()) return; const ck = Marks.charKey(c); if (AUTO.has(ck)) return; AUTO.add(ck);
    const p = await Cloud.pushed(); if (!p || p.error || CUR !== c) { AUTO.delete(ck); return; }
    const r = await Cloud.advice(ck); if (CUR !== c || r.error || r.enabled === false || !r.configured || !r.stale || r.running || r.globalFull) return;
    if (!Cloud.isAdmin() && (r.cooldown > 0 || r.used >= r.cap)) return;
    if (ADV.busy) { if (!ADV.queue.includes(c)) ADV.queue.push(c); return; } // another character is generating: run after it
    generateAdvice(c, { auto: true });
  }

  // ---- account (optional) ---------------------------------------------------
  function note(t, force) { const m = $("#msg"); if (!m.textContent || (force && !OLD_SAVE)) { m.textContent = t; setTimeout(() => { if (m.textContent === t) m.textContent = ""; }, 4000); } }
  function cloudMark(ck, k, id, on) { if (!Cloud.user()) return; (on ? Cloud.syncMarks(ck) : Cloud.removeMark(ck, k, id)).then(r => { if (r && r.error) note(T("No se pudo sincronizar la marca: {0}", r.error)); }); }
  let synced = new Set();
  function cloudSync(c) {
    if (!Cloud.user() || !c) return; const ck = Marks.charKey(c); if (synced.has(ck)) return; synced.add(ck);
    const before = Marks.all(ck).length;
    Cloud.syncMarks(ck).then(r => { if (r && !r.error && Marks.all(ck).length !== before && CUR === c) renderProgress(c); });
  }
  function renderAcct() { Shell.setUser(Cloud.user(), Cloud.available()); Shell.showDrive(driveAllowed()); }

  // ---- Google Drive sync (src/drive.js): the browser reads the save from the user's Drive; private beta → moderators only for now
  const DRIVE_BETA = "admins"; // "admins" | "all"
  const driveAllowed = () => Drive.configured() && (DRIVE_BETA === "all" || Cloud.isAdmin());
  const DRV = { timer: null, busy: false, last: "" };
  const fmtWhen = iso => iso ? new Date(iso).toLocaleString(I18N.locale(), { dateStyle: "medium", timeStyle: "short" }) : "—";
  async function driveSync(opts) { // opts.force: download even if modifiedTime is unchanged; opts.quiet: no "sin cambios" note
    opts = opts || {}; if (DRV.busy || !driveAllowed() || !Drive.state()) return; DRV.busy = true;
    try {
      const m = await Drive.check();
      if (!m.changed && !opts.force) { DRV.last = T("Sin cambios en Drive ({0})", fmtWhen(m.modifiedTime)); if (!opts.quiet) note(DRV.last); return; }
      $("#msg").textContent = T("Descargando la partida de Drive ({0} MB)…", (m.size / 1048576).toFixed(1));
      const f = await Drive.download(); loadFile(f); DRV.last = T("Partida sincronizada desde Drive ({0})", fmtWhen(m.modifiedTime)); note(DRV.last, true);
    } catch (e) { DRV.last = T("Drive: {0}", e.message === "token" ? T("hay que volver a dar permiso (abre el menú → Google Drive)") : e.message); note(DRV.last, true); }
    finally { DRV.busy = false; const st = $("#drvStatus"); if (st) st.textContent = DRV.last; }
  }
  function driveAuto() { // every minute while the page is visible, if the user asked for it and a token is at hand (no popups on their own)
    clearInterval(DRV.timer); DRV.timer = null; const s = Drive.state(); if (!s || !s.auto || !driveAllowed()) return;
    DRV.timer = setInterval(() => { if (document.visibilityState === "visible" && Drive.hasToken()) driveSync({ quiet: true }); }, 60e3);
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && Drive.state() && Drive.state().auto && Drive.hasToken()) driveSync({ quiet: true }); });
  function openDrive() {
    const s = Drive.state();
    sheet(`<h3>Google Drive</h3><p class="help">${T("La partida se descarga de tu Drive directamente en este navegador; el servidor de Next Grace nunca la recibe. En el PC, Google Drive para escritorio (o un script) debe mantener el ER0000.sl2 en tu Drive mientras juegas. Permiso pedido: solo el archivo que elijas.")}</p>
      ${s ? `<div class="row"><div class="n"><b>${esc(s.name)}</b><span class="help"> · ${T("última sincronización: {0}", fmtWhen(s.syncedAt))}</span></div></div>
      <label class="chk"><input type="checkbox" id="drvAuto"${s.auto ? " checked" : ""}> ${T("Comprobar cada minuto mientras la web está abierta y recargar la ficha si hay una partida nueva")}</label>
      <p class="help" id="drvStatus">${esc(DRV.last)}</p>
      <div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn primary" id="drvSync">${T("Sincronizar ahora")}</button><button class="btn" id="drvPick">${T("Elegir otro archivo")}</button><button class="btn" id="drvOff">${T("Desconectar")}</button></div>`
      : `<button class="btn primary" id="drvPick">${T("Conectar y elegir el ER0000.sl2")}</button>`}`);
    const pick = async () => { const sh = $("#sheet"); if (sh) sh.hidden = true; note(T("Abriendo el selector de Google…")); try { const r = await Drive.connect(); if (r) { driveAuto(); openDrive(); driveSync({ force: true }); } else note(T("Selección cancelada.")); } catch (e) { note(T("Drive: {0}", e.message), true); } };
    $("#drvPick").onclick = pick;
    if (s) {
      $("#drvSync").onclick = () => driveSync({ force: false });
      $("#drvAuto").onchange = e => { Drive.setAuto(e.target.checked); driveAuto(); };
      $("#drvOff").onclick = () => { Drive.disconnect(); driveAuto(); openDrive(); };
    }
  }
  function sheet(html) { let s = $("#sheet"); if (!s) { s = document.createElement("div"); s.id = "sheet"; s.className = "sheet frame"; document.body.appendChild(s); } s.innerHTML = html + `<div style="text-align:right;margin-top:10px"><button class="btn" id="sheetClose">${T("Cerrar")}</button></div>`; s.hidden = false; $("#sheetClose").onclick = () => { s.hidden = true; }; return s; }
  async function openAcct() {
    const u = Cloud.user();
    if (!u) {
      sheet(`<h3>${T("Cuenta")}</h3><p class="help">${T("Entra con Steam para guardar tus marcas manuales y el resumen de tus personajes en tu cuenta, y para proponer marcadores al mapa de la comunidad. Solo usamos tu identidad pública de Steam (nombre y avatar); nunca pedimos contraseña ni accedemos a tu partida.")}</p><p class="help">${T("La partida (.sl2) no se sube: todo se lee en este navegador y solo se guarda un resumen (nivel, equipo, progreso).")}</p><button class="btn primary" id="doLogin">${T("Entrar con Steam")}</button>`);
      $("#doLogin").onclick = () => Cloud.login(); return;
    }
    const s = sheet(`<h3>${T("Cuenta")}</h3><div class="row"><div class="n">${u.avatar ? `<img src="${esc(u.avatar)}" alt="" style="width:28px;height:28px;vertical-align:middle;margin-right:8px">` : ""}<b>${esc(u.name || "")}</b> <span class="help">· ${u.role === "admin" ? T("moderador") : T("jugador")}</span></div><button class="btn" id="doLogout">${T("Salir")}</button></div>
      <div class="row"><div class="n">${T("Marcas de este personaje")}${CUR ? ` (${Marks.all(Marks.charKey(CUR)).length})` : ""}</div><button class="btn" id="doSync" ${CUR ? "" : "disabled"}>${T("Sincronizar ahora")}</button></div>
      <div class="row"><div class="n">${T("Resumen de personajes de la partida abierta")}</div><button class="btn" id="doPush" ${SAVE ? "" : "disabled"}>${T("Guardar en la cuenta")}</button></div>
      ${Cloud.isAdmin() ? `<h3 style="margin-top:14px">${T("Moderación")}</h3><div id="modq" class="help">${T("Cargando propuestas…")}</div><h3 style="margin-top:14px">${T("Consejero: solicitudes y gasto")}</h3><div id="modadv" class="help">${T("Cargando…")}</div>
      <h3 style="margin-top:14px">${T("Iconos del servidor (R2)")}</h3><div id="modicons" class="help">${T("Cargando…")}</div>` : ""}
      <h3 style="margin-top:14px">${T("Subida automática desde el PC")}</h3><p class="help">${T("El compañero de escritorio vigila tu partida en el PC y, cada vez que el juego guarda, la lee allí y sube solo el resumen a tu cuenta, sin abrir el .sl2 aquí. Necesita Node.js 20 o superior.")} <a href="companion/nextgrace-sync.mjs" download>${T("Descargar el compañero")}</a> · <a href="https://github.com/robercano/NextGrace.app/blob/main/companion/README.md" target="_blank" rel="noopener">${T("Instrucciones")}</a></p>
      <h3 style="margin-top:14px">${T("Conexiones")}</h3>${Cloud.isAdmin() ? `<p class="help">${T("Apps conectadas a tu cuenta con OAuth, como Claude. Para añadir una: en claude.ai, Ajustes → Conectores → Añadir conector personalizado → URL {0}", "https://nextgrace.app/mcp")}</p>` : ""}<div id="conns" class="help">${T("Cargando…")}</div>
      <h3 style="margin-top:14px">${T("Privacidad")}</h3>
      <div class="row"><div class="n help">${T("Borra tu usuario, personajes, marcas e informes del servidor. Tus marcadores ya publicados en el mapa de la comunidad se conservan de forma anónima.")} <a href="privacy.html">${T("Política de privacidad")}</a></div><button class="btn" id="doDelete">${T("Borrar cuenta")}</button></div>`);
    if ($("#conns")) renderConnections();
    $("#doDelete").onclick = async () => {
      if (!confirm(T("¿Borrar tu cuenta y todos sus datos del servidor? Esta acción no se puede deshacer. Lo guardado en este navegador (partida abierta, marcas) no se toca."))) return;
      const r = await Cloud.deleteAccount();
      if (r && r.error) { note(T("Error: {0}", r.error), true); return; }
      synced = new Set(); renderAcct(); s.hidden = true; note(T("Cuenta borrada."), true); if (TAB === "advice" && CUR) renderAdvice(CUR);
    };
    $("#doLogout").onclick = async () => { await Cloud.logout(); synced = new Set(); ADV.gate = null; renderAcct(); s.hidden = true; };
    $("#doSync").onclick = async () => { if (!CUR) return; synced.delete(Marks.charKey(CUR)); const r = await Cloud.syncMarks(Marks.charKey(CUR)); synced.add(Marks.charKey(CUR)); renderProgress(CUR); note(r && r.error ? T("Error: {0}", r.error) : T("Marcas sincronizadas.")); s.hidden = true; };
    $("#doPush").onclick = async () => { if (!SAVE) return; const r = await Cloud.pushCharacters(SAVE.chars); note(r && r.error ? T("Error: {0}", r.error) : T("Resumen guardado.")); s.hidden = true; };
    if (Cloud.isAdmin()) { renderModQueue(); renderAdvisorAdmin(); renderIconsAdmin(); }
  }
  // Moderator: upload the icon pack extracted from the game (tools/EXTRACT.md) into the R2 bucket, file by file from the browser.
  async function renderIconsAdmin() {
    const box = $("#modicons"); if (!box) return; const d = await Cloud.adminIcons(); if (!box.isConnected) return;
    if (d.error) { box.textContent = d.error; return; }
    if (!d.enabled) { box.innerHTML = `<p class="help" style="margin:0">${T("El bucket R2 no está configurado todavía (binding ICONS en wrangler.toml).")}</p>`; return; }
    box.innerHTML = `<p class="help" style="margin:0 0 6px">${T("{0} iconos en el bucket. Elige la carpeta icons/ generada por tools/extract_icons_game.py (o la de fondos del mapa) y se subirán uno a uno; los que ya existan se sobrescriben.", d.count)}</p>
      <div class="row"><label class="btn" for="r2files">${T("Subir carpeta de iconos")}</label><input id="r2files" type="file" webkitdirectory multiple hidden><label class="btn" for="r2map">${T("Subir fondos del mapa")}</label><input id="r2map" type="file" multiple accept=".webp,.png,.jpg" hidden></div><p class="help" id="r2st" style="margin:6px 0 0"></p>`;
    const upload = async (files, prefix) => {
      const st = $("#r2st"); const list = files.filter(f => /\.(webp|png|jpe?g|svg)$/i.test(f.name)); let done = 0, failed = [];
      const next = async () => { for (;;) { const f = list.shift(); if (!f) return; const r = await Cloud.adminIconPut(prefix + f.name, f); if (r.error) failed.push(f.name + ": " + r.error); done++; if (done % 10 === 0 || !list.length) st.textContent = T("Subidos {0} de {1}…", done, done + list.length); } };
      st.textContent = T("Subiendo {0} ficheros…", list.length);
      await Promise.all(Array.from({ length: 6 }, next));
      st.textContent = T("Listo: {0} subidos, {1} con error.", done - failed.length, failed.length) + (failed.length ? " " + failed.slice(0, 5).join(" · ") : "");
      Icons.reload && Icons.reload();
    };
    $("#r2files").onchange = e => upload(Array.from(e.target.files), "");
    $("#r2map").onchange = e => upload(Array.from(e.target.files), "map/");
  }
  async function renderAdvisorAdmin() {
    const box = $("#modadv"); if (!box) return; const d = await Cloud.adminAdvisor(); if (!box.isConnected) return;
    if (d.error) { box.textContent = d.error; return; }
    const st = d.stats, n = v => (v | 0).toLocaleString(I18N.locale());
    const when = at => at ? new Date(at.replace(" ", "T") + "Z").toLocaleDateString(I18N.locale(), { dateStyle: "medium" }) : "";
    box.innerHTML = `<p class="help" style="margin:0 0 6px">${T("Hoy: {0} informes ({1} / {2} del cupo compartido), {3} tokens de entrada, {4} de salida. Últimos 30 días: {5} informes de {6} usuarios, {7} / {8} tokens.", n(st.day.n), n(st.day.n), n(st.limits.globalDailyCap), n(st.day.tin), n(st.day.tout), n(st.month.n), n(st.month.users), n(st.month.tin), n(st.month.tout))}<br>${T("Modo: {0}", d.mode === "closed" ? T("con aprobación (solo cuentas aprobadas)") : T("abierto a quien tiene el juego"))} · ${T("Cuentas: {0}", Object.entries(st.access).map(([k, v]) => `${k} ${v}`).join(" · "))}</p>` +
      (d.requests.length ? d.requests.map(r => `<div class="row"><div class="n"><b>${esc(r.name || r.steamid)}</b> <span class="help">· <a href="https://steamcommunity.com/profiles/${esc(r.steamid)}" target="_blank" rel="noopener">${T("perfil")}</a> · ${r.owns === "owner" ? "✓ " + T("tiene el juego") : r.owns === "private" ? T("lista privada") : r.owns === "none" ? "✗ " + T("sin el juego") : T("sin comprobar")} · ${esc(r.contact || "")} · ${esc(when(r.at))}${r.note ? ` · ${esc(r.note)}` : ""}</span></div><div class="q"><button class="btn" data-adv="approve|${esc(r.steamid)}" title="${T("Activar")}">✓</button><button class="btn" data-adv="reject|${esc(r.steamid)}" title="${T("Denegar")}">✗</button></div></div>`).join("") : `<p class="help" style="margin:0">${T("Sin solicitudes pendientes.")}</p>`);
    box.onclick = async e => { const b = e.target.closest("[data-adv]"); if (!b) return; const [a, id] = b.dataset.adv.split("|"); b.disabled = true; await Cloud.adminAdvisorReview(id, a); renderAdvisorAdmin(); };
  }
  async function renderModQueue() {
    const q = $("#modq"); if (!q) return; const list = await Cloud.pending();
    q.innerHTML = list.length ? list.map(m => `<div class="row"><div class="n"><b>${esc(m.item || m.kind || T("marcador"))}</b> <span class="help">· ${esc(m.layer)} (${Math.round(m.x)}, ${Math.round(m.y)}) · ${esc(m.by || m.author)}</span>${m.note ? `<div class="help">${esc(m.note)}</div>` : ""}</div><button class="btn" data-rev="approve|${m.id}">✓</button><button class="btn" data-rev="reject|${m.id}">✗</button></div>`).join("") : T("No hay propuestas pendientes.");
    q.onclick = async e => { const b = e.target.closest("[data-rev]"); if (!b) return; const [a, id] = b.dataset.rev.split("|"); b.disabled = true; await Cloud.review(+id, a); renderModQueue(); };
  }
  // ---- the account's copy of the sheet (/api/sheet): what another device (the PC's browser or the desktop companion) uploaded.
  // A character whose stored sheet has more playtime than the one on screen is downloaded and replaces it, here and in tl.last.
  // Shared with the map (Cloud.watchSheets): one light check for every open tab, 1 → 5 min while nothing changes; a newer
  // upload found here or in another tab (tl.last via the storage event) re-paints the sheet in place.
  const SHEETS = Cloud.watchSheets({ busy: busyView, onFresh: (last, names) => {
    const chars = last.chars || []; for (const c of chars) P.restore(c);
    if (CUR && SAVE && !$("#app").hidden) refreshInPlace(chars); else showSave({ chars }, last.name, last.when);
    $("#foot").textContent = last.account ? T("Ficha de tu cuenta, subida el {0}", last.when) : `${last.name} · ${last.when} · ${T("última partida abierta en este navegador; usa \"Abrir otro .sl2\" para actualizar")}`;
    if (names.length) note(T("Ficha actualizada con lo último subido a tu cuenta ({0}).", names.join(", ")), true);
  } });
  const syncSheets = () => SHEETS.now();
  // the user is typing in a field or has the account/Drive sheet open: a refresh now would get in the way, so it waits
  function busyView() {
    if (OLD_SAVE) return true; // looking at an older save on purpose
    const a = document.activeElement; if (a && a !== document.body && a.matches("input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea, select")) return true;
    const sh = $("#sheet"); return !!(sh && !sh.hidden);
  }
  // Re-paints the open sheet with fresher data without moving the view: same tab and character, inventory filter and search
  // untouched, every <details> and glossary tip that was open stays open, and the scroll stays where it was.
  function refreshInPlace(chars) {
    const root = $("#app"), y = window.scrollY;
    const owner = el => { const a = el.parentElement && el.parentElement.closest("[id]"); return a ? a.id : ""; };
    const keyed = (els, f) => { const n = {}; return els.map(el => { const k = f(el); n[k] = (n[k] || 0) + 1; return [k + "#" + n[k], el]; }); };
    const dKey = d => owner(d) + "|" + (d.querySelector(":scope > summary") || d).textContent.replace(/[\d.,]+/g, "#").trim();
    const tKey = r => owner(r) + "|" + r.dataset.g;
    const opened = new Map(keyed([...root.querySelectorAll("details:not([data-q])")], dKey).map(([k, d]) => [k, d.open]));
    const tips = new Set(keyed([...root.querySelectorAll(".kvr.g, .bar.g")], tKey).filter(([, r]) => r.classList.contains("open")).map(([k]) => k));
    const inner = [...root.querySelectorAll("[id]")].filter(el => el.scrollTop > 0).map(el => [el.id, el.scrollTop]);
    SAVE = { chars }; const live = chars.filter(c => !c.error);
    const c = live.find(x => x.slot === CUR.slot) || live[0];
    $("#charSel").innerHTML = live.map(x => `<option value="${x.slot}">${esc(x.name || "Slot " + (x.slot + 1))} · ${x.level}</option>`).join(""); $("#charSel").value = c.slot;
    Shell.setChars(live.map(x => ({ slot: x.slot, name: x.name, level: x.level, className: x.className })), c.slot);
    DIARY.cache = {}; // the diary shows the session that just arrived
    c.soft = true; try { renderChar(c); } finally { delete c.soft; }
    for (const [k, d] of keyed([...root.querySelectorAll("details:not([data-q])")], dKey)) if (opened.has(k) && d.open !== opened.get(k)) d.open = opened.get(k);
    for (const [k, r] of keyed([...root.querySelectorAll(".kvr.g, .bar.g")], tKey)) if (tips.has(k) && !r.classList.contains("open")) r.click();
    for (const [id, top] of inner) { const el = document.getElementById(id); if (el) el.scrollTop = top; }
    window.scrollTo(0, y);
    autoAdvice(c);
  }
  $("#acct").addEventListener("click", openAcct);
  Cloud.init().then(() => { renderAcct(); driveAuto(); syncSheets().catch(() => {});
    if (Drive.state() && driveAllowed()) { if (Drive.hasToken()) { if (Drive.state().auto) driveSync({ quiet: true }); } else if (!CUR) { const m = $("#msg"); m.innerHTML = `<button class="lnk" id="drvGo">${T("Sincronizar la partida desde Google Drive")}</button>`; $("#drvGo").onclick = () => { m.textContent = ""; driveSync({ force: false }); }; } } /* a token needs a tap (Google's popup) */ if (CUR) { cloudSync(CUR); renderDiary(CUR); autoAdvice(CUR); } if (CUR && TAB === "advice") renderAdvice(CUR); if (!CUR && location.hash === "#status" && Cloud.user() && history.replaceState) { /* back from Steam login */ note(T("Sesión iniciada con Steam.")); } });

  // last file, if this browser kept it
  Icons.load({ onSite: n => { $("#iconsMsg").textContent = T("{0} iconos del sitio.", n); $("#iconsBtn").textContent = T("Añadir iconos"); }, onPack: n => { $("#iconsMsg").textContent = T("{0} iconos disponibles.", n); } }).then(() => { if (CUR) renderChar(CUR); });
  try {
    const last = JSON.parse(localStorage.getItem("tl.last") || "null");
    if (last && last.chars && last.chars.length) {
      for (const c of last.chars) P.restore(c);
      showSave({ chars: last.chars }, last.name, last.when);
      $("#foot").textContent = last.account ? T("Ficha de tu cuenta, subida el {0}", last.when) : `${last.name} · ${last.when} · ${T("última partida abierta en este navegador; usa \"Abrir otro .sl2\" para actualizar")}`;
    }
  } catch (e) {}
}

Promise.all([fetch("data/items.json").then(r => r.json()), fetch("data/flags.json").then(r => r.json()), fetch("data/reqs.json").then(r => r.ok ? r.json() : null).catch(() => null), fetch("data/unobtainable.json").then(r => r.ok ? r.json() : null).catch(() => null), fetch("gamedata/pickups_pos.json").then(r => r.ok ? r.json() : null).catch(() => null), fetch("gamedata/quests.json").then(r => r.ok ? r.json() : null).catch(() => null), fetch("gamedata/quest_locks.json").then(r => r.ok ? r.json() : null).catch(() => null), I18N.loadLoc()]).then(([db, fl, rq, un, pk, qs, ql]) => main(db, fl, rq, un, pk, self.Quests ? Quests.withLocks(qs, ql) : qs)).catch(e => { document.getElementById("msg").textContent = T("No se pudo cargar la base de datos de objetos: {0}", e.message); });
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});

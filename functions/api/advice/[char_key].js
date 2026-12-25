// GET  /api/advice/:char_key → cached report for the character (owner only)
// POST /api/advice/:char_key → regenerate if the summary changed (or {force:true}) and the cooldown/daily cap allow it;
//      {auto:true} is the browser kicking it off right after uploading a new save. One job per character at a time
//      (advice_jobs, created on the fly): a second request while one runs gets {running:true} and should poll GET.
//
// The report is produced by Claude from the character summary stored in the account (never the save file),
// the progress flags resolved to names, and a curated progression table (data/progression.json).
import { splitRouteBlock, cleanStops, stopIndex, putRoute } from "../../_routes.js";
import { handler, requireUser, json, bad, sha256, advisorEnabled } from "../../_lib.js";
import { getProfile, profileContext, profileKey } from "../../_profile.js";
import { noSpoil, loadFog } from "../../_spoilers.js";

// Limits that bound what the Claude key can cost (see docs/ARCHITECTURE.md → "Advisor access"): per character, per user, and for
// everybody together per day. Admins skip the per-user and global caps. 5.x models think by default and thinking counts
// toward max_tokens; the report itself is ~800 tokens.
// Lab of 2 Nov 2026 (tools/lab/results/2026-11-02): Opus 5.5 finishes in 2.5-4.3k output tokens and writes clearly better
// reports; Sonnet 5.5 spends 8k+ tokens thinking and often returns nothing. Hence Opus by default and a per-model budget.
const COOLDOWN_H = 1, DAILY_CAP = 5, GLOBAL_DAILY_CAP = 60;
const MAX_TOKENS_BY_MODEL = { "claude-opus-5-5": 8000, "claude-sonnet-5-5": 16000 }, MAX_TOKENS_DEFAULT = 12000;
const maxTokensFor = model => MAX_TOKENS_BY_MODEL[model] || MAX_TOKENS_DEFAULT;
const MAX_TOKENS = MAX_TOKENS_DEFAULT; // reported in ADVICE_LIMITS
export const ADVICE_LIMITS = { cooldownH: COOLDOWN_H, dailyCap: DAILY_CAP, globalDailyCap: GLOBAL_DAILY_CAP, maxTokens: MAX_TOKENS };
const DEFAULT_MODEL = "claude-opus-5-5";
const PROMPT_VERSION = 15; // 15: 54 more field bosses, repeated names labelled with their area, night-only bosses marked; 14: last grace rested at resolved through graces[].ent (before, it never matched and the line was missing); 13: spoiler-free mode (account switch users.nospoil): context filtered by the fog of war + rule; part of the hash; 12: key items that stay in the inventory after use carry what they open and whether its reward is already obtained (KEY_USES) + rule on keys and remembrance rewards; 11: key items already used or handed over (spentItems) in the context; 10: quest steps that can no longer be done ("x ya imposibles") in the context; 9: NPC quests (pilot, src/quests.js) in the context; 8: DLC blessings (Scadutree / Revered Spirit Ash levels) in the context; 7: player profile (functions/_profile.js) in the context and the hash + rule to follow it; 6: attack rating per weapon (AR, game params) + the game's scaling letters for the affinity; 5: equip load with/without load talismans + rule; 4: ```route block (stops for the map); 3: "Hoy en 1 hora" section + compact weapon list for big inventories // bump when SYSTEM/buildContext change: the cached report is then considered stale
const JOB_TTL_S = 300; // an attempt older than this is assumed dead whatever it says
const JOB_DEAD_S = 40; // an attempt that has not written its heartbeat (beat_at, every 10 s) for this long is dead: the Worker that ran it
// was evicted (it happens when the browser that started it goes away mid-stream). The job stays in the queue and the cron
// (worker/index.js → processQueue, every minute) runs it again, so the report is ready next time the page is opened.
const MAX_ATTEMPTS = 3; // the first run (the POST that asked for it) + 2 resumptions by the cron; then the job is dropped

const hashOf = async (summary, lang, profile, nospoil) => { const pk = profileKey(profile); return (await sha256((summary || "") + "|" + lang + "|p" + PROMPT_VERSION + (pk ? "|" + pk : "") + (nospoil ? "|ns" : ""))).slice(0, 16); };
// advice_jobs is the queue (one row per character): created on the fly, see db/schema.sql for the columns.
let jobsReady = false;
async function jobs(env) {
  if (jobsReady) return;
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS advice_jobs (char_key TEXT PRIMARY KEY, hash TEXT, lang TEXT, started_at TEXT NOT NULL)").run();
  for (const col of ["beat_at TEXT", "progress INTEGER", "steamid TEXT", "run_id TEXT", "attempts INTEGER NOT NULL DEFAULT 1"]) { try { await env.DB.prepare(`ALTER TABLE advice_jobs ADD COLUMN ${col}`).run(); } catch (e) {} }
  jobsReady = true;
}
const ageS = t => Math.round((Date.now() - Date.parse(t + "Z")) / 1000);
const isDead = j => ageS(j.started_at) > JOB_TTL_S || ageS(j.beat_at || j.started_at) > JOB_DEAD_S;
async function runningJob(context, ck) {
  await jobs(context.env);
  const j = await context.env.DB.prepare("SELECT hash, lang, started_at, beat_at, progress, steamid, attempts FROM advice_jobs WHERE char_key = ?").bind(ck).first();
  if (!j) return null;
  const dead = isDead(j);
  // a dead attempt with retries left (and an owner to bill it to: rows from before the queue have none) waits for the cron
  if (dead && (j.attempts >= MAX_ATTEMPTS || !j.steamid)) { await context.env.DB.prepare("DELETE FROM advice_jobs WHERE char_key = ?").bind(ck).run(); return null; }
  return { seconds: Math.max(0, ageS(j.started_at)), lang: j.lang, progress: dead ? 0 : j.progress || 0, queued: dead || undefined, attempt: j.attempts };
}

async function asset(context, path) {
  const url = new URL(path, context.request ? context.request.url : SITE);
  const r = await context.env.ASSETS.fetch(new Request(url)); if (!r.ok) throw new Error("asset " + path + " " + r.status); return r.json();
}
const decode = s => decodeURIComponent(s);
const SITE = "https://nextgrace.app/";

async function own(context, u, ck) {
  const row = await context.env.DB.prepare("SELECT char_key, owner, name, level, class, playtime, summary, updated_at FROM characters WHERE char_key = ?").bind(ck).first();
  if (!row) throw bad("unknown character; open the save while logged in first", 404);
  if (row.owner !== u.steamid) throw bad("not your character", 403);
  return row;
}

// ---- context for the model ---------------------------------------------
// Keys that stay in the inventory after being used: what they open and what it gives, so the advisor doesn't read
// "still has the key" as "hasn't opened it". Hand-written (own text), English item names as in the catalog.
const KEY_USES = {
  "Discarded Palace Key": { opens: "el cofre junto a Rennala en la Raya Lucaria Grand Library", gives: "Dark Moon Ring" },
};

// fog: spoiler-free mode (functions/_spoilers.js makeFog/loadFog) or null. When on, pending bosses and graces outside the areas
// the save has discovered, regions never visited, NPC quests not started and progression zones not reached are left out (and
// counted), and a header tells the model the rule (SYSTEM: "Modo sin spoilers").
export function buildContext(row, S, FLAGS, PROG, profile, fog) {
  const p = S.progress || {}; const gv = new Set(p.graces || []), bd = new Set(p.bosses || []);
  const bosses = FLAGS.bosses.map(b => ({ n: b.name, r: b.region, t: b.type, rem: b.rem, done: bd.has(b.id), src: b }));
  const byRegion = {}; for (const b of bosses) { (byRegion[b.r] = byRegion[b.r] || []).push(b); }
  const graceByRegion = {}; for (const g of FLAGS.graces) { const o = graceByRegion[g.region] = graceByRegion[g.region] || { done: 0, total: 0 }; o.total++; if (gv.has(g.id)) o.done++; }
  const lastGrace = S.lastGrace ? FLAGS.graces.find(g => g.ent && g.ent + 1000 === S.lastGrace) || FLAGS.graces.find(g => g.ent === S.lastGrace) : null; // the save stores the grace's BonfireWarpParam entity id + 1000 (flags.json graces[].ent)
  // Big inventories (a finished character owns 450 weapons) would cost 35k+ input tokens: keep what matters for advice —
  // upgraded, equipped or usable-and-scaling-with-the-build weapons — and summarise the rest by count.
  const all = (S.weapons || []).slice().sort((a, b) => b.lvl - a.lvl);
  let weapons = all, omitted = 0;
  if (all.length > 80) {
    const top = Object.entries(S.stats || {}).filter(([k]) => ["strength", "dexterity", "intelligence", "faith", "arcane"].includes(k)).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k]) => ({ strength: "str", dexterity: "dex", intelligence: "int", faith: "fai", arcane: "arc" })[k]);
    const eqNames = new Set([].concat((S.equipped || {}).rh || [], (S.equipped || {}).lh || []).filter(Boolean).map(n => n.replace(/\s*\+\d+$/, "")));
    const good = w => w.lvl > 0 || eqNames.has(w.n) || (w.use === "ok" && w.sc && top.some(k => /^[SAB]$/.test(w.sc[k] || "")));
    weapons = all.filter(good).slice(0, 120); omitted = all.length - weapons.length;
  }
  const ST = { str: "FUE", dex: "DES", int: "INT", fai: "FE", arc: "ARC" };
  const fmtW = w => `${w.n}${w.inf ? " (" + w.inf + ")" : ""} +${w.lvl}/${w.max}${w.stored ? " [cofre]" : ""}${w.ar ? " AR " + w.ar + (w.ar2 ? " (a dos manos " + w.ar2 + ")" : "") : ""}${w.req ? " {req " + Object.entries(w.req).filter(([, v]) => v).map(([k, v]) => ST[k] + v).join("/") + (w.sc ? "; esc " + Object.entries(w.sc).map(([k, v]) => ST[k] + ":" + v).join("/") : "") + "; " + (w.use === "ok" ? "usable" : w.use === "boost" ? "usable solo gracias a " + (w.via || "un bonus de equipo") : w.use === "2h" ? "solo a dos manos" : "NO usable, faltan " + (w.miss || "")) + "}" : ""}`;
  const lines = [];
  if (fog) lines.push(`# Modo sin spoilers ACTIVADO: el jugador no quiere saber nada que su partida aún no ha descubierto. Estos datos solo incluyen lo ya descubierto (zonas cerca de las gracias tocadas y de los jefes vencidos); lo pendiente fuera de ahí se ha quitado y solo se cuenta. No nombres zonas, jefes, PNJ ni objetos que no aparezcan aquí, aunque los conozcas.\n`);
  const prof = profileContext(profile); if (prof) lines.push(prof + "\n");
  lines.push(`# Personaje: ${row.name} — ${row.class} nivel ${row.level}, ${S.ng ? "NG+" + S.ng : "NG"}, ${Math.round((S.playtime || 0) / 3600)} h jugadas, ${S.deaths} muertes`);
  lines.push(`Atributos: ${Object.entries(S.stats || {}).map(([k, v]) => k + " " + v).join(", ")}. HP ${S.hp}, FP ${S.fp}, SP ${S.sp}.`);
  lines.push(`Frascos: carmesí ${S.flasks && S.flasks.crimson}, cerúleo ${S.flasks && S.flasks.cerulean}. Huecos de talismán: ${S.talismanSlots}. Runa mayor: ${S.equipped && S.equipped.greatRune || "ninguna"}${S.greatRuneActive ? " (activa)" : ""}. Nivel de arma de matchmaking: +${S.matchmakingWpnLvl}.`);
  if (S.blessings) lines.push(`DLC (Shadow of the Erdtree): Bendición del Árbol Umbrío ${S.blessings.scadutree}/20, Bendición de ceniza venerada ${S.blessings.revered}/10 (solo cuentan en el Reino de las Sombras).`);
  if (lastGrace) lines.push(`Última gracia de descanso: ${lastGrace.name} (${lastGrace.region}).`);
  const E = S.equipped || {}; const PH = new Set(["Unarmed", "Head", "Body", "Arms", "Legs"]); for (const k of ["rh", "lh", "talismans"]) E[k] = (E[k] || []).filter(x => x && !PH.has(x)); for (const k of ["head", "chest", "arms", "legs"]) if (PH.has(E[k])) E[k] = null;
  lines.push(`Equipado: mano derecha ${(E.rh || []).filter(Boolean).join(" / ") || "-"}; mano izquierda ${(E.lh || []).filter(Boolean).join(" / ") || "-"}; armadura ${[E.head, E.chest, E.arms, E.legs].filter(Boolean).join(", ") || "-"}; talismanes ${(E.talismans || []).filter(Boolean).join(", ") || "-"}; hechizos memorizados ${(S.spells || []).join(", ") || "-"}.`);
  lines.push(`\n# Armas en inventario (${all.length}${omitted ? `, se listan ${weapons.length}: las mejoradas, equipadas o usables con buen escalado; ${omitted} más sin mejorar omitidas` : ""}): ${weapons.map(fmtW).join("; ")}`);
  lines.push(`# Piedras de forja: ${Object.entries(S.stones || {}).map(([k, v]) => k.replace("Smithing Stone", "SS") + " ×" + v).join(", ") || "ninguna"}`);
  lines.push(`# Talismanes (${(S.talismans || []).length}): ${(S.talismans || []).join(", ")}`);
  if (S.armor && S.armor.length) { const SL = { head: "cabeza", chest: "torso", arms: "brazos", legs: "piernas" }; const fmtA = a => a.n + (a.w ? " (" + a.w + ")" : "") + (a.stored ? " [cofre]" : "");
    const L = S.load, loadTxt = L ? `. Carga de equipo actual: ${L.load}/${L.max}${L.pct != null ? ` = ${L.pct} %` : ""} (${L.roll})` + (L.base ? `; sin ${L.boosts.join(" + ")} sería ${L.load}/${L.base.max} = ${L.base.pct} % (${L.base.roll})` : "") : "";
    lines.push(`# Armaduras que posee (${S.armor.length} piezas, peso entre paréntesis)${loadTxt}: ` + ["head", "chest", "arms", "legs"].map(k => `${SL[k]}: ${S.armor.filter(a => a.s === k).map(fmtA).join(", ") || "-"}`).join("; ")); }
  lines.push(`# Hechizos/encantamientos que posee (${(S.spellsOwned || []).length}): ${(S.spellsOwned || []).join(", ")}`);
  lines.push(`# Cenizas (espíritus y de guerra) (${(S.ashes || []).length}): ${(S.ashes || []).slice(0, 80).join(", ")}`);
  const owned = new Set([].concat(S.keyItems || [], S.spentItems || [], S.talismans || [], S.spellsOwned || [], S.ashes || [], (S.weapons || []).map(w => w && (w.n || w.name || w))).filter(x => typeof x === "string").map(x => x.replace(/ \+\d+$/, "").toLowerCase()));
  const keyNote = k => { const u = KEY_USES[k]; if (!u) return k; const got = owned.has(u.gives.toLowerCase()); return `${k} (no se gasta al usarla; abre ${u.opens} → ${u.gives}: ${got ? "YA OBTENIDO, el cofre está abierto" : "aún no obtenido"})`; };
  lines.push(`# Objetos clave: ${(S.keyItems || []).map(keyNote).join(", ")}`);
  if (Array.isArray(S.spentItems) && S.spentItems.length) lines.push(`# Objetos clave ya usados o entregados (los consiguió; no le faltan): ${S.spentItems.join(", ")}`);
  lines.push(`\n# Progreso: gracias ${gv.size}/${FLAGS.graces.length}; jefes ${bosses.filter(b => b.done).length}/${bosses.length} (principales ${bosses.filter(b => b.t === "main" && b.done).length}/${bosses.filter(b => b.t === "main").length}); zonas de mapa reveladas ${(p.regions || []).length}.`);
  const quests = fog && Array.isArray(S.quests) ? S.quests.filter(q => q.st !== "new") : S.quests, qHidden = fog && Array.isArray(S.quests) ? S.quests.length - quests.length : 0;
  if (Array.isArray(quests) && quests.length) { const st = { done: "completada", on: "en curso", new: "sin empezar", failed: "fallida (ya no se puede completar)" };
    lines.push(`Misiones de NPC (seguimiento parcial, solo estos NPC; leído de los flags del save${fog ? "; solo el paso siguiente" : ""}): ${quests.map(q => `${q.npc} ${q.d}/${q.t} pasos${q.x ? ` (${q.x} ya imposible${q.x > 1 ? "s" : ""}, cuentan como cerrados)` : ""}, ${st[q.st] || q.st}${q.next ? ` — siguiente: ${q.next}${q.where ? ` (${q.where})` : ""}` : ""}`).join("; ")}.`); }
  if (qHidden) lines.push(`(${qHidden} misiones de NPC sin empezar ocultas por el modo sin spoilers.)`);
  const gReg = Object.entries(graceByRegion).filter(([r, o]) => !fog || o.done || fog.region(r)), gHid = Object.keys(graceByRegion).length - gReg.length;
  lines.push(`Gracias por región (descubiertas/total): ${gReg.map(([r, o]) => `${r} ${o.done}/${o.total}`).join("; ")}${gHid ? ` (${gHid} regiones aún sin descubrir, ocultas)` : ""}`);
  let bHid = 0; const bReg = Object.entries(byRegion).map(([r, bs]) => [r, fog ? bs.filter(b => { const ok = b.done || fog.boss(b.src); if (!ok) bHid++; return ok; }) : bs]).filter(([, bs]) => bs.length);
  lines.push(`Jefes por región [✓ vencido, ✗ pendiente; un nombre repetido lleva su zona entre paréntesis: úsalo entero en la ruta]: ${bReg.map(([r, bs]) => `${r}: ${bs.map(b => (b.done ? "✓" : "✗") + (b.src.label || b.n) + (b.rem ? "*" : "") + (!b.done && b.src.night ? " (solo de noche)" : "")).join(", ")}`).join(" | ")}${bHid ? ` (+${bHid} jefes pendientes en zonas aún sin descubrir, ocultos)` : ""}`);
  // spoiler-free: only the zones of the progression table the character has reached (a boss of it beaten or in the fog, or its region visited)
  const zones = fog ? PROG.zones.filter(z => fog.region(z.zone) || (z.bosses || []).some(n => { const b = bosses.find(x => x.n === n); return b && (b.done || fog.boss(b.src)); })) : PROG.zones;
  lines.push(`\n# Tabla de progresión orientativa (comunidad)${zones.length < PROG.zones.length ? ` (solo las zonas ya alcanzadas; ${PROG.zones.length - zones.length} más ocultas por el modo sin spoilers)` : ""}\n${PROG.note}\n` + zones.map(z => { const zb = fog ? z.bosses.filter(n => { const x = bosses.find(y => y.n === n); return x && (x.done || fog.boss(x.src)); }) : z.bosses; return `- ${z.zone}: nivel ${z.level}, arma ${z.wpn}. Jefes: ${zb.join(", ") || "(ocultos)"}. ${z.notes}`; }).join("\n"));
  lines.push(`Softcaps: ${Object.entries(PROG.softcaps).map(([k, v]) => k + " " + v).join("; ")}.`);
  lines.push(`Piedras: ${PROG.stones.normal} ${PROG.stones.somber} ${PROG.stones.bells}`);
  return lines.join("\n");
}

export const SYSTEM_EN = `You are a veteran Elden Ring advisor (base game and Shadow of the Erdtree). You receive a character's real state read from their save (attributes, gear, inventory, stones, bosses and graces) and an indicative progression table. Write, in English and in markdown, a short, concrete report for the NEXT play session. Rules:
- Base every piece of advice on the data you were given: quote levels, stones and bosses as they appear. Don't invent items the character doesn't have, and don't claim where they are unless it follows from the data.
- Each weapon may carry "AR N": its real attack rating now with the character's attributes and upgrade level, from the game's own numbers (and two-handed when it differs). Use it to compare weapons and to justify recommendations (e.g. "your X +12 does 412 vs 380 for Y"); the AR doesn't include status build-up (bleed, frost…) or weapon skills, so mention those separately when they matter.
- Each weapon carries in braces its real requirements, its scaling (letters) and whether the character can use it now ("usable", "two-handed only" or "NOT usable, missing STR+N…"): don't recommend NOT usable weapons unless you propose raising exactly those attributes; if a weapon is "usable only thanks to" a talisman or helm, say so (it depends on keeping it equipped), and prefer weapons that scale with the character's high attributes; if an upgrade isn't possible with the current stones, say which stone is missing and where it's usually found or which bell bearing unlocks it.
- The equip load comes computed (percentage and roll class: light < 30 %, medium < 70 %, heavy ≤ 100 %) already counting the load talismans worn; when it is light or medium, don't ask them to shed weight. If the class depends on a talisman (heavy without it), mention that in one sentence as a condition, not as a problem.
- If the context starts with a "Player profile" section ("Perfil del jugador"), it is how the player wants to play: follow it in every section and in the route (what to prioritise, what to skip, which risks to avoid), say in the "Where you are" section in one sentence how you took it into account, and never recommend something it rules out (e.g. leveling up for a low-level run, summons when they play without them). Their note may be in any language.
- Still holding a key doesn't mean it is unused: many keys aren't consumed. If the key's line says what it opens and that its reward is already obtained, don't send them to open it. Remembrance rewards are only obtained by trading the remembrance with Enia at the Roundtable Hold; if the remembrance is gone and they own the other option of that remembrance, they chose it: don't look for that reward in chests or in the world (they could get it by duplicating the remembrance at a Walking Mausoleum or in NG+).
- No story spoilers; naming areas, bosses and items is fine.
- If the context starts with "Modo sin spoilers ACTIVADO" (spoiler-free mode), the player wants to discover the game by themselves: name ONLY the areas, graces, bosses, NPCs and items that appear in the data, never others even if you know them (also in the route), and reveal nothing of the story. Vague hints are fine and welcome ("there is an optional boss near your last grace", "the north of this area is still unexplored"). Keep the same sections.
- Use exactly these sections (## headings): "Where you are", "What to level and why" (attributes and weapons, 3 weapons at most), "Next steps" (3–5, in order), "Challenges within reach" (bosses and optional areas reasonable for the level), "Things you may have missed" (pending items or graces in areas already explored), "Today in one hour" (what to do if the next session is only one hour long: one goal, the route, what to bring), and close with a "Note" line reminding this is guidance only.
- After the "Note" line, append the route of "Today in one hour" as a fenced block for the map, exactly in this form (3 to 8 stops, in visiting order; each name must be the exact English name of a site of grace, a boss or a map place; "why" is a short line): \`\`\`route\n[{"name":"Site of Grace or boss or place","why":"what to do there"}]\n\`\`\`
- Be direct and concise: about 350–500 words. No introduction or sign-off.`;
export const SYSTEM = `Eres un consejero veterano de Elden Ring (juego base y Shadow of the Erdtree). Recibes el estado real de un personaje leído de su partida (atributos, equipo, inventario, piedras, jefes y gracias) y una tabla orientativa de progresión. Escribe en español, en markdown, un informe breve y concreto para la PRÓXIMA sesión de juego. Reglas:
- Basa cada consejo en los datos recibidos: cita niveles, piedras y jefes tal como aparecen. No inventes objetos que el personaje no tiene ni afirmes dónde está si no se deduce de los datos.
- Cada arma puede llevar "AR N": su poder de ataque real ahora mismo con los atributos y el nivel de mejora del personaje, calculado con los números del propio juego (y a dos manos cuando cambia). Úsalo para comparar armas y justificar recomendaciones (p. ej. "tu X +12 hace 412 frente a 380 de Y"); el AR no incluye la acumulación de estados (sangrado, congelación…) ni las habilidades del arma, así que menciónalas aparte cuando importen.
- Cada arma lleva entre llaves sus requisitos reales, su escalado (letras) y si el personaje puede usarla ahora ("usable", "solo a dos manos" o "NO usable, faltan FUE+N…"): no recomiendes armas NO usables salvo que propongas subir justo esos atributos; si una arma es "usable solo gracias a" un talismán o casco, dilo (depende de llevarlo equipado), y prioriza las que escalen con los atributos altos del personaje; si una mejora no es posible con las piedras actuales, di qué piedra falta y dónde suele conseguirse o qué bell bearing la desbloquea.
- La carga de equipo viene calculada (porcentaje y clase de rodar: light < 30 %, medium < 70 %, heavy ≤ 100 %) ya contando los talismanes de carga que lleva; si está en light o medium, no le pidas bajar peso. Si la clase depende de un talismán (sin él pasaría a heavy), menciónalo en una frase como condición, no como problema.
- Si el contexto empieza con una sección "Perfil del jugador", es cómo quiere jugar: síguela en todas las secciones y en la ruta (qué priorizar, qué saltarse, qué riesgos evitar), di en "Dónde estás" en una frase cómo la has tenido en cuenta, y nunca recomiendes algo que excluye (p. ej. subir de nivel en una partida a nivel bajo, invocaciones si juega sin ellas).
- Tener todavía una llave no significa que falte usarla: muchas no se gastan. Si junto a la llave se indica qué abre y que su recompensa ya está obtenida, no le mandes a abrirla. Las recompensas de los recuerdos (remembrances) solo se consiguen canjeando el recuerdo con Enia en la Roundtable Hold; si el recuerdo ya no está y tiene la otra opción de ese recuerdo, la eligió: no busques esa recompensa en cofres ni en el mundo (podría conseguirla duplicando el recuerdo en un Walking Mausoleum o en NG+).
- No reveles tramas ni giros de historia; sí puedes nombrar zonas, jefes y objetos.
- Si el contexto empieza con "Modo sin spoilers ACTIVADO", el jugador quiere descubrir el juego por sí mismo: nombra SOLO las zonas, gracias, jefes, PNJ y objetos que aparecen en los datos, nunca otros aunque los conozcas (tampoco en la ruta), y no cuentes nada de la historia. Las pistas vagas sí valen y ayudan («hay un jefe opcional cerca de tu última gracia», «el norte de esta zona sigue sin explorar»). Mantén las mismas secciones.
- Usa exactamente estas secciones (## títulos): "Dónde estás", "Qué subir y por qué" (atributos y armas, máximo 3 armas), "Siguientes pasos" (3-5, ordenados), "Retos a tu alcance" (jefes y zonas opcionales razonables para el nivel), "Cosas que se te pueden haber pasado" (objetos o gracias pendientes en zonas ya recorridas), "Hoy en 1 hora" (qué hacer si la próxima sesión dura solo una hora: un objetivo, la ruta y qué llevar), y cierra con una línea "Aviso" recordando que es orientativo.
- Tras la línea "Aviso", añade la ruta de "Hoy en 1 hora" como bloque para el mapa, exactamente así (de 3 a 8 paradas en orden de visita; cada nombre debe ser el nombre exacto en inglés de una gracia, un jefe o un lugar del mapa; "why" es una línea corta): \`\`\`route\n[{"name":"Gracia o jefe o lugar","why":"qué hacer allí"}]\n\`\`\`
- Sé directo y conciso: unas 350-500 palabras. Sin introducción ni despedida.`;

// Streams the model's answer (SSE) so neither leg of the connection sits idle; onBeat is called as deltas arrive.
async function generate(context, row, S, onBeat, lang, profile, nospoil) {
  const [FLAGS, PROG] = await Promise.all([asset(context, "/data/flags.json"), asset(context, "/data/progression.json")]);
  const ctx = buildContext(row, S, FLAGS, PROG, profile, nospoil ? await loadFog(context.env, S, FLAGS) : null) + (lang === "en" ? "\n\n(Notes in the data above are in Spanish; answer in English.)" : "");
  const model = context.env.ADVICE_MODEL || DEFAULT_MODEL;
  if (context.env.ADVICE_MOCK) { await new Promise(r => setTimeout(r, 1500)); return { text: "## Dónde estás\n(mock) " + ctx.slice(0, 200) + "\n\nAviso: orientativo.\n\n```route\n[{\"name\":\"Gatefront\",\"why\":\"empezar aquí\"},{\"name\":\"Grace: Stormhill Shack\",\"why\":\"activar la gracia\"},{\"name\":\"Margit, the Fell Omen\",\"why\":\"jefe a tu alcance\"},{\"name\":\"Sitio inventado\",\"why\":\"no existe\"}]\n```", model: "mock", usage: null, ctx }; }
  if (!context.env.ANTHROPIC_API_KEY) throw bad("advisor not configured (ANTHROPIC_API_KEY)", 503);
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST", headers: { "content-type": "application/json", "x-api-key": context.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model, max_tokens: maxTokensFor(model), stream: true, system: lang === "en" ? SYSTEM_EN : SYSTEM, messages: [{ role: "user", content: ctx }] }),
  });
  if (!r.ok) { const data = await r.json().catch(() => ({})); throw bad("model error: " + (data.error && data.error.message || r.status), 502); }
  let text = "", usage = { input_tokens: null, output_tokens: null }, stop = null, buf = "";
  const reader = r.body.getReader(), dec = new TextDecoder();
  const handle = line => {
    if (!line.startsWith("data:")) return; let ev; try { ev = JSON.parse(line.slice(5).trim()); } catch (e) { return; }
    if (ev.type === "content_block_delta" && ev.delta && ev.delta.type === "text_delta") text += ev.delta.text;
    else if (ev.type === "message_start" && ev.message && ev.message.usage) usage.input_tokens = ev.message.usage.input_tokens;
    else if (ev.type === "message_delta") { if (ev.usage) usage.output_tokens = ev.usage.output_tokens; if (ev.delta) stop = ev.delta.stop_reason; }
    else if (ev.type === "error") throw bad("model error: " + (ev.error && ev.error.message || "stream error"), 502);
    if (onBeat) onBeat(text.length);
  };
  for (;;) { const { value, done } = await reader.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i; while ((i = buf.indexOf("\n")) >= 0) { handle(buf.slice(0, i).trim()); buf = buf.slice(i + 1); } }
  if (buf.trim()) handle(buf.trim());
  text = text.trim();
  if (!text) throw bad(`empty report (model ${model}, stop_reason ${stop || "?"})`, 502);
  return { text, model, usage };
}

async function usage(context, steamid) {
  const row = await context.env.DB.prepare("SELECT COUNT(*) AS n FROM advice_log WHERE steamid = ? AND created_at > datetime('now', '-1 day')").bind(steamid).first();
  return row ? row.n : 0;
}
async function usageAll(context) {
  const row = await context.env.DB.prepare("SELECT COUNT(*) AS n FROM advice_log WHERE created_at > datetime('now', '-1 day')").first();
  return row ? row.n : 0;
}

export const onRequestGet = handler(async context => {
  const u = await requireUser(context); const ck = decode(context.params.char_key);
  const lang = new URL(context.request.url).searchParams.get("lang") === "en" ? "en" : "es";
  if (new URL(context.request.url).searchParams.get("ctx")) { // the context the advisor would get, as text, for "ask an AI yourself" (no model call, so no gate: it is the user's own data)
    const row = await own(context, u, ck); const S = JSON.parse(row.summary || "{}");
    const [FLAGS, PROG] = await Promise.all([asset(context, "/data/flags.json"), asset(context, "/data/progression.json")]);
    const a = await context.env.DB.prepare("SELECT text, created_at FROM advice WHERE char_key = ?").bind(ck).first();
    const fog = (await noSpoil(context.env, u.steamid)) ? await loadFog(context.env, S, FLAGS) : null;
    return json({ context: buildContext(row, S, FLAGS, PROG, await getProfile(context.env, ck), fog), nospoil: !!fog, advice: a ? a.text : null, adviceAt: a ? a.created_at : null });
  }
  if (!advisorEnabled(u, context.env)) return json({ enabled: false, advisor: u.advisor, configured: !!(context.env.ANTHROPIC_API_KEY || context.env.ADVICE_MOCK) });
  const row = await own(context, u, ck);
  const a = await context.env.DB.prepare("SELECT text, model, hash, created_at FROM advice WHERE char_key = ?").bind(ck).first();
  const hash = await hashOf(row.summary, lang, await getProfile(context.env, ck), !!u.nospoil);
  const used = await usage(context, u.steamid);
  const stale = !a || a.hash !== hash;
  const cool = a ? Math.max(0, COOLDOWN_H * 3600 - (Date.now() - Date.parse(a.created_at + "Z")) / 1000) : 0;
  const running = await runningJob(context, ck);
  const globalUsed = u.role === "admin" ? 0 : await usageAll(context);
  return json({ enabled: true, advice: a ? { text: a.text, model: a.model, created_at: a.created_at } : null, stale, running, cooldown: Math.round(cool), used, cap: DAILY_CAP, globalFull: globalUsed >= GLOBAL_DAILY_CAP, configured: !!(context.env.ANTHROPIC_API_KEY || context.env.ADVICE_MOCK) });
});

export const onRequestPost = handler(async context => {
  const u = await requireUser(context); const ck = decode(context.params.char_key);
  if (!advisorEnabled(u, context.env)) return bad("advisor not enabled for this account", 403);
  const row = await own(context, u, ck);
  let S; try { S = JSON.parse(row.summary || "{}"); } catch (e) { S = {}; }
  if (!S.weapons) return bad("summary too old: open the save again while logged in", 409);
  let body = {}; try { body = await context.request.json(); } catch (e) {}
  const lang = body.lang === "en" ? "en" : "es";
  const profile = await getProfile(context.env, ck), nospoil = !!u.nospoil;
  const hash = await hashOf(row.summary, lang, profile, nospoil);
  const a = await context.env.DB.prepare("SELECT text, model, hash, created_at FROM advice WHERE char_key = ?").bind(ck).first();
  if (a && a.hash === hash && !body.force) return json({ advice: { text: a.text, model: a.model, created_at: a.created_at }, unchanged: true });
  const running = await runningJob(context, ck);
  if (running) return json({ running });
  if (a && (Date.now() - Date.parse(a.created_at + "Z")) < COOLDOWN_H * 3600e3 && u.role !== "admin") return bad(`wait ${COOLDOWN_H} h between reports`, 429);
  const used = await usage(context, u.steamid);
  if (used >= DAILY_CAP && u.role !== "admin") return bad("daily cap reached", 429);
  if (u.role !== "admin" && (await usageAll(context)) >= GLOBAL_DAILY_CAP) return bad("global daily cap reached", 429);
  // Long job (30-120 s): answer as a newline-delimited stream with heartbeats so proxies and mobile browsers keep the connection; last line is the result.
  // The job is queued in D1 first: if this Worker dies (the page was closed mid-stream) the cron picks it up and finishes it.
  const { readable, writable } = new TransformStream(); const w = writable.getWriter(), enc = new TextEncoder();
  const send = obj => w.write(enc.encode(JSON.stringify(obj) + "\n")).catch(() => {});
  const runId = crypto.randomUUID();
  await context.env.DB.prepare("INSERT INTO advice_jobs (char_key, hash, lang, started_at, beat_at, progress, steamid, run_id, attempts) VALUES (?, ?, ?, datetime('now'), datetime('now'), 0, ?, ?, 1) ON CONFLICT(char_key) DO UPDATE SET hash = excluded.hash, lang = excluded.lang, started_at = datetime('now'), beat_at = datetime('now'), progress = 0, steamid = excluded.steamid, run_id = excluded.run_id, attempts = 1").bind(ck, hash, lang, u.steamid, runId).run();
  const job = (async () => {
    const beat = Date.now(); const hb = setInterval(() => send({ beat: Math.round((Date.now() - beat) / 1000) }), 4000);
    try {
      const g = await runJob(context, { ck, steamid: u.steamid, lang, runId, row, S, profile, nospoil, hash }, n => send({ progress: n }));
      await send(g.stored === false ? { error: "superseded by another run" } : { advice: { text: g.text, model: g.model, created_at: new Date().toISOString().slice(0, 19).replace("T", " ") }, usage: g.usage, ctx: context.env.ADVICE_MOCK ? g.ctx : undefined });
    } catch (e) {
      await send({ error: await errText(e) });
    } finally { clearInterval(hb); try { await w.close(); } catch (e) {} }
  })();
  if (context.waitUntil) context.waitUntil(job);
  return new Response(readable, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" } });
});

const errText = async e => { let msg = e && e.message || String(e); if (e instanceof Response) { try { msg = (await e.json()).error || msg; } catch (x) { msg = e.statusText || msg; } } return msg; };

// One attempt of a queued job: generate, then store the report, the route and the log line — only if this attempt still owns
// the job (run_id), so a run the cron replaced cannot overwrite the newer one. Heartbeat in D1 (beat_at, progress) every 10 s
// so the GET and the cron can tell a live attempt from a dead one. The job row is deleted at the end, success or not: only an
// attempt that dies silently (evicted Worker) is left for the cron.
async function runJob(context, { ck, steamid, lang, runId, row, S, profile, nospoil, hash }, onProgress) {
  const DB = context.env.DB; let last = 0;
  const db = setInterval(() => { DB.prepare("UPDATE advice_jobs SET beat_at = datetime('now'), progress = ? WHERE char_key = ? AND run_id = ?").bind(last, ck, runId).run().catch(() => {}); }, 10000);
  try {
    const g = await generate(context, row, S, n => { if (n - last > 400) { last = n; if (onProgress) onProgress(n); } }, lang, profile, nospoil);
    const mine = await DB.prepare("SELECT 1 FROM advice_jobs WHERE char_key = ? AND run_id = ?").bind(ck, runId).first();
    if (!mine) return Object.assign(g, { stored: false });
    const split = splitRouteBlock(g.text); g.text = split.text; // the ```route block goes to the routes table, not into the report
    if (split.stops) { try { const stops = cleanStops(await stopIndex(context), split.stops); await putRoute(context.env, ck, steamid, { title: lang === "en" ? "Today in one hour" : "Hoy en 1 hora", stops, source: "advisor" }); } catch (e) { console.error("route block rejected", e && e.message); } }
    await DB.batch([
      DB.prepare("INSERT INTO advice (char_key, hash, model, text, created_at) VALUES (?, ?, ?, ?, datetime('now')) ON CONFLICT(char_key) DO UPDATE SET hash = excluded.hash, model = excluded.model, text = excluded.text, created_at = datetime('now')").bind(ck, hash, g.model, g.text),
      DB.prepare("INSERT INTO advice_log (steamid, char_key, model, in_tokens, out_tokens) VALUES (?, ?, ?, ?, ?)").bind(steamid, ck, g.model, g.usage ? g.usage.input_tokens : null, g.usage ? g.usage.output_tokens : null),
      DB.prepare("DELETE FROM advice_jobs WHERE char_key = ? AND run_id = ?").bind(ck, runId),
    ]);
    return g;
  } catch (e) {
    // a model error is final (the page shows it, or the cron logs it): no retry loop on the Claude key
    try { await DB.prepare("DELETE FROM advice_jobs WHERE char_key = ? AND run_id = ?").bind(ck, runId).run(); } catch (x) {}
    throw e;
  } finally { clearInterval(db); }
}

// Cron (every minute, wrangler.toml [triggers]): resume the jobs whose attempt died (no heartbeat for JOB_DEAD_S) and drop the
// ones out of attempts. A resumed job uses the character's current summary, profile and spoiler-free switch, so the report matches the latest save.
export async function processQueue(env, { limit = 3 } = {}) {
  await jobs(env);
  const { results } = await env.DB.prepare("SELECT char_key, hash, lang, started_at, beat_at, steamid, run_id, attempts FROM advice_jobs ORDER BY started_at LIMIT 20").all();
  const done = [];
  for (const j of results || []) {
    if (!isDead(j)) continue;
    if (j.attempts >= MAX_ATTEMPTS || !j.steamid) { await env.DB.prepare("DELETE FROM advice_jobs WHERE char_key = ? AND run_id IS ?").bind(j.char_key, j.run_id).run(); done.push({ ck: j.char_key, dropped: true }); continue; }
    if (done.filter(d => !d.dropped).length >= limit) break;
    const runId = crypto.randomUUID();
    const claim = await env.DB.prepare("UPDATE advice_jobs SET run_id = ?, attempts = attempts + 1, started_at = datetime('now'), beat_at = datetime('now'), progress = 0 WHERE char_key = ? AND run_id IS ?").bind(runId, j.char_key, j.run_id).run();
    if (!claim.meta || !claim.meta.changes) continue; // another cron run got it
    done.push({ ck: j.char_key, run: runId });
  }
  // run the claimed jobs in parallel: each is mostly waiting on the model
  const context = { env, request: null };
  await Promise.all(done.filter(d => d.run).map(async d => {
    try {
      const row = await env.DB.prepare("SELECT char_key, owner, name, level, class, playtime, summary, updated_at FROM characters WHERE char_key = ?").bind(d.ck).first();
      const j = await env.DB.prepare("SELECT lang, steamid FROM advice_jobs WHERE char_key = ? AND run_id = ?").bind(d.ck, d.run).first();
      if (!row || !j || row.owner !== j.steamid) { await env.DB.prepare("DELETE FROM advice_jobs WHERE char_key = ? AND run_id = ?").bind(d.ck, d.run).run(); d.error = "character gone"; return; }
      let S; try { S = JSON.parse(row.summary || "{}"); } catch (e) { S = {}; }
      const profile = await getProfile(env, d.ck), nospoil = await noSpoil(env, j.steamid);
      const g = await runJob(context, { ck: d.ck, steamid: j.steamid, lang: j.lang, runId: d.run, row, S, profile, nospoil, hash: await hashOf(row.summary, j.lang, profile, nospoil) });
      d.ok = g.stored !== false;
    } catch (e) { d.error = await errText(e); console.error("advice queue", d.ck, d.error); }
  }));
  return done;
}

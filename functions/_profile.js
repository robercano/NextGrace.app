// Player profile per character: how the player wants to play (speedrun, completionist, no-hit, permadeath…) plus a free note.
// The advisor reads it (buildContext → "Perfil del jugador") and steers the report and its route accordingly; it is part of
// the report's cache hash, so changing it makes the report stale. Stored in D1 `profiles` (created on the fly, like routes).
// Shape: { tags: [id…] (known ids only), note: string (≤ NOTE_MAX) }.

export const NOTE_MAX = 300;

// id → labels for the UI and the guidance the model gets (Spanish, like the rest of the context). Order = order on screen.
export const PROFILES = [
  { id: "completionist", es: "Completista", en: "Completionist",
    g: "quiere conseguirlo todo (objetos, gracias, jefes opcionales, misiones de PNJ). Prioriza lo pendiente en zonas ya abiertas antes de avanzar y AVISA SIEMPRE antes de un jefe o una decisión que cierre una misión o deje objetos fuera de alcance en esta partida." },
  { id: "speedrun", es: "Speedrunner", en: "Speedrunner",
    g: "quiere llegar al final lo antes posible. Solo jefes obligatorios y desvíos que ahorren tiempo o den mucho poder por minuto (piedras para el arma principal, Golden Seeds en ruta, talismanes clave); sáltate mazmorras opcionales y coleccionables. Rutas cortas y directas." },
  { id: "nohit", es: "Sin recibir golpes (0-hit)", en: "No-hit",
    g: "juega a no recibir ni un golpe. Prioriza equipo y hechizos que reduzcan el riesgo (alcance, distancia, parry/escudo, armas rápidas de recuperación corta), propone un orden de jefes de patrones más legibles antes de los erráticos y señala los ataques más peligrosos a practicar; no valores la defensa ni la vida como solución." },
  { id: "permadeath", es: "Permadeath (una vida)", en: "Permadeath (one life)",
    g: "si muere, la partida acaba. La seguridad manda: sobrenivelar antes de cada jefe, Vigor alto, evitar caídas mortales, trampas, emboscadas y agarres de muerte instantánea hasta tener margen, y en cada parada de la ruta nombrar el peligro concreto. Nunca propongas un reto por encima de su nivel." },
  { id: "maxdamage", es: "Daño máximo por golpe", en: "Max damage per hit",
    g: "busca el golpe más fuerte posible. Prioriza subir el arma principal al máximo, llevar los atributos de escalado a sus softcaps, y los talismanes, buffs y cenizas de guerra que multiplican el daño; compara armas por AR y por golpe cargado/a dos manos." },
  { id: "lowlevel", es: "Nivel bajo / RL1", en: "Low level / RL1",
    g: "juega sin subir de nivel (o lo mínimo). No recomiendes subir atributos; el poder viene de mejorar armas, talismanes, cenizas, Golden Seeds y Sacred Tears, y las runas van a piedras y objetos." },
  { id: "nosummons", es: "Sin invocaciones", en: "No summons",
    g: "no usa invocaciones de otros jugadores ni de PNJ en los jefes; no las propongas." },
  { id: "noashes", es: "Sin cenizas de espíritu", en: "No spirit ashes",
    g: "no usa cenizas de espíritu; no las propongas ni gastes Gloveworts en ellas." },
  { id: "story", es: "Historia y exploración tranquila", en: "Story and relaxed exploration",
    g: "juega por descubrir el mundo y las historias, sin prisa ni optimización. Propón zonas y misiones de PNJ con buen ritmo (sin destripar la trama) y no le agobies con números." },
  { id: "pvp", es: "PvP / invasiones", en: "PvP / invasions",
    g: "prepara el personaje para PvP. Cuida el nivel y el nivel de arma de emparejamiento (no los dispares sin querer), propone builds viables en PvP y lo que le falta para invadir o ser invocado." },
];
const BY_ID = new Map(PROFILES.map(p => [p.id, p]));

/** Keeps only known tags (deduplicated, in catalogue order) and a trimmed single-paragraph note. */
export function cleanProfile(p) {
  p = p && typeof p === "object" ? p : {};
  const want = new Set(Array.isArray(p.tags) ? p.tags.map(String) : []);
  const tags = PROFILES.map(x => x.id).filter(id => want.has(id));
  const note = String(p.note || "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, NOTE_MAX);
  return { tags, note };
}
export const isEmpty = p => !p || (!(p.tags && p.tags.length) && !p.note);
/** Stable string for the advice cache hash ("" when there is no profile, so reports without one keep their hash shape). */
export const profileKey = p => isEmpty(p) ? "" : JSON.stringify(cleanProfile(p));

/** The section the model reads. Empty string when there is no profile. */
export function profileContext(p) {
  if (isEmpty(p)) return "";
  const lines = [`# Perfil del jugador (cómo quiere jugar; adapta TODO el informe y la ruta a esto)`];
  for (const id of p.tags || []) { const x = BY_ID.get(id); if (x) lines.push(`- ${x.es}: ${x.g}`); }
  if (p.note) lines.push(`- Nota del jugador, con sus palabras: «${p.note}»`);
  if ((p.tags || []).length > 1) lines.push(`Si dos perfiles chocan, gana el más restrictivo (p. ej. permadeath antes que speedrun) y dilo en una frase.`);
  return lines.join("\n");
}

/** Catalogue for the UI in one language. */
export const profileOptions = lang => PROFILES.map(p => ({ id: p.id, label: lang === "en" ? p.en : p.es }));

let ready = false;
export async function ensureProfiles(env) {
  if (ready) return;
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS profiles (char_key TEXT PRIMARY KEY, owner TEXT NOT NULL, json TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')))").run();
  ready = true;
}
export async function getProfile(env, ck) {
  await ensureProfiles(env);
  const row = await env.DB.prepare("SELECT json, updated_at FROM profiles WHERE char_key = ?").bind(ck).first();
  if (!row) return null;
  let p = null; try { p = cleanProfile(JSON.parse(row.json)); } catch (e) { return null; }
  return isEmpty(p) ? null : Object.assign(p, { updated_at: row.updated_at });
}
export async function putProfile(env, ck, owner, p) {
  await ensureProfiles(env); p = cleanProfile(p);
  if (isEmpty(p)) { await env.DB.prepare("DELETE FROM profiles WHERE char_key = ?").bind(ck).run(); return null; }
  await env.DB.prepare("INSERT INTO profiles (char_key, owner, json, updated_at) VALUES (?, ?, ?, datetime('now')) ON CONFLICT(char_key) DO UPDATE SET json = excluded.json, updated_at = datetime('now')").bind(ck, owner, JSON.stringify(p)).run();
  return getProfile(env, ck);
}

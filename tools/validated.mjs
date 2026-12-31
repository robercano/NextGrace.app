#!/usr/bin/env node
// What Rob has tested in the game and approved must not change by accident: tests/validated.json keeps a fingerprint of each of
// those texts and map pins, and the test "validated by Rob" (tests/api.test.mjs) fails when one differs.
//   node tools/validated.mjs                      what differs now (exit 1 if anything does)
//   node tools/validated.mjs --accept "<name>"    record the current state of that item, boss page or blessing (by name or id) —
//                                                 only when Rob asked for the change or has confirmed the new version
// Only hashes are stored: the positions come from the private assets repo (checked out next to this one, or NEXTGRACE_ASSETS).
// Without it the pins are skipped (`pins: false`), so run this with both repos after touching map data.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), ".."), LOCK = join(ROOT, "tests/validated.json");
const ASSETS = process.env.NEXTGRACE_ASSETS || resolve(ROOT, "../nextgrace-assets");
const read = (base, f) => JSON.parse(readFileSync(join(base, f), "utf8"));
const hash = v => createHash("sha256").update(JSON.stringify(v)).digest("hex").slice(0, 16);

/** Where the map pins each item, {id: [[x, y, layer]…]}: runs map.html's own code, so a change there counts too. */
function mapPins() {
  const html = readFileSync(join(ROOT, "map.html"), "utf8"), a = html.indexOf("  const PICKUPS = PK"), b = html.indexOf("  // the Twin Maiden Husks sell a dead");
  if (a < 0 || b < a) throw new Error("tools/validated.mjs: map.html's item placement block has moved; update the two markers here");
  const g = f => read(ASSETS, "gamedata/" + f + ".json"), DB = read(ROOT, "data/items.json"), id = s => s;
  const o = new Function("DB", "P", "GPOS", "PK", "NPCG", "SPOTS", "T", "wl", "I18N", html.slice(a, b) + "\nreturn { PICKUPS, PICK_IDS, SPOT, P };")(
    DB, read(ROOT, "data/places.json"), g("graces_pos"), g("pickups_pos"), g("npcguide"), g("item_spots"), id, id, { lang: "es" });
  return k => (o.PICK_IDS.has(+k) ? o.PICKUPS.filter(p => p.items.some(i => i.id === +k)) : o.SPOT.has(+k) ? o.SPOT.get(+k).map(([x, y, layer]) => ({ x, y, layer }))
    : (o.P.items[k] || []).map(i => o.P.places[i]).filter(p => !p.region)).map(p => [Math.round(p.x), Math.round(p.y), p.layer]).sort((p, q) => p[0] - q[0] || p[1] - q[1]);
}

/** Current fingerprints of everything approved: { "text:<id>" | "loc:<id>" | "pin:<id>" | "boss:<id>" | "bless:<flag>": [name, hash] }. */
export function current(lock) {
  const items = read(ROOT, "data/items.json").items, obtain = read(ROOT, "data/obtain.json").items, pages = read(ROOT, "data/pages.json"), bless = read(ROOT, "data/overrides/blessings.json");
  const flags = read(ROOT, "data/flags.json"), pins = existsSync(join(ASSETS, "gamedata/pickups_pos.json")) ? mapPins() : null, out = {};
  for (const [id, o] of Object.entries(obtain)) if (o.status === "ok") {
    out["text:" + id] = [o.n, hash([o.en, o.es])]; if (pins) out["pin:" + id] = [o.n, hash(pins(id))]; }
  for (const [id, p] of Object.entries(pages.boss)) if (p.status === "ok") out["boss:" + id] = [(flags.bosses.find(b => String(b.id) === id) || {}).name || id, hash(p)];
  // approved things that carry no status of their own: listed by hand in the lock
  for (const k of Object.keys(lock)) { const [kind, id] = k.split(":");
    if (kind === "loc" && items[id]) out[k] = [items[id].n, hash(items[id].loc)];
    if (kind === "bless" && bless[id]) out[k] = [lock[k][0], hash(bless[id])]; }
  return { now: out, pins: !!pins };
}

/** Differences with the lock, as sentences; [] = everything Rob approved is as he approved it. */
export function check() {
  const lock = read(ROOT, "tests/validated.json").approved, { now, pins } = current(lock), bad = [];
  for (const [k, [n, h]] of Object.entries(lock)) { if (k.startsWith("pin:") && !pins) continue;
    if (!now[k]) bad.push(`${n} (${k}): approved by Rob, now missing or back to draft`); else if (now[k][1] !== h) bad.push(`${n} (${k}): changed after Rob approved it`); }
  for (const [k, [n]] of Object.entries(now)) if (!lock[k]) bad.push(`${n} (${k}): marked ok but not in tests/validated.json (node tools/validated.mjs --accept "${n}")`);
  return { bad, pins, total: Object.keys(lock).length };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf("--accept");
  if (i > 0) {
    const who = process.argv[i + 1], file = JSON.parse(readFileSync(LOCK, "utf8")), { now, pins } = current(file.approved); let n = 0;
    if (!who) throw new Error("--accept needs a name or an id");
    const hit = (k, name) => name === who || k.split(":")[1] === who;
    for (const [k, [name]] of Object.entries(file.approved)) if (hit(k, name) && !now[k] && (pins || !k.startsWith("pin:"))) { delete file.approved[k]; n++; console.log("no longer approved:", name, k); }
    for (const [k, v] of Object.entries(now)) if (hit(k, v[0]) && JSON.stringify(file.approved[k]) !== JSON.stringify(v)) { file.approved[k] = v; n++; console.log("recorded:", v[0], k); }
    if (!pins) console.log("pins not recorded: nextgrace-assets is not checked out next to this repo");
    writeFileSync(LOCK, `{\n "_doc": ${JSON.stringify(file._doc)},\n "approved": {\n${Object.entries(file.approved).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(",\n")}\n }\n}\n`);
    if (!n) console.log("nothing to record for", who);
  } else { const r = check(); console.log(r.bad.length ? r.bad.join("\n") : `${r.total} approved texts and pins as Rob left them`, r.pins ? "" : "(pins skipped: no nextgrace-assets)"); process.exit(r.bad.length ? 1 : 0); }
}

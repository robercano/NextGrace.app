// Browser tests (Playwright, Chromium) against the local Worker from tests/run.sh. They need a real save: TEST_SAVE=path/to/ER0000.sl2
// (saves are private, never committed), so they run locally, not in CI. Uses the test-admin session from tests/seed.sql.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright"); // require() also finds a global install (NODE_PATH)

const BASE = process.env.BASE || "http://127.0.0.1:8797", SAVE = process.env.TEST_SAVE, COOKIE = process.env.TEST_STEAMID ? "test-save" : "test-admin";
let browser, ctx, page, errors;
const quiet = () => errors.filter(e => !/agent-proxy|fonts\.|cdnjs|Allowed|For details|workers\.cloudflare|favicon/.test(e));

before(async () => {
  browser = await chromium.launch(); ctx = await browser.newContext({ viewport: { width: 420, height: 860 }, locale: "es-ES" });
  await ctx.addCookies([{ name: "tl_session", value: COOKIE, url: BASE }]);
  page = await ctx.newPage(); errors = []; page.on("pageerror", e => errors.push(e.message));
});
after(async () => { await browser.close(); });

test("sheet: the save loads, the characters appear in the drawer, the tabs render", async () => {
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  await page.setInputFiles("#file", SAVE); await page.waitForSelector("#app:not([hidden])", { timeout: 30000 }); await page.waitForTimeout(1500);
  const who = (await page.textContent("#who")).trim(); assert.ok(who.length > 0, "character chip");
  await page.click("#menuBtn"); const slots = await page.$$("#chars [data-slot]"); assert.ok(slots.length >= 1); await page.keyboard.press("Escape"); await page.waitForTimeout(200);
  for (const t of ["status", "equip", "inv", "forge", "progress", "advice"]) { await page.click(`#tabs .tab[data-t="${t}"]`); await page.waitForTimeout(300); const sel = await page.$eval(".tab[aria-selected=true]", e => e.dataset.t); assert.equal(sel, t); }
  assert.deepEqual(quiet(), []);
});

test("sheets: another device of the account (empty browser) shows the sheet uploaded when the save was opened", async () => {
  if (!process.env.TEST_STEAMID) return; // the session must own the save's characters
  await page.waitForTimeout(2000); // the first test opened the save: its sheets went to /api/sheet
  const ctx2 = await browser.newContext({ viewport: { width: 420, height: 860 }, locale: "es-ES" }); await ctx2.addCookies([{ name: "tl_session", value: COOKIE, url: BASE }]);
  const p2 = await ctx2.newPage(); const errs = []; p2.on("pageerror", e => errs.push(e.message));
  await p2.goto(BASE + "/", { waitUntil: "networkidle" }); await p2.waitForSelector("#app:not([hidden])", { timeout: 20000 });
  assert.match(await p2.textContent("#foot"), /Ficha de tu cuenta/);
  assert.equal((await p2.textContent("#who")).trim(), (await page.textContent("#who")).trim(), "same character as on the first device");
  for (const t of ["status", "equip", "inv", "progress"]) { await p2.click(`#tabs .tab[data-t="${t}"]`); await p2.waitForTimeout(300); }
  assert.deepEqual(errs, []); await ctx2.close();
});

test("older save: the warning is on screen over the sheet, and a reload clears it", async () => {
  await page.route("**/api/characters", async r => { // the server's answer to a save with less playtime than the account's
    if (r.request().method() !== "PUT") return r.continue();
    await r.fulfill({ json: { ok: true, count: 0, skipped: 0, stale: [{ name: "Old", playtime: 3600, stored: 7200, updated_at: "2026-12-01 10:00:00" }] } }); });
  await page.setInputFiles("#file", []); await page.setInputFiles("#file", SAVE); await page.waitForSelector("#msg .err", { state: "visible", timeout: 20000 });
  assert.match(await page.textContent("#msg"), /más antigua que la de tu cuenta/); assert.ok(await page.isVisible("#app"));
  await page.unroute("**/api/characters"); await page.reload({ waitUntil: "networkidle" }); assert.equal(await page.$("#msg .err"), null, "gone after a reload");
});

test("progress: the collection pane counts and jumps to the inventory", async () => {
  await page.click('#tabs .tab[data-t="progress"]'); await page.waitForTimeout(400);
  const rows = await page.$$eval(".coll .bar", bs => bs.map(b => b.textContent.replace(/\s+/g, " ").trim())); assert.ok(rows.length >= 8, "collection rows: " + rows.length); assert.match(rows[0], /\d+ \/ \d+/);
  await page.click('.coll [data-coll="Talismanes"]'); await page.waitForTimeout(500);
  assert.equal(await page.$eval(".tab[aria-selected=true]", e => e.dataset.t), "inv");
  assert.match(await page.textContent("#count"), /por conseguir/);
});

test("smithing: the planner shows the attack power when gamedata/ar.json is published", async () => {
  await page.click('#tabs .tab[data-t="forge"]'); await page.waitForTimeout(800);
  const ids = await page.$$eval("#planWeapon option", os => os.length); if (!ids) return;
  // the fixture only knows the Dagger family and Unarmed; a save that has a dagger shows the block, any other weapon shows nothing
  const txt = await page.evaluate(() => { const sel = document.querySelector("#planWeapon"); const w = [...sel.options].findIndex(o => /^Dagger|Heavy Dagger|Magic Dagger/.test(o.textContent)); if (w < 0) return null; sel.value = w; sel.dispatchEvent(new Event("change")); return document.querySelector("#ar").textContent; });
  if (txt === null) { console.log("ar block skipped: no dagger in the save"); return; }
  assert.match(txt, /Poder de ataque|Attack power/); assert.match(txt, /ahora|now/);
});

test("inventory: owned mode lists items with pictures or names", async () => {
  await page.click('#tabs .tab[data-t="inv"]'); await page.waitForTimeout(300); await page.click('#mode [data-m="have"]'); await page.click('#chips [data-g="Todo"]'); await page.waitForTimeout(500);
  const n = await page.$$eval("#inv .cell", cs => cs.length); assert.ok(n > 20, "cells: " + n);
  await page.click("#inv .cell"); await page.waitForTimeout(200); assert.ok((await page.textContent("#invDetail")).trim().length > 3);
});

test("map: loads with the character, draws a route from the account and switches layers", async () => {
  const ck = await page.evaluate(() => { const s = JSON.parse(localStorage.getItem("tl.last") || "{}"); const c = (s.chars || []).find(c => !c.error); return s.steamid + ":" + c.slot; });
  const r = await fetch(BASE + "/api/route/" + encodeURIComponent(ck), { method: "PUT", headers: { "content-type": "application/json", cookie: "tl_session=" + COOKIE }, body: JSON.stringify({ title: "UI test", stops: [{ name: "Church of Elleh", why: "a" }, { name: "Siofra River Bank", why: "b" }, { name: "Nowhere" }] }) });
  if (r.status !== 200) { console.log("route PUT skipped:", r.status, await r.text()); return; } // the save's steamid may not match the test account
  await page.goto(BASE + "/map.html#route=1", { waitUntil: "networkidle" }); await page.waitForTimeout(2500);
  assert.equal(await page.$eval("#route", e => e.hidden), false);
  const items = await page.$$eval("#route li", ls => ls.map(l => l.className)); assert.equal(items.length, 3); assert.ok(items[2].includes("text"));
  assert.deepEqual(await page.$$eval(".rpin", ps => ps.map(p => p.textContent)), ["1"]);
  await page.click('#route [data-go="1"]'); await page.waitForTimeout(800);
  assert.equal(await page.$eval("#layerSel", s => s.value), "gugr"); assert.deepEqual(await page.$$eval(".rpin", ps => ps.map(p => p.textContent)), ["2"]);
  await page.click("#menuBtn"); await page.waitForTimeout(200);
  const z = await page.$eval("#menu", m => +getComputedStyle(m).zIndex); assert.ok(z > 1000, "drawer above Leaflet: " + z);
  assert.deepEqual(quiet(), []);
});

test("map: what a dead merchant sold is pinned at the Twin Maiden Husks once they have his Bell Bearing", async () => {
  // no save needed: a made-up character and shop data (Torch, sold by Merchant Kalé; his Bell Bearing is 1073750744)
  const TORCH = 24000000, BELL = 1073750744, P = "Layer_TLB", rows = [[TORCH, 200, "r", 1, 0]];
  const npcs = { "merchant-kale": { n: { en: "Merchant Kalé", es: "Mercader Kalé" }, spots: [[3655, 1911, P]], shop: rows },
    husks: { n: { en: "Twin Maiden Husks", es: "Doncellas gemelas quiescentes" }, spots: [[2865, 1538, P]], bell: [["merchant-kale", rows, BELL]] } };
  const at = async (spent, bought = [], state = "todo") => { const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message));
    await p.route("**/gamedata/npcguide.json", r => r.fulfill({ json: { npcs, sold: {} } })); await p.route("**/api/**", r => r.fulfill({ status: 401, json: {} }));
    await p.addInitScript(([spent, bought]) => { localStorage.setItem("tl.last", JSON.stringify({ name: "x", when: "", chars: [{ slot: 0, steamId: "1", name: "Test", level: 1, className: "Hero", playtimeSec: 1, spent, gone: [], stats: {}, quests: [],
      progress: { graces: [], bosses: [], picked: [], bought, pickedFlags: [], regions: [], bless: [], flask: [] }, enriched: { inventory: [], keyItems: [], storage: [], storageKeys: [], equipped: {}, spells: [] } }] })); }, [spent, bought]);
    await p.goto(BASE + "/map.html#l=miss&s=" + state + "&q=Torch", { waitUntil: "load" }); await p.waitForTimeout(1500);
    const out = []; for (const el of await p.$$(".pin.miss")) { await el.evaluate(e => (e.closest(".leaflet-marker-icon") || e).click()); await p.waitForTimeout(250); out.push(await p.$$eval(".leaflet-popup", x => x.length ? x[x.length - 1].innerText : "")); }
    await p.close(); return out.filter(x => /^Torch /m.test(x)); };
  const alive = await at([]); assert.equal(alive.length, 1); assert.match(alive[0], /Merchant Kalé/); assert.doesNotMatch(alive[0], /Twin Maiden Husks/);
  const dead = await at([[BELL, "why"]]); assert.equal(dead.length, 1); assert.match(dead[0], /Twin Maiden Husks/); assert.match(dead[0], /200/); assert.match(dead[0], /Kalé's Bell Bearing/);
  assert.equal((await at([[BELL, "why"]], [TORCH])).length, 0, "bought: nothing pending");
  const done = await at([[BELL, "why"]], [TORCH], "all"); assert.equal(done.length, 1); assert.match(done[0], /Doncellas gemelas/, "bought ones move too");
  assert.deepEqual(quiet(), []);
});

test("map: an upgraded spirit ash has no pin of its own and any level counts as having the ash", async () => {
  const at = async (names, q, state) => { const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message)); await p.route("**/api/**", r => r.fulfill({ status: 401, json: {} }));
    await p.addInitScript(names => { localStorage.setItem("tl.last", JSON.stringify({ name: "x", when: "", chars: [{ slot: 0, steamId: "1", name: "Test", level: 1, className: "Hero", playtimeSec: 1, spent: [], gone: [], stats: {}, quests: [],
      progress: { graces: [], bosses: [], picked: [], bought: [], pickedFlags: [], regions: [], bless: [], flask: [] }, enriched: { inventory: names.map((name, i) => ({ id: i + 1, name, kind: "goods", cat: "ashes" })), keyItems: [], storage: [], storageKeys: [], equipped: {}, spells: [] } }] })); }, names);
    await p.goto(BASE + "/map.html#l=miss&s=" + state + "&q=" + encodeURIComponent(q), { waitUntil: "load" }); await p.waitForTimeout(1500);
    const out = []; for (const el of await p.$$(".pin.miss")) { await el.evaluate(e => (e.closest(".leaflet-marker-icon") || e).click()); await p.waitForTimeout(250); out.push(await p.$$eval(".leaflet-popup", x => x.length ? x[x.length - 1].innerText : "")); }
    await p.close(); return out.join("\n"); };
  for (const [n, up] of [["Miranda Sprout Ashes", "Miranda Sprout Ashes +1"], ["Winged Misbegotten Ashes", "Winged Misbegotten Ashes + 3"]]) { // "+ 3": how sheets saved before tl-v295 spell it
    const none = await at([], n, "todo"); assert.ok(none.includes(n), n + " pending when not owned"); assert.doesNotMatch(none, /Ashes \+/, "no upgraded one");
    for (const own of [n, up]) assert.ok(!(await at([own], n, "todo")).includes(n), own + " counts as having it"); }
  assert.deepEqual(quiet(), []);
});

test("map: a boss with an own guide page shows its route while pending, and only the guide link once beaten", async () => {
  const at = async (bosses, hash) => { const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message)); await p.route("**/api/**", r => r.fulfill({ status: 401, json: {} }));
    await p.addInitScript(bosses => { localStorage.setItem("tl.last", JSON.stringify({ name: "x", when: "", chars: [{ slot: 0, steamId: "1", name: "Test", level: 1, className: "Hero", playtimeSec: 1, spent: [], gone: [], stats: {}, quests: [],
      progress: { graces: [], bosses, picked: [], bought: [], pickedFlags: [], regions: [], bless: [], flask: [] }, enriched: { inventory: [], keyItems: [], storage: [], storageKeys: [], equipped: {}, spells: [] } }] })); }, bosses);
    await p.goto(BASE + "/map.html?lang=es#" + hash, { waitUntil: "load" }); await p.waitForTimeout(1500);
    const read = () => p.$$eval(".leaflet-popup", x => x.length ? x[x.length - 1].innerText + " " + [...x[x.length - 1].querySelectorAll("a")].map(a => a.getAttribute("href")).join(" ") : "");
    let out = hash.startsWith("focus") ? await read() : "";
    if (!out) for (const el of await p.$$(".pin.boss")) { await el.evaluate(e => (e.closest(".leaflet-marker-icon") || e).click()); await p.waitForTimeout(250); const t = await read(); if (t.includes("Mt. Gelmir")) { out = t; break; } }
    await p.close(); return out; };
  const ID = 1037540810, pins = "l=boss&s=all&q=Ulcerated", GUIDE = new RegExp("guide\\.html#boss=" + ID);
  for (const h of [pins, "focus=" + encodeURIComponent("Ulcerated Tree Spirit (Mt. Gelmir)")]) {
    const todo = await at([], h); assert.match(todo, /Cómo llegar/, h); assert.match(todo, /Road of Iniquity/); assert.match(todo, GUIDE);
    const done = await at([ID], h); assert.match(done, /vencido/, h); assert.doesNotMatch(done, /Cómo llegar/); assert.match(done, GUIDE); }
  assert.deepEqual(quiet(), []);
});

test("map: the filters chosen by hand survive a reload; a link with its own filters does not change them", async () => {
  const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message));
  const open = async h => { await p.goto("about:blank"); await p.goto(BASE + "/map.html" + h, { waitUntil: "load" }); await p.waitForSelector("#missTypes [data-mk]", { state: "attached" }); await p.waitForTimeout(600); };
  const hit = s => p.$eval(s, e => e.click()); // the controls live in the closed filter panel
  const view = () => p.evaluate(() => ({ on: [...document.querySelectorAll('.chip[data-l][aria-pressed="true"]')].map(b => b.dataset.l).sort().join(), place: [...document.querySelectorAll('[data-pk][aria-pressed="true"]')].map(b => b.dataset.pk).join(), miss: [...document.querySelectorAll('[data-mk][aria-pressed="true"]')].map(b => b.dataset.mk).join(), state: document.querySelector("#stateSel").value, layer: document.querySelector("#layerSel").value, boss: document.querySelector("#bossSel").value }));
  await open(""); await p.evaluate(() => localStorage.removeItem("tl.mapFilters")); await open("");
  assert.equal((await view()).on, "bless,boss,grace,quest,user", "defaults");
  await hit('.chip[data-l="grace"]'); await hit('.chip[data-l="place"]'); await hit('[data-pk="church"]'); await hit('[data-mk="talisman"]'); await hit('[data-mk="spell"]');
  await hit('#segState [data-v="todo"]'); await hit('#segLayer [data-v="sote"]'); await p.selectOption("#bossSel", "rem", { force: true });
  const mine = { on: "bless,boss,place,quest,user", place: "church", miss: "talisman,spell", state: "todo", layer: "sote", boss: "rem" };
  assert.deepEqual(await view(), mine);
  await p.reload({ waitUntil: "load" }); await p.waitForTimeout(1000); assert.deepEqual(await view(), mine, "after a reload");
  await open("#l=boss&s=done&t=main"); const link = await view(); assert.deepEqual([link.on, link.state, link.boss], ["boss", "done", "main"]);
  await open(""); assert.deepEqual(await view(), mine, "a link leaves them alone");
  await open("#l=boss&s=done"); await hit('.chip[data-l="grace"]'); assert.equal(await p.evaluate(() => location.hash), "");
  await p.reload({ waitUntil: "load" }); await p.waitForTimeout(1000); const v = await view(); assert.deepEqual([v.on, v.state], ["boss,grace", "done"], "changed by hand on a link's view");
  await p.evaluate(() => localStorage.removeItem("tl.mapFilters")); await p.close();
  assert.deepEqual(quiet(), []);
});

test("map: a new version of the site reloads the open map by itself, never under an open popup, and keeps what was on screen", async () => {
  // no save needed; the page's clock is driven by hand
  const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message)); let v = "tl-v1", loads = 0;
  await p.route("**/sw.js", r => r.fulfill({ contentType: "text/javascript", body: `const VERSION = "${v}";` })); await p.route("**/api/**", r => r.fulfill({ status: 401, json: {} }));
  p.on("load", () => loads++); await p.clock.install();
  await p.goto(BASE + "/map.html#l=boss,place&s=all&t=main", { waitUntil: "load" }); await p.waitForSelector(".leaflet-popup"); // "no save" popup
  const tick = async ms => { await p.clock.runFor(ms); await p.waitForTimeout(700); };
  const view = () => p.evaluate(() => ({ on: [...document.querySelectorAll('.chip[data-l][aria-pressed="true"]')].map(b => b.dataset.l).sort().join(), state: document.querySelector("#stateSel").value, boss: document.querySelector("#bossSel").value, layer: document.querySelector("#layerSel").value, q: document.querySelector("#q").value,
    pane: document.querySelector(".leaflet-proxy, .leaflet-map-pane") && [...document.querySelectorAll(".leaflet-marker-pane .leaflet-marker-icon")].slice(0, 40).map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.x / 4), Math.round(r.y / 4)].join(); }).join(" ") }));
  await tick(1000); v = "tl-v2"; await tick(310e3); await tick(20e3); assert.equal(loads, 1, "waits while a popup is open");
  await p.$eval(".leaflet-popup-close-button", e => e.click()); await p.clock.runFor(500);
  await p.$eval('#segLayer [data-v="sote"]', e => e.click()); await p.evaluate(() => { const i = document.querySelector("#q"); i.value = "a"; i.dispatchEvent(new Event("input")); });
  await p.mouse.move(200, 450); await p.mouse.down(); await p.mouse.move(120, 380, { steps: 4 }); await p.mouse.up(); await p.clock.runFor(1000); await p.waitForTimeout(300);
  assert.equal(loads, 1, "just touched"); const was = await view(); assert.ok(was.pane.length > 0);
  await tick(20e3); await p.waitForTimeout(1500); await p.clock.runFor(1000); assert.equal(loads, 2, "reloaded once left alone");
  assert.deepEqual(await view(), was); assert.equal(await p.$(".leaflet-popup"), null);
  await tick(310e3); await tick(20e3); assert.equal(loads, 2, "once per version");
  await p.evaluate(() => localStorage.removeItem("tl.mapFilters")); await p.close(); assert.deepEqual(quiet(), []);
});

test("map: the availability row splits what is missing into available, waiting on a quest and lost; spoiler-free mode pins nothing in the dark", async () => {
  // no save needed: made-up quests that give three talismans no other data pins
  const P = "Layer_TLB", st = (id, when) => ({ id, when, at: "Church of Elleh", t: { es: "Paso " + id, en: "Step " + id } });
  const Q = { version: 1, quests: [
    { id: "a", npc: "Ann", steps: [st("a1", 1), st("a2", 2)], rewards: [{ item: "Beloved Stardust", step: "a1", at: [3000, 3000, P] }, { item: "Rotten Winged Sword Insignia", step: "a2", at: [3300, 3000, P] }] },
    { id: "b", npc: "Bob", steps: [st("b1", 3)], rewards: [{ item: "Crusade Insignia", step: "b1", at: [3600, 3000, P] }] }] };
  const quests = [{ id: "a", done: [], missed: [], seen: [], started: false, complete: false, failed: false, next: "a1", got: [], lost: [] }, { id: "b", done: [], missed: [], seen: [], started: false, complete: false, failed: true, why: [], next: null, got: [], lost: ["Crusade Insignia"] }];
  const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message));
  await p.route("**/gamedata/quests.json", r => r.fulfill({ json: Q })); await p.route("**/gamedata/quest_locks.json", r => r.fulfill({ json: { locks: [] } })); await p.route("**/api/**", r => r.fulfill({ status: 401, json: {} }));
  await p.addInitScript(quests => { if (location.protocol === "about:") return; localStorage.setItem("tl.last", JSON.stringify({ name: "x", when: "", chars: [{ slot: 0, steamId: "1", name: "Test", level: 1, className: "Hero", playtimeSec: 1, spent: [], gone: [], stats: {}, quests,
    progress: { graces: [], bosses: [], picked: [], bought: [], pickedFlags: [], regions: [], bless: [], flask: [] }, enriched: { inventory: [], keyItems: [], storage: [], storageKeys: [], equipped: {}, spells: [] } }] })); }, quests);
  const names = ["Beloved Stardust", "Rotten Winged Sword Insignia", "Crusade Insignia"];
  const seen = async pick => { if (pick) { await p.$eval(`[data-ma="${pick}"]`, e => e.click()); await p.waitForTimeout(300); } const out = new Map();
    for (const el of await p.$$(".leaflet-marker-pane .pin.miss")) { const cls = await el.evaluate(e => { (e.closest(".leaflet-marker-icon") || e).click(); return e.className; }); await p.waitForTimeout(200); const txt = await p.$$eval(".leaflet-popup", x => x.length ? x[x.length - 1].innerText : ""); for (const n of names) if (txt.includes(n)) out.set(n, { cls, txt }); } return out; };
  await p.goto(BASE + "/map.html#l=miss&s=todo&q=Ann", { waitUntil: "load" }); await p.waitForTimeout(1500);
  const all = await seen(); assert.ok(all.has(names[0]) && all.has(names[1])); assert.match(all.get(names[1]).cls, /wait/); assert.doesNotMatch(all.get(names[0]).cls, /wait|gone/);
  assert.match(all.get(names[1]).txt, /Depende de la misión de Ann/); assert.match(all.get(names[1]).txt, /Paso a1/);
  const now = await seen("now"); assert.ok(now.has(names[0]) && !now.has(names[1])); const wait = await seen("wait"); assert.ok(!wait.has(names[0]) && wait.has(names[1]));
  await p.goto("about:blank"); await p.goto(BASE + "/map.html#l=miss&s=todo&q=Bob", { waitUntil: "load" }); await p.waitForTimeout(1500);
  const bob = await seen("gone"); assert.match(bob.get(names[2]).cls, /gone/); assert.match(bob.get(names[2]).txt, /Misión de Bob fallida/); assert.equal((await seen("now")).size, 0);
  // spoiler-free, nothing discovered: no item pin, neither missing nor owned (a search by name still lifts the fog, on purpose)
  await p.evaluate(() => localStorage.setItem("tl.nospoil", "1"));
  for (const h of ["#l=miss&s=todo", "#l=miss&s=all"]) { await p.goto("about:blank"); await p.goto(BASE + "/map.html" + h, { waitUntil: "load" }); await p.waitForTimeout(1500); assert.equal((await p.$$(".leaflet-marker-pane .pin.miss")).length, 0, h); }
  await p.evaluate(() => { localStorage.removeItem("tl.nospoil"); localStorage.removeItem("tl.mapFilters"); }); await p.close();
  assert.deepEqual(quiet(), []);
});

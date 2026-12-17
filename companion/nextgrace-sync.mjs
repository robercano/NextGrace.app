#!/usr/bin/env node
// Next Grace companion: watches the Elden Ring save on this PC and, each time the game writes it, reads it HERE and uploads
// only the character summaries to your Next Grace account (the same summary the sheet uploads when you open the .sl2).
// The save file never leaves this computer. No dependencies: Node 20 or newer.
//
//   node nextgrace-sync.mjs              watch the save and upload on every change (first run: sign in with Steam in the browser)
//   node nextgrace-sync.mjs --once       read and upload once, then exit
//   node nextgrace-sync.mjs --login      sign in again          --logout   forget the token on this PC
//   node nextgrace-sync.mjs --install    start it hidden when you log on to Windows (a scheduled task)   --uninstall
//   node nextgrace-sync.mjs --dry-run    read the save and print what would be uploaded, without signing in or uploading
//   options: --save <path to ER0000.sl2> (default: the newest %APPDATA%\EldenRing\<steamid>\ER0000.sl2), --site <url>,
//            --local <checkout of NextGrace.app> (development: scripts and data/ from there, gamedata/ from a sibling
//            nextgrace-assets/gamedata when present, otherwise from the site)
//
// How it reads the save: it downloads the site's own scripts (src/ersave.js, rules.js, pipeline.js, cloud.js…) and data files
// from the site and runs them here, so the summary is exactly the one the web builds and a parser fix on the site reaches the
// companion without a new version. Sign-in is the site's OAuth (PKCE, loopback redirect) with the scope "sync", which can only
// upload character summaries (it cannot read the account or use the MCP connector); revoke it from Account → Connections.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import http from "node:http";
import vm from "node:vm";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import zlib from "node:zlib";

const VERSION = "0.3.2";
const args = process.argv.slice(2), flag = f => args.includes(f), opt = (f, d) => { const i = args.indexOf(f); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const SITE = opt("--site", process.env.NEXTGRACE_SITE || "https://nextgrace.app").replace(/\/+$/, "");
const WIN = process.platform === "win32";
const CONF_DIR = WIN ? path.join(process.env.APPDATA || os.homedir(), "NextGrace") : path.join(os.homedir(), ".config", "nextgrace");
const CONF = path.join(CONF_DIR, "companion.json");
const POLL_MS = 5000, SETTLE_MS = 4000, CODE_TTL_MS = 15 * 60e3; // code and data (quests.json changes often) are re-downloaded at most every 15 minutes

const log = (...a) => console.log(new Date().toLocaleTimeString(), ...a);
const readConf = () => { try { return JSON.parse(fs.readFileSync(CONF, "utf8")); } catch (e) { return {}; } };
const writeConf = c => { fs.mkdirSync(CONF_DIR, { recursive: true }); fs.writeFileSync(CONF, JSON.stringify(c, null, 2), { mode: 0o600 }); };

// ---- the save ---------------------------------------------------------------------------------------------------------------
function findSave() {
  const explicit = opt("--save"); if (explicit) return explicit;
  const base = path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "EldenRing");
  let best = null;
  try { for (const d of fs.readdirSync(base)) { const f = path.join(base, d, "ER0000.sl2"); try { const st = fs.statSync(f); if (!best || st.mtimeMs > best.t) best = { f, t: st.mtimeMs }; } catch (e) {} } } catch (e) {}
  return best && best.f;
}

// ---- the site's code and data, run here ----------------------------------------------------------------------------------------
const SCRIPTS = ["src/ersave.js", "src/rules.js", "src/ar.js", "src/quests.js", "src/marks.js", "src/cloud.js", "src/pipeline.js"];
let ENGINE = null;
const LOCAL = opt("--local");
async function get(url, kind) {
  if (LOCAL) {
    const f = url.startsWith("gamedata/") ? path.join(LOCAL, "..", "nextgrace-assets", url) : path.join(LOCAL, url);
    if (fs.existsSync(f)) { const t = fs.readFileSync(f, "utf8"); return kind === "text" ? t : JSON.parse(t); }
  }
  const r = await fetch(new URL(url, SITE + "/"), { headers: { "user-agent": "NextGrace-companion/" + VERSION } });
  if (!r.ok) { if (kind === "optional") return null; throw new Error(`${url}: HTTP ${r.status}`); }
  return kind === "text" ? r.text() : r.json();
}
async function loadEngine() {
  if (ENGINE && Date.now() - ENGINE.at < CODE_TTL_MS) return ENGINE;
  const store = new Map();
  const sandbox = { console, URL, TextDecoder, TextEncoder, setTimeout, clearTimeout, Promise, Map, Set,
    fetch: async (u, o) => { // ar.js asks for "gamedata/ar.json", relative to the page
      const j = LOCAL && /^gamedata\//.test(String(u)) ? await get(String(u), "optional").catch(() => null) : null;
      return j ? new Response(JSON.stringify(j), { headers: { "content-type": "application/json" } }) : fetch(new URL(String(u), SITE + "/"), o); },
    localStorage: { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) } };
  sandbox.self = sandbox; sandbox.window = sandbox; vm.createContext(sandbox);
  for (const s of SCRIPTS) vm.runInContext(await get(s, "text"), sandbox, { filename: SITE + "/" + s });
  const [DB, FLAGS, REQS, UNOBT, PICKUPS, QUESTS0, QLOCKS] = await Promise.all([get("data/items.json"), get("data/flags.json"), get("data/reqs.json", "optional"),
    get("data/unobtainable.json", "optional"), get("gamedata/pickups_pos.json", "optional"), get("gamedata/quests.json", "optional"), get("gamedata/quest_locks.json", "optional")]);
  const QUESTS = sandbox.Quests && sandbox.Quests.withLocks ? sandbox.Quests.withLocks(QUESTS0, QLOCKS) : QUESTS0; // locks → fail conditions, like the sheet
  const P = sandbox.Pipeline.create({ DB, FLAGS, REQS, UNOBT, PICKUPS, QUESTS, lang: "es" });
  P.publish(sandbox);
  if (sandbox.AR) await sandbox.AR.load().catch(() => false); // attack rating in the summary, as the sheet does before uploading
  return ENGINE = { at: Date.now(), S: sandbox, P };
}
async function summarize(buf) {
  const { S, P } = await loadEngine();
  const save = S.ERSave.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  P.prep(save);
  const chars = save.chars.filter(c => !c.error);
  return { steamId: save.steamId, characters: chars.map(c => ({ char_key: S.Marks.charKey(c), name: c.name, level: c.level, class: c.className, playtime: c.playtimeSec, summary: S.Cloud.summarize(c) })),
    // the sheet as the browser keeps it (Pipeline.slim), for the account's other devices (/api/sheet); older sites lack slim
    sheets: P.slim ? chars.map(c => ({ char_key: S.Marks.charKey(c), playtime: c.playtimeSec | 0, gz: zlib.gzipSync(JSON.stringify(P.slim(c))) })) : [] };
}

// ---- sign-in (OAuth 2.1 + PKCE, loopback redirect) --------------------------------------------------------------------------
const b64url = b => Buffer.from(b).toString("base64url");
function openBrowser(url) {
  const [cmd, a] = WIN ? ["rundll32", ["url.dll,FileProtocolHandler", url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  try { spawn(cmd, a, { detached: true, stdio: "ignore" }).unref(); } catch (e) {}
}
async function login() {
  const verifier = b64url(crypto.randomBytes(32)), challenge = b64url(crypto.createHash("sha256").update(verifier).digest()), state = b64url(crypto.randomBytes(12));
  const server = http.createServer(); await new Promise(r => server.listen(0, "127.0.0.1", r));
  const redirect = `http://127.0.0.1:${server.address().port}/cb`;
  const reg = await (await fetch(SITE + "/oauth/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: `Next Grace companion (${os.hostname()})`, redirect_uris: [redirect] }) })).json();
  if (!reg.client_id) throw new Error("registration failed: " + JSON.stringify(reg));
  const url = `${SITE}/oauth/authorize?` + new URLSearchParams({ response_type: "code", client_id: reg.client_id, redirect_uri: redirect, state, code_challenge: challenge, code_challenge_method: "S256", scope: "sync" });
  log("Abre este enlace para entrar con Steam y autorizar la subida (se abre solo en el navegador):\n  " + url);
  openBrowser(url);
  const code = await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("no answer from the browser in 10 minutes")), 600e3);
    server.on("request", (req, res) => {
      const q = new URL(req.url, redirect).searchParams; if (!req.url.startsWith("/cb")) { res.writeHead(404).end(); return; }
      const ok = q.get("state") === state && q.get("code");
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(`<!doctype html><meta charset="utf-8"><title>Next Grace</title><body style="font:16px system-ui;background:#111;color:#eee;padding:40px">${ok ? "Listo: ya puedes cerrar esta pestaña. El compañero de Next Grace subirá el resumen cada vez que guardes." : "No se autorizó (" + (q.get("error") || "estado inválido") + ")."}</body>`);
      clearTimeout(t); ok ? resolve(q.get("code")) : reject(new Error(q.get("error") || "bad state"));
    });
  }).finally(() => server.close());
  const tok = await (await fetch(SITE + "/oauth/token", { method: "POST", body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: reg.client_id, redirect_uri: redirect, code_verifier: verifier }) })).json();
  if (!tok.access_token) throw new Error("token: " + JSON.stringify(tok));
  const c = { site: SITE, client_id: reg.client_id, access: tok.access_token, refresh: tok.refresh_token, expires: Date.now() + (tok.expires_in - 600) * 1000 };
  writeConf(c); log("Sesión guardada en " + CONF); return c;
}
async function token(force) {
  let c = readConf(); if (c.site !== SITE || !c.refresh) return (await login()).access;
  if (!force && c.access && Date.now() < c.expires) return c.access;
  const r = await fetch(SITE + "/oauth/token", { method: "POST", body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: c.refresh, client_id: c.client_id }) });
  const t = await r.json().catch(() => ({}));
  if (!t.access_token) { log("La sesión caducó o se revocó; hay que entrar otra vez."); return (await login()).access; }
  c = Object.assign(c, { access: t.access_token, refresh: t.refresh_token, expires: Date.now() + (t.expires_in - 600) * 1000 }); writeConf(c); return c.access;
}

// ---- upload ------------------------------------------------------------------------------------------------------------------
let lastSent = "";
const sheetSent = new Map(); // char_key → hash of the last sheet uploaded
async function put(url, headers, body) {
  let r;
  for (const force of [false, true]) {
    r = await fetch(SITE + url, { method: "PUT", headers: Object.assign({ authorization: "Bearer " + await token(force), "user-agent": "NextGrace-companion/" + VERSION }, headers), body });
    if (r.status !== 401) break;
  }
  return r;
}
async function upload(file) {
  const buf = fs.readFileSync(file);
  const s = await summarize(buf);
  if (!s.characters.length) { log("No hay personajes legibles en " + file); return; }
  const body = JSON.stringify({ characters: s.characters }), hash = crypto.createHash("sha256").update(body).digest("hex");
  if (hash === lastSent) { log("Sin cambios en los personajes."); return; }
  const r = await put("/api/characters", { "content-type": "application/json" }, body);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { log(`Error al subir (${r.status}): ${j.error || r.statusText}`); return; }
  lastSent = hash;
  if (j.stale) log(`Esta partida es más antigua que la de tu cuenta (${j.stale.map(x => x.name).join(", ")}): no se guarda. ¿Otro PC con una partida más nueva?`);
  // the full sheet, so the phone shows the same as the PC (only the account's own characters; the server checks it too)
  let sheets = 0;
  for (const sh of s.sheets) {
    const h = crypto.createHash("sha256").update(sh.gz).digest("hex"); if (sheetSent.get(sh.char_key) === h) continue;
    const rs = await put("/api/sheet/" + encodeURIComponent(sh.char_key), { "content-type": "application/octet-stream", "x-playtime": String(sh.playtime) }, sh.gz);
    if (rs.ok) { sheetSent.set(sh.char_key, h); sheets++; } else if (rs.status !== 403) log(`No se pudo subir la ficha de ${sh.char_key} (${rs.status}).`);
  }
  log(`Subido: ${s.characters.map(c => `${c.name} (nv ${c.level})`).join(", ")}` + (sheets ? ` · ${sheets} ficha(s) completa(s)` : "") + (j.skipped ? ` · ${j.skipped} de otra cuenta de Steam, no se suben` : ""));
}

// ---- Windows startup ------------------------------------------------------------------------------------------------------------
// A scheduled task "at log on" that runs node.exe on this script with --background, which starts a hidden copy of itself
// (output in companion.log) and exits. Before 0.3.0 this was a .vbs in the Startup folder running a hidden .cmd, which
// antivirus heuristics (Bitdefender) block as malware; --install and --uninstall remove those leftovers.
const TASK = "NextGrace sync";
function legacyStartupFile() { return path.join(process.env.APPDATA || "", "Microsoft", "Windows", "Start Menu", "Programs", "Startup", "NextGrace-sync.vbs"); }
function removeLegacy() { let n = 0; for (const f of [legacyStartupFile(), path.join(CONF_DIR, "companion.cmd")]) { try { fs.unlinkSync(f); n++; } catch (e) {} } return n; }
const xml = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const schtasks = a => new Promise(res => { const p = spawn("schtasks.exe", a, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] }); let out = "";
  p.stdout.on("data", d => out += d); p.stderr.on("data", d => out += d); p.on("error", e => res({ code: -1, out: e.message })); p.on("close", code => res({ code, out: out.trim() })); });
async function install() {
  if (!WIN) { console.log("--install solo en Windows; en otros sistemas añádelo a tu arranque a mano."); return; }
  const me = fileURLToPathSafe(import.meta.url), extra = args.filter(a => a !== "--install" && a !== "--background").map(a => ` "${a}"`).join("");
  const user = (process.env.USERDOMAIN ? process.env.USERDOMAIN + "\\" : "") + (process.env.USERNAME || os.userInfo().username);
  // the logon trigger names this user, so a normal (not elevated) account can create it; no time limit, laptops on battery too
  const task = `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo><Description>Next Grace companion: uploads the Elden Ring character summaries when the game saves.</Description></RegistrationInfo>
  <Triggers><LogonTrigger><Enabled>true</Enabled><UserId>${xml(user)}</UserId><Delay>PT30S</Delay></LogonTrigger></Triggers>
  <Principals><Principal id="Author"><UserId>${xml(user)}</UserId><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries><StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit><StartWhenAvailable>true</StartWhenAvailable><Enabled>true</Enabled>
  </Settings>
  <Actions Context="Author"><Exec><Command>${xml(process.execPath)}</Command><Arguments>${xml(`"${me}" --background${extra}`)}</Arguments><WorkingDirectory>${xml(path.dirname(me))}</WorkingDirectory></Exec></Actions>
</Task>
`;
  fs.mkdirSync(CONF_DIR, { recursive: true });
  const f = path.join(CONF_DIR, "task.xml");
  fs.writeFileSync(f, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(task.replace(/\n/g, "\r\n"), "utf16le")]));
  const r = await schtasks(["/Create", "/F", "/TN", TASK, "/XML", f]);
  try { fs.unlinkSync(f); } catch (e) {}
  if (r.code !== 0) { console.error(`No se pudo crear la tarea programada (${r.out}).`); process.exit(1); }
  if (removeLegacy()) console.log("Quitado el arranque antiguo (NextGrace-sync.vbs).");
  console.log(`Instalado: la tarea programada "${TASK}" lo arranca al iniciar sesión en Windows. Registro: ${path.join(CONF_DIR, "companion.log")}`);
  const run = await schtasks(["/Run", "/TN", TASK]);
  console.log(run.code === 0 ? "Arrancado ya en segundo plano." : `Para arrancarlo ya sin reiniciar: schtasks /Run /TN "${TASK}"`);
}
async function uninstall() {
  const r = WIN ? await schtasks(["/Delete", "/F", "/TN", TASK]) : { code: 1 }, old = removeLegacy();
  console.log(r.code === 0 || old ? "Quitado del arranque (si está corriendo, se para al cerrar sesión o desde el Administrador de tareas: node.exe)." : "No estaba instalado.");
}
// started by the task: run a hidden, detached copy of this script with the output in companion.log, and exit
function background() {
  fs.mkdirSync(CONF_DIR, { recursive: true });
  // UTF-8 with a BOM, so PowerShell's Get-Content and Notepad show "·", "ñ"… right (an old log without one gets it prepended)
  const lf = path.join(CONF_DIR, "companion.log"), BOM = Buffer.from([0xef, 0xbb, 0xbf]);
  let old = null; try { old = fs.readFileSync(lf); } catch (e) {}
  if (!old || !old.subarray(0, 3).equals(BOM)) fs.writeFileSync(lf, Buffer.concat([BOM, old || Buffer.alloc(0)]));
  const out = fs.openSync(lf, "a");
  const child = spawn(process.execPath, [fileURLToPathSafe(import.meta.url), ...args.filter(a => a !== "--background")], { detached: true, windowsHide: true, stdio: ["ignore", out, out], env: Object.assign({}, process.env, { NEXTGRACE_BACKGROUND: "1" }) });
  child.unref();
}
function fileURLToPathSafe(u) { return decodeURIComponent(new URL(u).pathname).replace(/^\/([A-Za-z]:)/, "$1").replace(/\//g, path.sep); }

// ---- main ----------------------------------------------------------------------------------------------------------------------
async function main() {
  if (flag("--version")) { console.log(VERSION); return; }
  if (flag("--logout")) { try { fs.unlinkSync(CONF); } catch (e) {} console.log("Sesión olvidada en este PC (revócala también en Cuenta → Conexiones)."); return; }
  if (flag("--uninstall")) { await uninstall(); return; }
  if (flag("--install")) { if (!readConf().refresh) await login(); await install(); return; }
  if (flag("--background")) { background(); return; }
  if (flag("--login")) { await login(); if (!flag("--once")) return; }
  const file = findSave();
  if (!file || !fs.existsSync(file)) { console.error("No encuentro ER0000.sl2 (¿has jugado en este PC?). Indícalo con --save <ruta>."); process.exit(1); }
  log(`Next Grace companion ${VERSION} · ${SITE} · ${file}`);
  if (flag("--dry-run")) {
    const t0 = Date.now(), s = await summarize(fs.readFileSync(file));
    console.log(`SteamID ${s.steamId}, ${s.characters.length} personaje(s), ${Date.now() - t0} ms (AR ${ENGINE.S.AR && ENGINE.S.AR.ready ? "sí" : "no"}, misiones ${ENGINE.S.TL_QUESTS ? "sí" : "no"})`);
    for (const c of s.characters) { const S = c.summary, p = S.progress || {};
      const sh = s.sheets.find(x => x.char_key === c.char_key);
      console.log(`- ${c.char_key} ${c.name} · nv ${c.level} · ${c.class} · ${Math.round(c.playtime / 3600)} h · jefes ${(p.bosses || []).length} · gracias ${(p.graces || []).length} · objetos ${S.itemCount} · armas ${(S.weapons || []).length} (con AR ${(S.weapons || []).filter(w => w.ar).length}) · misiones ${(S.quests || []).length || 0} · ${JSON.stringify(S).length} bytes` + (sh ? ` · ficha ${Math.round(sh.gz.length / 1024)} KB gzip` : "")); }
    return;
  }
  await token(false); // sign in first if needed, before the game is running
  if (flag("--once")) { await upload(file); return; }
  let seen = null, pending = null;
  const sig = () => { try { const st = fs.statSync(file); return st.mtimeMs + ":" + st.size; } catch (e) { return null; } };
  const run = async (retry) => { try { await upload(file); } catch (e) { log("Error: " + (e && e.message || e)); if (!retry) pending = setTimeout(() => run(true), 15000); } }; // a half-written file: try again once
  seen = sig(); await run();
  log(process.env.NEXTGRACE_BACKGROUND ? "Vigilando la partida en segundo plano (tarea programada)." : "Vigilando la partida. Deja esta ventana abierta (o usa --install para que arranque solo).");
  setInterval(() => {
    const s = sig(); if (!s || s === seen) return; seen = s;
    clearTimeout(pending); pending = setTimeout(run, SETTLE_MS); // the game writes the file in several steps: wait until it is quiet
  }, POLL_MS);
}
main().catch(e => { console.error("Error:", e && e.message || e); process.exit(1); });

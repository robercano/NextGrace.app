// GET /api/profile/:char_key?lang=es|en → { profile: { tags, note, updated_at } | null, options: [{ id, label }], noteMax }
// PUT /api/profile/:char_key  body { tags: [id…], note } → saves it (an empty profile deletes it); owner only.
// The advisor reads it (functions/_profile.js → buildContext) and it is part of the report's cache hash.
import { handler, requireUser, readJson, json, bad } from "../../_lib.js";
import { getProfile, putProfile, profileOptions, NOTE_MAX } from "../../_profile.js";

async function own(context, u, ck) {
  const row = await context.env.DB.prepare("SELECT owner FROM characters WHERE char_key = ?").bind(ck).first();
  if (!row) throw bad("unknown character; sync characters first", 404);
  if (row.owner !== u.steamid) throw bad("not your character", 403);
}
const ck = context => decodeURIComponent(context.params.char_key);

export const onRequestGet = handler(async context => {
  const u = await requireUser(context); const k = ck(context); await own(context, u, k);
  const lang = new URL(context.request.url).searchParams.get("lang") === "en" ? "en" : "es";
  return json({ profile: await getProfile(context.env, k), options: profileOptions(lang), noteMax: NOTE_MAX });
});

export const onRequestPut = handler(async context => {
  const u = await requireUser(context); const k = ck(context); await own(context, u, k);
  const body = await readJson(context.request);
  return json({ profile: await putProfile(context.env, k, u.steamid, body) });
});

-- Player profile per character (speedrun, completionist, no-hit…; functions/_profile.js): the advisor follows it.
-- The Worker creates this table on the fly too (ensureProfiles), so running this by hand is optional.
CREATE TABLE IF NOT EXISTS profiles (
  char_key   TEXT PRIMARY KEY,
  owner      TEXT NOT NULL,
  json       TEXT NOT NULL,                       -- { tags: [id…], note }
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

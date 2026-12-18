-- Spoiler-free mode stored in the account (tl-v194), so the advisor and the MCP connector follow the menu switch.
-- 1 on, 0 off, NULL never chosen (the browser then uploads its local choice). The Worker adds the column on the fly too
-- (functions/_lib.js ensureSchema), so running this by hand is optional.
ALTER TABLE users ADD COLUMN nospoil INTEGER;

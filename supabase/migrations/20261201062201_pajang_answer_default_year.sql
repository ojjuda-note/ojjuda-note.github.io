-- Use the same 365-day default as Pajang's current answer form when an insert
-- omits the publication window. Existing answers, explicit publication choices,
-- sharing flags and moderation state stay unchanged.
-- This default is independent of the two-windows/window-content migrations;
-- their later application does not overwrite it.
set local lock_timeout = '5s';

alter table pajang_private.answers
  alter column publication_window_days set default 365;

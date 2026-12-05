-- Game Bibliothek – the choices that live in the browser, kept here too (device backup)
--
-- Light/dark and shelf/list are stored in the browser only. iOS deletes a home-screen app's
-- storage when it is removed, so the app keeps a copy per kind of device, e.g.
-- {"iphone": {"gb-theme": "dark", "gb-library-view": "list"}, "windows": {...}}, and brings it
-- back once on a freshly set up device (src/lib/device-backup.ts). A column of app_settings: the
-- table keeps its row level security policy (own rows, allowed e-mail only) and its grants, which
-- cover new columns.

alter table game_bibliothek.app_settings
  add column device_prefs jsonb not null default '{}'
    check (jsonb_typeof(device_prefs) = 'object' and pg_column_size(device_prefs) < 16384);

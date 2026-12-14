-- Game Bibliothek – what a game cost and how I got it («Kaufpreis», «CHF pro Stunde»)
--
-- Two columns in game_user_data (my own notes per game). The table keeps its row level
-- security policy and its grants; they cover new columns.

alter table game_bibliothek.game_user_data
  -- Price paid in Swiss francs; null = not entered
  add column price_chf numeric(8, 2) check (price_chf >= 0),
  -- bought, gift, subscription (PS Plus, Game Pass …) or free; null = not entered
  add column acquired_via text check (acquired_via in ('bought', 'gift', 'subscription', 'free'));

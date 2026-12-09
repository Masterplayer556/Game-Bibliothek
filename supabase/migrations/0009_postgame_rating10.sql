-- Game Bibliothek – status «Post-Game» and ratings from 1 to 10
--
-- «Post-Game»: the main story is done, I keep playing what comes after it.
-- Ratings move from 1–5 stars to 1–10; existing ratings are doubled (5 stars = 10).

alter table game_bibliothek.game_user_data
  drop constraint game_user_data_status_check,
  add constraint game_user_data_status_check
    check (status in ('backlog', 'playing', 'completed', 'postgame', 'dropped'));

alter table game_bibliothek.game_user_data drop constraint game_user_data_rating_check;
update game_bibliothek.game_user_data set rating = rating * 2 where rating is not null;
alter table game_bibliothek.game_user_data
  add constraint game_user_data_rating_check check (rating between 1 and 10);

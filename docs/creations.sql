-- Community games, likes, players, reports and comments. Run after posts.sql in the Supabase SQL editor.
-- Only the server may call the function.
begin;
create schema if not exists blocktok;
revoke all on schema blocktok from public, anon, authenticated;
create table if not exists blocktok.creations (
  id bigint generated always as identity primary key,
  author text not null,
  title text not null check (length(title) between 1 and 32),
  doc jsonb not null check (pg_column_size(doc) < 200000),
  parent bigint references blocktok.creations(id) on delete set null,
  created timestamptz not null default now()
);
create index if not exists creations_author on blocktok.creations(author, id desc);
create table if not exists blocktok.game_hearts (target text, actor text, primary key(target, actor));
create table if not exists blocktok.game_players (target text, actor text, primary key(target, actor));
create table if not exists blocktok.game_reports (target text, actor text, primary key(target, actor));
create table if not exists blocktok.game_remarks (
  id bigint generated always as identity primary key,
  target text not null,
  author text not null,
  body text not null check (length(body) between 1 and 280),
  created timestamptz not null default now()
);
create index if not exists remarks_target on blocktok.game_remarks(target, id desc);
alter table blocktok.creations enable row level security;
alter table blocktok.game_hearts enable row level security;
alter table blocktok.game_players enable row level security;
alter table blocktok.game_reports enable row level security;
alter table blocktok.game_remarks enable row level security;

create or replace function blocktok.tally(key text, who text) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('target', key,
    'likes', (select count(*) from blocktok.game_hearts h where h.target = key),
    'players', (select count(*) from blocktok.game_players p where p.target = key),
    'comments', (select count(*) from blocktok.game_remarks r where r.target = key),
    'liked', exists(select 1 from blocktok.game_hearts h where h.target = key and h.actor = who))
$$;

create or replace function public.blocktok_creations(action text, actor text, target text, content text, doc jsonb, parent bigint, page integer, official boolean)
returns table(item jsonb) language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  made bigint;
  hit integer := 0;
begin
  if $1 = 'publish' then
    if (select count(*) from blocktok.creations c where c.author = $2) >= 100 then return; end if;
    insert into blocktok.creations as c (author, title, doc, parent)
      values ($2, $4, $5, (select s.id from blocktok.creations s where s.id = $6)) returning c.id into made;
  elsif $1 = 'update' then
    update blocktok.creations c set title = $4, doc = $5 where c.id = $3::bigint and c.author = $2 returning c.id into made;
    if made is null then return; end if;
  elsif $1 = 'one' then
    made := $3::bigint;
  end if;

  if $1 in ('new', 'top', 'mine', 'publish', 'update', 'one') then
    return query
      select to_jsonb(c) || blocktok.tally(c.id::text, $2) || jsonb_build_object('mine', c.author = $2,
        'source', (select s.title from blocktok.creations s where s.id = c.parent))
      from blocktok.creations c
      where (made is null or c.id = made)
        and ($1 <> 'mine' or c.author = $2)
        and ($1 not in ('new', 'top') or (($4 = '' or position(lower($4) in lower(c.title)) > 0)
          and (select count(*) from blocktok.game_reports r where r.target = c.id::text) < 5))
      order by case when $1 = 'top' then (select count(*) * 3 from blocktok.game_hearts h where h.target = c.id::text)
        + (select count(*) from blocktok.game_players p where p.target = c.id::text) end desc nulls last, c.id desc
      limit 13 offset greatest($7, 0) * 12;
    return;
  end if;
  if $1 = 'stats' then
    return query select blocktok.tally(key, $2) from unnest(string_to_array($3, ',')) as key;
    return;
  end if;
  if $1 = 'comments' then
    return query select jsonb_build_object('id', r.id, 'author', r.author, 'body', r.body, 'created', r.created, 'mine', r.author = $2)
      from blocktok.game_remarks r where r.target = $3 order by r.id desc limit 13 offset greatest($7, 0) * 12;
    return;
  end if;
  if $1 = 'remove' then
    delete from blocktok.creations c where c.id = $3::bigint and c.author = $2;
    get diagnostics hit = row_count;
    if hit = 0 then return; end if;
    delete from blocktok.game_hearts h where h.target = $3;
    delete from blocktok.game_players p where p.target = $3;
    delete from blocktok.game_reports r where r.target = $3;
    delete from blocktok.game_remarks r where r.target = $3;
    return query select jsonb_build_object('target', $3);
    return;
  end if;

  if not $8 and not exists(select 1 from blocktok.creations c where c.id = $3::bigint) then return; end if;
  if $1 = 'like' then
    insert into blocktok.game_hearts values ($3, $2) on conflict do nothing;
  elsif $1 = 'unlike' then
    delete from blocktok.game_hearts h where h.target = $3 and h.actor = $2;
  elsif $1 = 'play' then
    insert into blocktok.game_players values ($3, $2) on conflict do nothing;
  elsif $1 = 'report' then
    insert into blocktok.game_reports values ($3, $2) on conflict do nothing;
  elsif $1 = 'comment' then
    insert into blocktok.game_remarks(target, author, body) values ($3, $2, $4);
  elsif $1 = 'uncomment' then
    delete from blocktok.game_remarks r where r.id = $4::bigint and r.target = $3 and r.author = $2;
    get diagnostics hit = row_count;
    if hit = 0 then return; end if;
  else
    return;
  end if;
  return query select blocktok.tally($3, $2);
end;
$$;
revoke all on function blocktok.tally(text, text) from public, anon, authenticated;
revoke all on function public.blocktok_creations(text, text, text, text, jsonb, bigint, integer, boolean) from public, anon, authenticated;
grant execute on function public.blocktok_creations(text, text, text, text, jsonb, bigint, integer, boolean) to service_role;
commit;

-- Tokens and items attached to community games: launches, verified rounds, earnings, claims, shops and sales. Run after creations.sql.
-- Safe to run again: it adds whatever an older version of this file did not have yet.
-- Only the server may call the function. Token amounts are whole units (6 decimals).
begin;
create table if not exists blocktok.coins (
  id text primary key,
  game bigint not null unique references blocktok.creations(id) on delete cascade,
  creator text not null,
  mint text not null unique,
  name text not null check (length(name) between 1 and 32),
  symbol text not null check (symbol ~ '^[A-Z0-9]{2,10}$'),
  art text not null,
  tint text not null,
  days integer not null check (days > 0),
  goal bigint not null check (goal > 0),
  live boolean not null default false,
  signature text,
  cap double precision not null default 0,
  launched timestamptz
);
alter table blocktok.coins add column if not exists payee text;
alter table blocktok.coins add column if not exists plan text;
alter table blocktok.coins add column if not exists dropped bigint not null default 0;
create index if not exists coins_creator on blocktok.coins(creator);
create table if not exists blocktok.coin_prices (
  coin text not null references blocktok.coins(id) on delete cascade,
  at bigint not null,
  price double precision not null,
  primary key(coin, at)
);
create table if not exists blocktok.coin_runs (
  id text primary key,
  coin text not null references blocktok.coins(id) on delete cascade,
  actor text not null,
  seed bigint not null,
  started bigint not null,
  day date,
  score bigint,
  earned bigint not null default 0 check (earned >= 0),
  done boolean not null default false
);
alter table blocktok.coin_runs add column if not exists gear text;
create index if not exists runs_day on blocktok.coin_runs(coin, day);
create index if not exists runs_actor on blocktok.coin_runs(actor, coin);
create table if not exists blocktok.coin_claims (
  id text primary key,
  coin text not null references blocktok.coins(id) on delete cascade,
  actor text not null,
  amount bigint not null check (amount > 0),
  state text not null check (state in ('open', 'sent', 'paid', 'void')),
  signature text,
  last bigint,
  created timestamptz not null default now()
);
create index if not exists claims_actor on blocktok.coin_claims(coin, actor);
create unique index if not exists claims_active on blocktok.coin_claims(coin, actor) where state in ('open', 'sent');
create table if not exists blocktok.shops (
  game bigint primary key references blocktok.creations(id) on delete cascade,
  live boolean not null default false,
  address text not null
);
create table if not exists blocktok.items (
  id text primary key,
  game bigint not null references blocktok.creations(id) on delete cascade,
  creator text not null,
  payee text not null,
  name text not null check (length(name) between 1 and 24),
  about text not null check (length(about) <= 100),
  art text not null,
  tint text not null,
  price bigint not null check (price >= 0),
  supply integer not null check (supply between 1 and 10000),
  perk text not null,
  need bigint not null default 0 check (need >= 0),
  selling boolean not null default true,
  created timestamptz not null default now()
);
create index if not exists items_game on blocktok.items(game);
create table if not exists blocktok.item_mints (
  id text primary key,
  item text not null references blocktok.items(id) on delete cascade,
  serial integer not null check (serial > 0),
  actor text not null,
  address text not null default '',
  state text not null check (state in ('open', 'sent', 'done', 'void')),
  signature text,
  last bigint,
  at bigint not null
);
create unique index if not exists mints_serial on blocktok.item_mints(item, serial) where state <> 'void';
create index if not exists mints_address on blocktok.item_mints(address);
-- The first wallet each login played with, and who already got free test SOL.
create table if not exists blocktok.people (id text primary key, actor text not null);
create table if not exists blocktok.welcomes (actor text primary key, at bigint not null);
alter table blocktok.shops enable row level security;
alter table blocktok.items enable row level security;
alter table blocktok.item_mints enable row level security;
alter table blocktok.people enable row level security;
alter table blocktok.welcomes enable row level security;
alter table blocktok.coins enable row level security;
alter table blocktok.coin_prices enable row level security;
alter table blocktok.coin_runs enable row level security;
alter table blocktok.coin_claims enable row level security;

-- Scores only stay comparable, and players only stay paid, while the game behind a token stays put.
create or replace function blocktok.keep_token_games() returns trigger language plpgsql set search_path = '' as $$
begin
  if exists(select 1 from blocktok.coins c where c.game = old.id and c.live) then raise exception 'has a token'; end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
drop trigger if exists coins_keep on blocktok.creations;
create trigger coins_keep before delete on blocktok.creations for each row execute function blocktok.keep_token_games();
drop trigger if exists coins_lock on blocktok.creations;
create trigger coins_lock before update of doc on blocktok.creations for each row execute function blocktok.keep_token_games();

-- Items people already own must keep pointing at something.
create or replace function blocktok.keep_item_games() returns trigger language plpgsql set search_path = '' as $$
begin
  if exists(select 1 from blocktok.item_mints m join blocktok.items i on i.id = m.item where i.game = old.id and m.state in ('sent', 'done')) then raise exception 'has sold items'; end if;
  return old;
end;
$$;
drop trigger if exists items_keep on blocktok.creations;
create trigger items_keep before delete on blocktok.creations for each row execute function blocktok.keep_item_games();

create or replace function blocktok.item_card(i blocktok.items, who text) returns jsonb language sql stable set search_path = '' as $$
  select to_jsonb(i) || jsonb_build_object('title', (select g.title from blocktok.creations g where g.id = i.game), 'mine', i.creator = who,
    'sold', (select count(*) from blocktok.item_mints m where m.item = i.id and m.state in ('sent', 'done')))
$$;

create or replace function blocktok.coin_card(c blocktok.coins, who text) returns jsonb language sql stable set search_path = '' as $$
  select to_jsonb(c) || jsonb_build_object(
    'title', (select g.title from blocktok.creations g where g.id = c.game), 'mine', c.creator = who,
    'owed', (select coalesce(sum(r.earned), 0) from blocktok.coin_runs r where r.coin = c.id),
    'paid', (select coalesce(sum(k.amount), 0) from blocktok.coin_claims k where k.coin = c.id and k.state = 'paid'),
    'earned', (select coalesce(sum(r.earned), 0) from blocktok.coin_runs r where r.coin = c.id and r.actor = who),
    'claimed', (select coalesce(sum(k.amount), 0) from blocktok.coin_claims k where k.coin = c.id and k.actor = who and k.state = 'paid'),
    'moving', (select coalesce(sum(k.amount), 0) from blocktok.coin_claims k where k.coin = c.id and k.actor = who and k.state = 'sent'))
$$;

create or replace function public.blocktok_coins(action text, actor text, id text, args jsonb)
returns table(item jsonb) language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  coin blocktok.coins;
  run blocktok.coin_runs;
  mine bigint;
  everyone bigint;
  promised bigint;
  got bigint;
  hit integer := 0;
  thing blocktok.items;
  num integer;
begin
  if $1 = 'draft' then
    if not exists(select 1 from blocktok.creations g where g.id = ($4->>'game')::bigint and g.author = $2) then return; end if;
    -- One token per game. Changing your mind before launch keeps the same mint address.
    insert into blocktok.coins as c (id, game, creator, payee, mint, name, symbol, art, tint, days, goal, plan)
      values ($3, ($4->>'game')::bigint, $2, $4->>'payee', $4->>'mint', $4->>'name', $4->>'symbol', $4->>'art', $4->>'tint', ($4->>'days')::integer, ($4->>'goal')::bigint, $4->>'plan')
      on conflict (game) do update set payee = excluded.payee, plan = excluded.plan, name = excluded.name, symbol = excluded.symbol, art = excluded.art, tint = excluded.tint, days = excluded.days, goal = excluded.goal where not c.live
      returning c.* into coin;
    if coin.id is null then return; end if;
    return query select to_jsonb(coin);
  elsif $1 = 'launching' then
    update blocktok.coins c set signature = $4->>'signature' where c.id = $3 and c.creator = $2 and not c.live;
  elsif $1 = 'live' then
    update blocktok.coins c set live = true, launched = now() where c.id = $3 and not c.live;
    return query select blocktok.coin_card(c, $2) from blocktok.coins c where c.id = $3;
  elsif $1 = 'list' then
    return query select blocktok.coin_card(c, $2) from blocktok.coins c join blocktok.creations g on g.id = c.game
      where c.live and (select count(*) from blocktok.game_reports r where r.target = c.game::text) < 5
        and ($4->>'find' = '' or position(lower($4->>'find') in lower(c.name || ' ' || c.symbol || ' ' || g.title)) > 0)
      order by case when $4->>'sort' = 'top' then c.cap end desc nulls last, c.launched desc limit 13 offset ($4->>'page')::integer * 12;
  elsif $1 = 'one' then
    return query select blocktok.coin_card(c, $2) from blocktok.coins c where c.id = $3;
  elsif $1 = 'of' then
    return query select jsonb_build_object('id', c.id, 'game', c.game, 'name', c.name, 'symbol', c.symbol, 'art', c.art, 'tint', c.tint)
      from blocktok.coins c where c.live and c.game in (select g.value::bigint from jsonb_array_elements_text($4->'games') as g(value));
  elsif $1 = 'wallet' then
    return query select blocktok.coin_card(c, $2) from blocktok.coins c
      where c.creator = $2 or c.id in (select r.coin from blocktok.coin_runs r where r.actor = $2 and r.earned > 0) order by c.launched desc nulls last limit 100;

  elsif $1 = 'start' then
    select c.* into coin from blocktok.coins c where c.game = ($4->>'game')::bigint and c.live;
    if coin.id is null then return; end if;
    delete from blocktok.coin_runs r where r.actor = $2 and not r.done;
    insert into blocktok.coin_runs(id, coin, actor, seed, started, gear) values ($3, coin.id, $2, ($4->>'seed')::bigint, ($4->>'now')::bigint, $4->>'gear');
    return query select to_jsonb(coin) || jsonb_build_object('today',
      (select coalesce(sum(r.earned), 0) from blocktok.coin_runs r where r.coin = coin.id and r.actor = $2 and r.day = ($4->>'day')::date));
  elsif $1 = 'run' then
    return query select to_jsonb(r) || jsonb_build_object('doc', g.doc, 'days', c.days, 'goal', c.goal, 'creator', c.creator, 'plan', c.plan, 'dropped', c.dropped,
        'today', (select coalesce(sum(t.earned), 0) from blocktok.coin_runs t where t.coin = c.id and t.actor = $2 and t.day = ($4->>'day')::date),
        'paid', (select coalesce(sum(k.amount), 0) from blocktok.coin_claims k where k.coin = c.id and k.state = 'paid'))
      from blocktok.coin_runs r join blocktok.coins c on c.id = r.coin join blocktok.creations g on g.id = c.game where r.id = $3 and r.actor = $2;
  elsif $1 = 'award' then
    select r.* into run from blocktok.coin_runs r where r.id = $3 and r.actor = $2;
    if run.id is null then return; end if;
    -- One award at a time per token, so two rounds at once cannot pass a cap or promise more than the pool received.
    perform 1 from blocktok.coins c where c.id = run.coin for update;
    if not exists(select 1 from blocktok.coin_runs r where r.id = $3 and not r.done) then return; end if;
    select coalesce(sum(r.earned) filter (where r.actor = $2), 0), coalesce(sum(r.earned), 0) into mine, everyone
      from blocktok.coin_runs r where r.coin = run.coin and r.day = ($4->>'day')::date;
    select coalesce(sum(r.earned), 0) into promised from blocktok.coin_runs r where r.coin = run.coin;
    got := greatest(0, least(($4->>'want')::bigint, ($4->>'player')::bigint - mine, ($4->>'limit')::bigint - everyone, ($4->>'held')::bigint - promised));
    update blocktok.coin_runs r set done = true, score = ($4->>'score')::bigint, earned = got, day = ($4->>'day')::date where r.id = $3;
    return query select jsonb_build_object('earned', got, 'today', mine + got, 'spent', everyone + got, 'left', ($4->>'held')::bigint - promised - got);

  elsif $1 = 'active' then
    return query select to_jsonb(k) from blocktok.coin_claims k where k.coin = $3 and k.actor = $2
      and case when $4 ? 'claim' then k.id = $4->>'claim' else k.state = 'sent' end;
  elsif $1 = 'claim' then
    perform 1 from blocktok.coins c where c.id = $3 for update;
    -- Nothing left the server for an open claim, so a newer one can replace it.
    update blocktok.coin_claims k set state = 'void' where k.coin = $3 and k.actor = $2 and k.state = 'open';
    if exists(select 1 from blocktok.coin_claims k where k.coin = $3 and k.actor = $2 and k.state = 'sent') then return; end if;
    got := (select coalesce(sum(r.earned), 0) from blocktok.coin_runs r where r.coin = $3 and r.actor = $2)
      - (select coalesce(sum(k.amount), 0) from blocktok.coin_claims k where k.coin = $3 and k.actor = $2 and k.state = 'paid');
    if got < ($4->>'least')::bigint then return; end if;
    insert into blocktok.coin_claims(id, coin, actor, amount, state) values ($4->>'claim', $3, $2, got, 'open');
    return query select jsonb_build_object('id', $4->>'claim', 'amount', got);
  elsif $1 = 'sent' then
    update blocktok.coin_claims k set state = 'sent', signature = $4->>'signature', last = ($4->>'last')::bigint where k.id = $3 and k.actor = $2 and k.state = 'open';
    get diagnostics hit = row_count;
    if hit > 0 then return query select jsonb_build_object('id', $3); end if;
  elsif $1 = 'settle' then
    update blocktok.coin_claims k set state = $4->>'state' where k.id = $3 and k.state = $4->>'from';
    get diagnostics hit = row_count;
    if hit > 0 then return query select jsonb_build_object('id', $3); end if;

  elsif $1 = 'sample' then
    update blocktok.coins c set cap = ($4->>'cap')::double precision where c.id = $3;
    if (select p.price from blocktok.coin_prices p where p.coin = $3 order by p.at desc limit 1) is distinct from ($4->>'price')::double precision then
      insert into blocktok.coin_prices as p values ($3, ($4->>'now')::bigint, ($4->>'price')::double precision) on conflict (coin, at) do update set price = excluded.price;
    end if;
  elsif $1 = 'prices' then
    return query select jsonb_build_object('at', s.at, 'price', s.price)
      from (select p.at, p.price from blocktok.coin_prices p where p.coin = $3 order by p.at desc limit 240) s order by s.at;
  elsif $1 = 'board' then
    return query select jsonb_build_object('actor', b.actor, 'score', b.score, 'earned', b.earned, 'mine', b.actor = $2)
      from (select r.actor, max(r.score) as score, sum(r.earned) as earned from blocktok.coin_runs r where r.coin = $3 and r.done and r.score is not null group by r.actor) b
      order by b.score desc, b.earned desc limit 10;

  -- Who a creator can thank. A drop is written down as finished rounds without a score, so claims and promises already include it.
  elsif $1 = 'crowd' then
    return query select jsonb_build_object('actor', b.actor, 'score', b.score)
      from (select r.actor, max(r.score) as score from blocktok.coin_runs r where r.coin = $3 and r.done and r.score is not null and r.started >= ($4->>'since')::bigint group by r.actor) b
      order by b.score desc, b.actor limit ($4->>'most')::integer;
  elsif $1 = 'drop' then
    perform 1 from blocktok.coins c where c.id = $3 for update;
    if exists(select 1 from blocktok.coin_runs r where r.id = ($4->>'key') || ':0') then return; end if;
    insert into blocktok.coin_runs(id, coin, actor, seed, started, earned, done)
      select ($4->>'key') || ':' || (l.nth - 1), $3, l.pair->>0, 0, ($4->>'now')::bigint, (l.pair->>1)::bigint, true from jsonb_array_elements($4->'list') with ordinality as l(pair, nth);
    update blocktok.coins c set dropped = c.dropped + (select coalesce(sum((l.pair->>1)::bigint), 0) from jsonb_array_elements($4->'list') as l(pair)) where c.id = $3;
    return query select jsonb_build_object('id', $3);

  elsif $1 = 'items' then
    return query select blocktok.item_card(i, $2) from blocktok.items i where i.game = ($4->>'game')::bigint and (i.selling or i.creator = $2) order by i.created desc limit 60;
  elsif $1 = 'item' then
    return query select blocktok.item_card(i, $2) from blocktok.items i where i.id = $3;
  elsif $1 = 'add' then
    perform 1 from blocktok.creations g where g.id = ($4->>'game')::bigint and g.author = $2 for update;
    if not found or (select count(*) from blocktok.items i where i.game = ($4->>'game')::bigint) >= 30 then return; end if;
    insert into blocktok.items as i (id, game, creator, payee, name, about, art, tint, price, supply, perk, need)
      values ($3, ($4->>'game')::bigint, $2, $4->>'payee', $4->>'name', $4->>'about', $4->>'art', $4->>'tint', ($4->>'price')::bigint, ($4->>'supply')::integer, $4->>'perk', ($4->>'need')::bigint) returning i.* into thing;
    return query select blocktok.item_card(thing, $2);
  elsif $1 = 'selling' then
    update blocktok.items i set selling = ($4->>'on')::integer = 1 where i.id = $3 and i.creator = $2;
    get diagnostics hit = row_count;
    if hit > 0 then return query select jsonb_build_object('id', $3); end if;
  elsif $1 = 'open' then
    return query select to_jsonb(s) from blocktok.shops s where s.game = ($4->>'game')::bigint;
  elsif $1 = 'opened' then
    insert into blocktok.shops as s values (($4->>'game')::bigint, true, $4->>'address') on conflict (game) do update set live = true;
  elsif $1 = 'reserve' then
    -- One buyer at a time per item, so two people can never be promised the same number.
    select i.* into thing from blocktok.items i where i.id = $3 and i.selling for update;
    if thing.id is null then return; end if;
    update blocktok.item_mints m set state = 'void' where m.item = $3 and m.state = 'open' and (m.at < ($4->>'now')::bigint - 180000 or m.actor = $2);
    -- Free and unlocked items are one per player. Bought ones are not limited.
    if (thing.price = 0 or thing.need > 0) and exists(select 1 from blocktok.item_mints m where m.item = $3 and m.actor = $2 and m.state <> 'void') then
      return query select jsonb_build_object('full', 'mine');
      return;
    end if;
    -- The lowest free number. One that was never paid for is free again.
    num := (select min(n.at) from generate_series(1, thing.supply) as n(at) where not exists(select 1 from blocktok.item_mints m where m.item = $3 and m.serial = n.at and m.state <> 'void'));
    if num is null then
      return query select jsonb_build_object('full', 'all');
      return;
    end if;
    insert into blocktok.item_mints(id, item, serial, actor, state, at) values ($4->>'mint', $3, num, $2, 'open', ($4->>'now')::bigint);
    return query select jsonb_build_object('id', $4->>'mint', 'serial', num);
  elsif $1 = 'named' then
    update blocktok.item_mints m set state = 'sent', signature = $4->>'signature', last = ($4->>'last')::bigint, address = $4->>'address' where m.id = $3 and m.actor = $2 and m.state = 'open';
    get diagnostics hit = row_count;
    if hit > 0 then return query select jsonb_build_object('id', $3); end if;
  elsif $1 = 'minted' then
    update blocktok.item_mints m set state = $4->>'state' where m.id = $3 and m.state = $4->>'from';
    get diagnostics hit = row_count;
    if hit > 0 then return query select jsonb_build_object('id', $3); end if;
  elsif $1 = 'mint' then
    return query select to_jsonb(m) from blocktok.item_mints m where m.id = $3 and m.actor = $2;
  elsif $1 = 'assets' then
    return query select blocktok.item_card(i, $2) || jsonb_build_object('address', m.address, 'serial', m.serial) from blocktok.item_mints m join blocktok.items i on i.id = m.item
      where m.state in ('sent', 'done') and m.address in (select l.value from jsonb_array_elements_text($4->'list') as l(value));
  elsif $1 = 'best' then
    return query select jsonb_build_object('score', max(r.score)) from blocktok.coin_runs r where r.coin = $3 and r.actor = $2 and r.done;
  elsif $1 = 'stocked' then
    return query select jsonb_build_object('game', s.game, 'items', (select count(*) from blocktok.items i where i.game = s.game and i.selling),
        'sold', (select count(*) from blocktok.item_mints m join blocktok.items i on i.id = m.item where i.game = s.game and m.state in ('sent', 'done')))
      from blocktok.shops s where s.live and s.game in (select g.value::bigint from jsonb_array_elements_text($4->'games') as g(value));

  elsif $1 = 'bind' then
    insert into blocktok.people as p values ($3, $2) on conflict do nothing;
    return query select jsonb_build_object('actor', p.actor) from blocktok.people p where p.id = $3;
  elsif $1 = 'welcome' then
    if $3 = 'undo' then
      delete from blocktok.welcomes w where w.actor = $2;
      return;
    end if;
    perform pg_catalog.pg_advisory_xact_lock(7421);
    insert into blocktok.welcomes as w select $2, ($4->>'now')::bigint where (select count(*) from blocktok.welcomes x where x.at > ($4->>'now')::bigint - 86400000) < ($4->>'most')::integer on conflict do nothing;
    get diagnostics hit = row_count;
    if hit > 0 then return query select jsonb_build_object('actor', $2); end if;
  end if;
end;
$$;
revoke all on function blocktok.keep_item_games() from public, anon, authenticated;
revoke all on function blocktok.item_card(blocktok.items, text) from public, anon, authenticated;
revoke all on function blocktok.keep_token_games() from public, anon, authenticated;
revoke all on function blocktok.coin_card(blocktok.coins, text) from public, anon, authenticated;
revoke all on function public.blocktok_coins(text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.blocktok_coins(text, text, text, jsonb) to service_role;
commit;

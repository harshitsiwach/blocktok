-- Run in the Supabase SQL editor. Only the server may call the function.
begin;
create schema if not exists blocktok;
revoke all on schema blocktok from public, anon, authenticated;
create table if not exists blocktok.posts (
  id bigint generated always as identity primary key,
  author text not null,
  body text not null check (length(trim(body)) between 1 and 280),
  created timestamptz not null default now()
);
create index if not exists by_author on blocktok.posts(author,id desc);
create table if not exists blocktok.likes (
  post bigint references blocktok.posts(id) on delete cascade,
  actor text not null,
  primary key(post,actor)
);
alter table blocktok.posts enable row level security;
alter table blocktok.likes enable row level security;
create or replace function public.blocktok_posts(action text, actor text, content text, target bigint, cursor bigint)
returns table(id bigint,author text,body text,created timestamptz,likes bigint,liked boolean)
language plpgsql security definer set search_path = '' as $$
begin
  if action='post' then
    insert into blocktok.posts as p(author,body) values ($2,content) returning p.id into target;
  elsif action='like' then
    insert into blocktok.likes(post,actor) select p.id,$2 from blocktok.posts p where p.id=target on conflict do nothing;
  elsif action='unlike' then
    delete from blocktok.likes l where l.post=target and l.actor=$2;
  end if;
  return query
    select p.id,p.author,p.body,p.created,
      (select count(*) from blocktok.likes l where l.post=p.id),
      exists(select 1 from blocktok.likes l where l.post=p.id and l.actor=$2)
    from blocktok.posts p
    where (target is null or p.id=target) and ($5 is null or p.id<$5)
      and (action<>'mine' or p.author=$2)
    order by case when action='random' then random() end,p.id desc limit 21;
end;
$$;
revoke all on function public.blocktok_posts(text,text,text,bigint,bigint) from public,anon,authenticated;
grant execute on function public.blocktok_posts(text,text,text,bigint,bigint) to service_role;
commit;

-- Explicit account storage only. No EPUB bytes, filename, title or excerpts.
begin;
create table if not exists public.lex_epub_checkpoints(
 user_id uuid not null references auth.users(id) on delete cascade,
 book_key text not null check(book_key ~ '^(sample-v1|[a-f0-9]{64})$'),
 chapter integer check(chapter between 0 and 279),
 paragraph integer check(paragraph between 0 and 44999),
 note text not null default '' check(char_length(note)<=1500),
 updated_at timestamptz not null default now(),
 primary key(user_id,book_key),
 check((chapter is null)=(paragraph is null))
);
alter table public.lex_epub_checkpoints enable row level security;
revoke all on public.lex_epub_checkpoints from public,anon,authenticated,service_role;
grant select,insert,update,delete on public.lex_epub_checkpoints to service_role;
create or replace function public.lex_epub_get(p_user uuid,p_book text)
returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce((select jsonb_build_object('saved',true,'chapter',chapter,'paragraph',paragraph,'note',note,'updatedAt',updated_at)
 from public.lex_epub_checkpoints where user_id=p_user and book_key=p_book),
 jsonb_build_object('saved',false,'chapter',null,'paragraph',null,'note',''));
$$;
create or replace function public.lex_epub_write(p_user uuid,p_book text,p_action text,p_chapter integer default null,p_paragraph integer default null,p_note text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if p_user is null or p_book is null or p_book !~ '^(sample-v1|[a-f0-9]{64})$' or p_action is null or p_action not in ('position','note','clear') then
 return jsonb_build_object('error','invalid'); end if;
 if p_action='position' and (p_chapter is null or p_chapter not between 0 and 279 or p_paragraph is null or p_paragraph not between 0 and 44999 or p_note is not null)
 or p_action='note' and (p_note is null or char_length(p_note)>1500 or p_chapter is not null or p_paragraph is not null)
 or p_action='clear' and (p_note is not null or p_chapter is not null or p_paragraph is not null)
 then return jsonb_build_object('error','invalid'); end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('lex-epub:'||p_user::text,0));
 if p_action='clear' then
  delete from public.lex_epub_checkpoints where user_id=p_user and book_key=p_book;
  return jsonb_build_object('deleted',found);
 end if;
 if not exists(select 1 from public.lex_epub_checkpoints where user_id=p_user and book_key=p_book)
 and (select count(*) from public.lex_epub_checkpoints where user_id=p_user)>=300 then return jsonb_build_object('error','limit'); end if;
 if p_action='position' then
  insert into public.lex_epub_checkpoints(user_id,book_key,chapter,paragraph) values(p_user,p_book,p_chapter,p_paragraph)
  on conflict(user_id,book_key) do update set chapter=excluded.chapter,paragraph=excluded.paragraph,updated_at=clock_timestamp();
 else
  insert into public.lex_epub_checkpoints(user_id,book_key,note) values(p_user,p_book,p_note)
  on conflict(user_id,book_key) do update set note=excluded.note,updated_at=clock_timestamp();
 end if;
 return public.lex_epub_get(p_user,p_book);
end $$;
revoke all on function public.lex_epub_get(uuid,text),public.lex_epub_write(uuid,text,text,integer,integer,text) from public,anon,authenticated,service_role;
grant execute on function public.lex_epub_get(uuid,text),public.lex_epub_write(uuid,text,text,integer,integer,text) to service_role;
commit;

-- Additive, reviewed media study text; no third-party text imported automatically.
begin;
create or replace function public.lex_media_study_valid(p jsonb)
returns boolean language sql immutable set search_path='' as $$
 select coalesce(jsonb_typeof(p)='object'
 and (p-array['text','rights','source'])='{}'::jsonb
 and jsonb_typeof(p->'text')='string'
 and char_length(btrim(p->>'text')) between 1 and 12000
 and jsonb_typeof(p->'rights')='string' and p->>'rights' in ('owned','licensed','public-domain')
 and jsonb_typeof(p->'source')='string' and char_length(btrim(p->>'source')) between 1 and 500,false);
$$;
-- This pure validator cannot read account or private data. The trigger calls it as the authenticated writer.
revoke all on function public.lex_media_study_valid(jsonb) from public,anon,authenticated;
grant execute on function public.lex_media_study_valid(jsonb) to authenticated,service_role;
create or replace function public.validate_resource_course_context()
returns trigger language plpgsql set search_path='' as $$
declare
  c_level text; c_collection text; c_status text;
  d jsonb := new.media_details; episode jsonb;
  year_number numeric; season_number numeric; episode_number numeric; duration_number numeric;
  episode_key integer; seen_episode_keys integer[] := '{}'::integer[];
  value_text text; url_parts text[];
begin
  if new.course_id is not null then
    select level_code,collection,status into c_level,c_collection,c_status
      from public.courses where id=new.course_id;
    if c_collection is null then raise exception 'Unknown course_id: %',new.course_id; end if;
    if c_collection<>new.collection then raise exception 'Resource collection mismatches book'; end if;
    if c_level is distinct from new.level_code then raise exception 'Resource level mismatches book'; end if;
    if new.status='published' and c_status<>'published' then
      raise exception 'Published resource requires published book';
    end if;
  elsif new.collection in ('library','special') then
    raise exception 'Book asset must reference a book';
  end if;
  if new.collection='media' then
    if new.course_id is not null then raise exception 'Independent media cannot reference book'; end if;
    if new.type not in ('Film','Series','Cartoon','Podcast','Music','Article') then
      raise exception 'Invalid independent media type';
    end if;
  end if;

  if d is null or d='{}'::jsonb then return new; end if;
  if jsonb_typeof(d) is distinct from 'object'
    or new.collection is distinct from 'media' or new.course_id is not null
    or coalesce(new.type,'') not in ('Film','Video','Series','Cartoon','Podcast','Music','Audio')
  then raise check_violation using message='Media details require an independent supported media type'; end if;
  if (d - array['year','creator','album','episodes','study'])<>'{}'::jsonb then
    raise check_violation using message='Unsupported media details field';
  end if;

  if (d ? 'study' or jsonb_path_exists(d,'$.episodes[*].study')) and octet_length(d::text)>262144 then raise check_violation using message='Media study metadata too large'; end if;
  if d ? 'study' and not public.lex_media_study_valid(d->'study') then raise check_violation using message='Study text requires rights and source'; end if;
  if d ? 'year' then
    if jsonb_typeof(d->'year') is distinct from 'number' then raise check_violation using message='Invalid media year'; end if;
    year_number := (d->>'year')::numeric;
    if year_number not between 1888 and 2100 or trunc(year_number)<>year_number then
      raise check_violation using message='Invalid media year';
    end if;
  end if;
  if d ? 'creator' and (jsonb_typeof(d->'creator') is distinct from 'string' or char_length(d->>'creator')>120) then
    raise check_violation using message='Invalid media creator';
  end if;
  if d ? 'album' and (
    new.type not in ('Music','Audio') or jsonb_typeof(d->'album') is distinct from 'string' or char_length(d->>'album')>120
  ) then raise check_violation using message='Invalid media album'; end if;

  if d ? 'episodes' then
    if new.type not in ('Series','Cartoon','Podcast') or jsonb_typeof(d->'episodes') is distinct from 'array' then
      raise check_violation using message='Invalid media episodes';
    end if;
    if jsonb_array_length(d->'episodes')>80 then raise check_violation using message='Too many media episodes'; end if;
    for episode in select value from jsonb_array_elements(d->'episodes') loop
      if jsonb_typeof(episode) is distinct from 'object' then
        raise check_violation using message='Invalid media episode';
      end if;
      if (episode-array['season','number','title','url','durationMinutes','description','study'])<>'{}'::jsonb
        or jsonb_typeof(episode->'season') is distinct from 'number'
        or jsonb_typeof(episode->'number') is distinct from 'number'
        or jsonb_typeof(episode->'title') is distinct from 'string'
        or jsonb_typeof(episode->'url') is distinct from 'string'
      then raise check_violation using message='Incomplete or unsupported media episode'; end if;

      if episode ? 'study' and not public.lex_media_study_valid(episode->'study') then raise check_violation using message='Episode study text requires rights and source'; end if;
      season_number := (episode->>'season')::numeric;
      episode_number := (episode->>'number')::numeric;
      if season_number not between 1 and 100 or trunc(season_number)<>season_number
        or episode_number not between 1 and 1000 or trunc(episode_number)<>episode_number
        or (new.type='Podcast' and season_number<>1)
      then raise check_violation using message='Invalid media episode numbering'; end if;
      episode_key := season_number::integer * 1000 + episode_number::integer;
      if episode_key=any(seen_episode_keys) then raise check_violation using message='Duplicate media episode number'; end if;
      seen_episode_keys := array_append(seen_episode_keys,episode_key);

      value_text := episode->>'title';
      if char_length(value_text) not between 1 and 160 or value_text~'^[[:space:]]|[[:space:]]$' then
        raise check_violation using message='Invalid media episode title';
      end if;
      value_text := episode->>'url';
      if char_length(value_text)>2048 or value_text~'[[:space:][:cntrl:]]' or strpos(value_text,chr(92))>0 then
        raise check_violation using message='Invalid media episode URL';
      end if;
      -- A restricted HTTPS URL authority with no userinfo. The path/query may
      -- contain @, while the authority may not; browser-normalized URLs fit.
      url_parts := regexp_match(value_text,
        '^https://([a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.?|\[[0-9a-f:.]+\])(?::([0-9]{1,5}))?(?:[/?#].*)?$','i');
      if url_parts is null or (url_parts[2] is not null and url_parts[2]::integer not between 1 and 65535) then
        raise check_violation using message='Invalid media episode URL';
      end if;
      if left(url_parts[1],1)='[' then
        begin
          if family(substr(url_parts[1],2,length(url_parts[1])-2)::inet)<>6 then
            raise check_violation using message='Invalid media episode URL';
          end if;
        exception when invalid_text_representation then raise check_violation using message='Invalid media episode URL';
        end;
      end if;
      if episode ? 'durationMinutes' then
        if jsonb_typeof(episode->'durationMinutes') is distinct from 'number' then
          raise check_violation using message='Invalid media episode duration';
        end if;
        duration_number := (episode->>'durationMinutes')::numeric;
        if duration_number not between 0 and 1440 then raise check_violation using message='Invalid media episode duration'; end if;
      end if;
      if episode ? 'description' then
        value_text := episode->>'description';
        if jsonb_typeof(episode->'description') is distinct from 'string'
          or char_length(value_text)>500 or value_text~'^[[:space:]]|[[:space:]]$'
        then raise check_violation using message='Invalid media episode description'; end if;
      end if;
    end loop;
  end if;
  return new;
end $$;

revoke all on function public.validate_resource_course_context() from public,anon,authenticated;
commit;

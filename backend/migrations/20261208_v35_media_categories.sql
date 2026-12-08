-- Expand the independent media types without rewriting existing rows.
create or replace function public.validate_resource_course_context()
returns trigger language plpgsql set search_path='' as $$
declare c_level text; c_collection text; c_status text;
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
  return new;
end $$;

revoke all on function public.validate_resource_course_context() from public,anon,authenticated;

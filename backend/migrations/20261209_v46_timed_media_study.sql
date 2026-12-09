-- Preserve v42 text-only records; optional ordered, non-overlapping caption cues.
begin;
create or replace function public.lex_media_study_valid(p jsonb)
returns boolean language plpgsql immutable set search_path='' as $$
declare cue jsonb; s numeric; e numeric; prev numeric:=0;
begin
 if not coalesce(jsonb_typeof(p)='object'
 and (p-array['text','rights','source','cues'])='{}'::jsonb
 and jsonb_typeof(p->'text')='string'
 and char_length(btrim(p->>'text')) between 1 and 12000
 and jsonb_typeof(p->'rights')='string' and p->>'rights' in ('owned','licensed','public-domain')
 and jsonb_typeof(p->'source')='string' and char_length(btrim(p->>'source')) between 1 and 500,false) then return false; end if;
 if not p?'cues' then return true; end if;
 if jsonb_typeof(p->'cues') is distinct from 'array' then return false; end if;
 if jsonb_array_length(p->'cues') not between 1 and 120 then return false; end if;
 for cue in select value from jsonb_array_elements(p->'cues') loop
  if not coalesce(jsonb_typeof(cue)='object' and (cue-array['start','end','text'])='{}'::jsonb
   and jsonb_typeof(cue->'start')='number' and jsonb_typeof(cue->'end')='number'
   and jsonb_typeof(cue->'text')='string' and char_length(btrim(cue->>'text')) between 1 and 300,false)
  then return false; end if;
  s:=(cue->>'start')::numeric; e:=(cue->>'end')::numeric;
  if s<prev or s<0 or e<=s or e>86400 then return false; end if;
  prev:=e;
 end loop;
 return true;
end;
$$;
revoke all on function public.lex_media_study_valid(jsonb) from public,anon,authenticated;
grant execute on function public.lex_media_study_valid(jsonb) to authenticated,service_role;
commit;

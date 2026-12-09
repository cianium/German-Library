-- Narrow the existing Author role to article writing only. Preserve historical
-- resource rows and files, published access, and all editor/admin permissions.
begin;
drop policy if exists "resources select own or staff" on public.resources;
drop policy if exists "resources select published or editors" on public.resources;
create policy "resources select published or editors" on public.resources for select to authenticated
 using(status='published' or (select private.is_editor_or_admin()));
drop policy if exists "resources insert staff or own draft" on public.resources;
drop policy if exists "resources update staff or own draft" on public.resources;
drop policy if exists "resources insert editors only" on public.resources;
create policy "resources insert editors only" on public.resources for insert to authenticated
 with check((select private.is_editor_or_admin()));
drop policy if exists "resources update editors only" on public.resources;
create policy "resources update editors only" on public.resources for update to authenticated
 using((select private.is_editor_or_admin())) with check((select private.is_editor_or_admin()));
-- Restrictive guards also constrain any older permissive policy accidentally left in place.
drop policy if exists "writer isolation resource read" on public.resources;
create policy "writer isolation resource read" on public.resources as restrictive for select to authenticated
 using(status='published' or (select private.is_editor_or_admin()));
drop policy if exists "writer isolation resource insert" on public.resources;
create policy "writer isolation resource insert" on public.resources as restrictive for insert to authenticated
 with check((select private.is_editor_or_admin()));
drop policy if exists "writer isolation resource update" on public.resources;
create policy "writer isolation resource update" on public.resources as restrictive for update to authenticated
 using((select private.is_editor_or_admin())) with check((select private.is_editor_or_admin()));
drop policy if exists "writer isolation resource delete" on public.resources;
create policy "writer isolation resource delete" on public.resources as restrictive for delete to authenticated
 using((select private.is_editor_or_admin()));

drop policy if exists "resource files read own or staff" on storage.objects;
drop policy if exists "resource files insert own or staff" on storage.objects;
drop policy if exists "resource files update own or staff" on storage.objects;
drop policy if exists "resource files delete own or staff" on storage.objects;
drop policy if exists "resource files editor read" on storage.objects;
create policy "resource files editor read" on storage.objects for select to authenticated
 using(bucket_id='resource-files' and (select private.is_editor_or_admin()));
drop policy if exists "resource files editor insert" on storage.objects;
create policy "resource files editor insert" on storage.objects for insert to authenticated
 with check(bucket_id='resource-files' and (select private.is_editor_or_admin()));
drop policy if exists "resource files editor update" on storage.objects;
create policy "resource files editor update" on storage.objects for update to authenticated
 using(bucket_id='resource-files' and (select private.is_editor_or_admin()))
 with check(bucket_id='resource-files' and (select private.is_editor_or_admin()));
drop policy if exists "resource files editor delete" on storage.objects;
create policy "resource files editor delete" on storage.objects for delete to authenticated
 using(bucket_id='resource-files' and (select private.is_editor_or_admin()));
drop policy if exists "writer isolation storage insert" on storage.objects;
create policy "writer isolation storage insert" on storage.objects as restrictive for insert to authenticated
 with check(bucket_id<>'resource-files' or (select private.is_editor_or_admin()));
drop policy if exists "writer isolation storage update" on storage.objects;
create policy "writer isolation storage update" on storage.objects as restrictive for update to authenticated
 using(bucket_id<>'resource-files' or (select private.is_editor_or_admin()))
 with check(bucket_id<>'resource-files' or (select private.is_editor_or_admin()));
drop policy if exists "writer isolation storage delete" on storage.objects;
create policy "writer isolation storage delete" on storage.objects as restrictive for delete to authenticated
 using(bucket_id<>'resource-files' or (select private.is_editor_or_admin()));
-- Existing author article policies and article-drafts bucket remain untouched.
commit;

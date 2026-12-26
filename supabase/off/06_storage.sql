-- 06_storage.sql  (실행 순서 6/8, 설계 2차_연결_표.md 2-4)
-- 목적: 캡쳐 저장소 버킷 captures(공개 읽기, 128KB, webp·jpeg)와 경로·개수 정책, post_attach().
--       게시판 잠금 중(D-83)에는 can_post() 가 거짓이라 업로드도 거부된다. 화면은 아직 부르지 않는다.
-- 선행: 03_board. 다시 실행해도 안전하다. 버킷·파일은 SQL 로 지우지 않는다(저장소가 직접 삭제를 막음).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('captures', 'captures', true, 131072, array['image/webp', 'image/jpeg'])
on conflict (id) do update set public = true, file_size_limit = 131072, allowed_mime_types = array['image/webp', 'image/jpeg'];

-- 정책 판단은 definer 도우미가 한다: posts.uid 열 권한을 회수했으므로(D-132) 정책 식이 호출자 권한으로 posts.uid 를 읽으면 permission denied 가 난다.
-- p_mode 'insert' = 내 글·그림 없음·10분 이내·이름이 정확히 p/<글id>.webp|jpg·그 글의 다른 확장자 파일이 아직 없음 / 'own' = 내 글의 파일 이름.
create or replace function public.gn_post_file_ok(p_name text, p_mode text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare v_id uuid;
begin
  if auth.uid() is null or p_name is null or p_name !~ '^p/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg)$' then return false; end if;
  v_id := substring(p_name from 3 for 36)::uuid;
  if p_mode = 'insert' then
    return exists (select 1 from public.posts p
                    where p.id = v_id and p.uid = auth.uid() and p.img is null and p.created_at > now() - interval '10 minutes')
       and not exists (select 1 from storage.objects o
                        where o.bucket_id = 'captures'
                          and o.name in ('p/' || v_id::text || '.webp', 'p/' || v_id::text || '.jpg'));
  elsif p_mode = 'own' then
    return exists (select 1 from public.posts p where p.id = v_id and p.uid = auth.uid());
  end if;
  return false;
end $$;
revoke all on function public.gn_post_file_ok(text, text) from public, anon;
grant execute on function public.gn_post_file_ok(text, text) to authenticated;

-- 올리기: 고정 폴더 p/, 글 1개에 그림 1장 (경로에 uid 없음, D-134). 판단은 gn_post_file_ok('insert')
drop policy if exists captures_insert on storage.objects;
create policy captures_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'captures' and public.can_post() and public.gn_post_file_ok(name, 'insert'));
-- 덮어쓰기(update) 정책은 없다. 지우기·찾기는 글 주인 또는 어드민(지우려면 먼저 찾을 수 있어야 한다). 읽기는 공개 버킷 주소로.
drop policy if exists captures_select on storage.objects;
create policy captures_select on storage.objects for select to authenticated
  using (bucket_id = 'captures' and (public.is_admin() or public.gn_post_file_ok(name, 'own')));
drop policy if exists captures_delete on storage.objects;
create policy captures_delete on storage.objects for delete to authenticated
  using (bucket_id = 'captures' and (public.is_admin() or public.gn_post_file_ok(name, 'own')));

-- 그림 올린 뒤 호출: 그 경로의 파일이 실제로 있으면 posts.img 를 채운다(내 글·그림 없는 글만)
create or replace function public.post_attach(p_post_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_path text;
begin
  if not public.gn_feature('board_write') then raise exception 'feature_off' using errcode = 'P0001'; end if;
  if not public.can_post() then raise exception 'need_member' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.posts where id = p_post_id and uid = auth.uid() and img is null) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  select o.name into v_path from storage.objects o
   where o.bucket_id = 'captures'
     and o.name in ('p/' || p_post_id::text || '.webp', 'p/' || p_post_id::text || '.jpg')
   limit 1;
  if v_path is null then raise exception 'not_found' using errcode = 'P0001'; end if;
  update public.posts set img = v_path where id = p_post_id;
  return v_path;
end $$;
revoke all on function public.post_attach(uuid) from public, anon;
grant execute on function public.post_attach(uuid) to authenticated;

-- 옛 형식('<uid>/...') img 값 정리(D-134). 옛 파일은 대시보드에서 지운다. p/ 값·null 은 건드리지 않아 다시 실행해도 안전하다.
update public.posts set img = null where img ~ '^[0-9a-f-]{36}/';

-- check_07_misc.sql: [06] 캡쳐 저장소, [07] 탈퇴·정리
-- 단독 실행: SQL Editor 에 이 파일 하나만 통째로 붙여 넣는다(공통 준비·결과 출력 포함, 다른 check 파일과 독립).
-- 전제: 01_base·02_members·03_board·07_misc(06_storage 는 있으면 함께) 를 실행한 뒤. gn_test 스키마·가짜 계정을 만들고 시험한 뒤 일부러 오류를 내 모두 되돌리므로 아무것도 남지 않는다.
-- 결과: 마지막 표의 result 열이 전부 PASS 이면 통과. FAIL·"중단:" 줄은 그 줄(name)을 그대로 알려 준다.
-- 공통 준비(헬퍼·가짜 계정·결과 출력)는 check_*.sql 이 같은 내용으로 갖는다. 고치면 모든 파일에 같이 고친다(D-108).
-- [미확인] auth.users 에 가짜 행을 넣을 때 필수 열이 더 있으면 "가짜 계정" 부분만 고친다(실제 uid·주소는 쓰지 않는다).
do $main$
declare r text; c text; v_st boolean := to_regprocedure('public.post_attach(uuid)') is not null;
begin
  begin
  create schema gn_test;
  create table gn_test.res (n serial, name text, result text);
  create table gn_test.ids (who text primary key, uid uuid);

  -- 도우미: 결과 기록·uid 찾기는 소유자 권한(security definer)으로 돌아 역할을 바꿔도 표 권한·RLS 와 무관하다
  create function gn_test.rec(p_name text, p_ok boolean) returns void language sql security definer set search_path = '' as
  $$ insert into gn_test.res (name, result) values (p_name, case when p_ok then 'PASS' else 'FAIL' end) $$;
  create function gn_test.uid(p_who text) returns uuid language sql stable security definer set search_path = '' as
  $$ select uid from gn_test.ids where who = p_who $$;
  -- 열 권한 회수(D-132) 뒤에도 본인 글 id 를 찾도록 소유자 권한 도우미를 둔다
  create function gn_test.post_of(p_who text) returns uuid language sql stable security definer set search_path = '' as
  $$ select id from public.posts where uid = gn_test.uid(p_who) order by created_at limit 1 $$;
  create function gn_test.post_noimg(p_who text) returns uuid language sql stable security definer set search_path = '' as
  $$ select id from public.posts where uid = gn_test.uid(p_who) and img is null and created_at > now() - interval '10 minutes' order by created_at desc limit 1 $$;
  -- 로그인 흉내 / 되돌리기 (호출자 권한)
  create function gn_test.as_user(p_who text, p_anon boolean) returns void language plpgsql as $$
  begin
    perform set_config('request.jwt.claims',
      json_build_object('sub', gn_test.uid(p_who), 'role', 'authenticated', 'is_anonymous', p_anon)::text, true);
    execute 'set local role authenticated';
  end $$;
  create function gn_test.back() returns void language plpgsql as $$ begin execute 'reset role'; end $$;
  -- sql 을 실행해서 예외가 나야 PASS (호출자 권한으로 실행)
  create function gn_test.denied(p_name text, p_sql text) returns void language plpgsql as $$
  begin
    begin execute p_sql; perform gn_test.rec(p_name, false);
    exception when others then perform gn_test.rec(p_name, true); end;
  end $$;
  -- sql 이 예외 없이 끝나야 PASS
  create function gn_test.allowed(p_name text, p_sql text) returns void language plpgsql as $$
  begin
    begin execute p_sql; perform gn_test.rec(p_name, true);
    exception when others then perform gn_test.rec(p_name || ' (' || sqlerrm || ')', false); end;
  end $$;
  -- sql 을 실행해서 지정한 오류 메시지(raise exception 의 코드)가 나야 PASS
  create function gn_test.raises(p_name text, p_sql text, p_msg text) returns void language plpgsql as $$
  begin
    begin execute p_sql; perform gn_test.rec(p_name, false);
    exception when others then perform gn_test.rec(p_name || ' (' || sqlerrm || ')', sqlerrm = p_msg); end;
  end $$;
  -- 한 값을 돌려주는 sql 이 기대한 문자열과 같아야 PASS (예외도 FAIL)
  create function gn_test.eq(p_name text, p_sql text, p_want text) returns void language plpgsql as $$
  declare v text;
  begin
    begin execute p_sql into v; perform gn_test.rec(p_name, v is not distinct from p_want);
    exception when others then perform gn_test.rec(p_name || ' (' || sqlerrm || ')', false); end;
  end $$;
  grant usage on schema gn_test to public;
  grant execute on all functions in schema gn_test to public;

  -- 가짜 계정: 익명 2, 회원 1, 어드민 1 (uid 는 무작위로 만들어 이 블록에서만 쓴다)
  insert into gn_test.ids values ('anon1', gen_random_uuid()), ('anon2', gen_random_uuid()), ('mem1', gen_random_uuid()), ('adm1', gen_random_uuid());
  insert into auth.users (id, aud, role, is_anonymous)
    select uid, 'authenticated', 'authenticated', who like 'anon%' from gn_test.ids;
  insert into public.admins (uid) select uid from gn_test.ids where who = 'adm1';
  -- 실제 자료가 있는 DB(라이브 포함)에서도 같은 결과가 나게 시험이 세는 자료를 비운다. 이 블록은 끝의 gn_undo 로 모두 되돌린다.
  if to_regclass('public.posts') is not null then delete from public.posts; end if;   -- 댓글·좋아요 cascade

  update public.app_config set value = '{"login":false,"board_write":false,"names_anon":true}' where key = 'features';
  update public.app_config set value = '"2026-10"' where key = 'terms_ver';
  -- 도배 한도는 일부러 풀어 둔다(시험이 한 트랜잭션 안에서 연달아 쓰므로). 도배는 check_05_limits.sql 이 기본값으로 따로 시험한다.
  update public.app_config set value = '{"post":{"gap_s":0,"per10m":1000,"per1h":1000,"dup_h":0},"comment":{"gap_s":0,"per10m":1000,"per1h":1000,"dup_h":0},"name":{"gap_s":0,"per10m":1000,"per1h":1000},"nick":{"per1h":1000}}' where key = 'limits';
  -- 준비: 회원 mem1 (02 절의 가입·닉네임 변경 결과와 같은 상태, 결과 항목 아님)
  perform gn_test.as_user('mem1', false);
  insert into public.members (uid, nick, age_ok, terms_ver) values (gn_test.uid('mem1'), 'new', true, '2026-10');
  perform gn_test.back();
  -- 준비: mem1 의 글 'hello' (03 절과 같은 상태, 결과 항목 아님)
  update public.app_config set value = '{"login":false,"board_write":true,"names_anon":true}' where key = 'features';
  perform gn_test.as_user('mem1', false);
  insert into public.posts (uid, body) values (gn_test.uid('mem1'), 'hello');
  perform gn_test.back();
  update public.app_config set value = '{"login":false,"board_write":false,"names_anon":true}' where key = 'features';

  -- ===== [06] 캡쳐 저장소 =====
  -- 06 이 적용돼 있지 않으면(supabase/off/) 저장소 시험은 건너뛴다. 글 지우기·img 정리 시험은 항상 한다.
  if v_st then
  perform gn_test.eq('06 버킷 captures: 공개·128KB', $$select b.public::text || '/' || b.file_size_limit::text from storage.buckets b where b.id = 'captures'$$, 'true/131072');
  end if;
  update public.app_config set value = '{"login":false,"board_write":true,"names_anon":true}' where key = 'features';
  if v_st then
  perform gn_test.as_user('mem1', false);
  perform gn_test.allowed('06 켬: 회원이 자기 글 그림 올리기', $$insert into storage.objects (bucket_id, name) select 'captures', 'p/' || id::text || '.webp' from public.posts where id = gn_test.post_of('mem1') limit 1$$);
  perform gn_test.denied('06 옛 형식 <uid>/<글id> 올리기 거부', $$insert into storage.objects (bucket_id, name) select 'captures', gn_test.uid('mem1')::text || '/' || id::text || '.jpg' from public.posts where id = gn_test.post_of('mem1') limit 1$$);
  perform gn_test.denied('06 글과 맞지 않는 파일 이름 거부', $$insert into storage.objects (bucket_id, name) values ('captures', 'p/' || gen_random_uuid()::text || '.webp')$$);
  perform gn_test.raises('06 같은 글 다른 확장자 두 번째 올리기 거부(RLS)', $$insert into storage.objects (bucket_id, name) select 'captures', 'p/' || id::text || '.jpg' from public.posts where id = gn_test.post_of('mem1') limit 1$$, 'new row violates row-level security policy for table "objects"');
  perform gn_test.allowed('06 post_attach 로 img 채우기', $$select public.post_attach(id) from public.posts where id = gn_test.post_of('mem1') limit 1$$);
  perform gn_test.eq('06 img 경로 모양', $$select (img = 'p/' || id::text || '.webp')::text from public.posts where id = gn_test.post_of('mem1') limit 1$$, 'true');
  perform gn_test.denied('06 그림이 붙은 글에 두 번째 올리기 거부', $$insert into storage.objects (bucket_id, name) select 'captures', 'p/' || id::text || '.jpg' from public.posts where id = gn_test.post_of('mem1') limit 1$$);
  perform gn_test.back();
  perform gn_test.as_user('mem2', false);
  perform gn_test.eq('06 남이 mem1 그림 찾기 거부(0건)', $$select count(*)::text from storage.objects where bucket_id = 'captures' and name = 'p/' || gn_test.post_of('mem1')::text || '.webp'$$, '0');
  -- 저장소의 직접 삭제 차단 트리거(storage.protect_delete)를 풀어 정책만 시험한다(트리거가 없어도 무해)
  perform set_config('storage.allow_delete_query', 'true', true);
  perform gn_test.eq('06 남이 mem1 그림 지우기 거부(0건)', $$with d as (delete from storage.objects where bucket_id = 'captures' and name = 'p/' || gn_test.post_of('mem1')::text || '.webp' returning 1) select count(*)::text from d$$, '0');
  perform gn_test.denied('06 남의 글 그림 올리기 거부', $$insert into storage.objects (bucket_id, name) select 'captures', 'p/' || id::text || '.jpg' from public.posts where id = gn_test.post_of('mem1') limit 1$$);
  perform gn_test.back();
  perform gn_test.as_user('adm1', false);
  perform gn_test.eq('06 어드민 그림 찾기 허용', $$select count(*)::text from storage.objects where bucket_id = 'captures' and name = 'p/' || gn_test.post_of('mem1')::text || '.webp'$$, '1');
  perform gn_test.back();
  end if;
  -- 정리 문 재실행: 옛 형식 img 만 null, p/ 값은 유지
  update public.posts set img = gn_test.uid('mem1')::text || '/' || id::text || '.webp' where id = gn_test.post_of('mem1');
  update public.posts set img = null where img ~ '^[0-9a-f-]{36}/';
  perform gn_test.eq('06 정리 문: 옛 형식 img → null', $$select (img is null)::text from public.posts where id = gn_test.post_of('mem1')$$, 'true');
  update public.posts set img = 'p/' || id::text || '.webp' where id = gn_test.post_of('mem1');
  update public.posts set img = null where img ~ '^[0-9a-f-]{36}/';
  perform gn_test.eq('06 정리 문: p/ 값은 유지', $$select (img = 'p/' || id::text || '.webp')::text from public.posts where id = gn_test.post_of('mem1')$$, 'true');
  perform gn_test.as_user('mem1', false);
  if v_st then
  perform gn_test.eq('06 주인 그림 찾기', $$select count(*)::text from storage.objects where bucket_id = 'captures' and name = 'p/' || gn_test.post_of('mem1')::text || '.webp'$$, '1');
  perform set_config('storage.allow_delete_query', 'true', true);
  perform gn_test.eq('06 주인 그림 지우기 허용(1건)', $$with d as (delete from storage.objects where bucket_id = 'captures' and name = 'p/' || gn_test.post_of('mem1')::text || '.webp' returning 1) select count(*)::text from d$$, '1');
  end if;
  perform gn_test.allowed('06 둘째 글(그림 없음)', format($$insert into public.posts (uid, body) values (%L, 'second')$$, gn_test.uid('mem1')));
  perform gn_test.back();
  if v_st then
  perform gn_test.as_user('anon1', true);
  perform gn_test.raises('06 익명 post_attach 거부', $$select public.post_attach(id) from public.posts limit 1$$, 'need_member');
  perform gn_test.back();
  end if;
  update public.app_config set value = '{"login":false,"board_write":false,"names_anon":true}' where key = 'features';
  perform gn_test.as_user('mem1', false);
  if v_st then
  perform gn_test.denied('06 잠금: 업로드 거부', $$insert into storage.objects (bucket_id, name) select 'captures', 'p/' || gn_test.post_noimg('mem1')::text || '.webp'$$);
  perform gn_test.raises('06 잠금: post_attach feature_off', $$select public.post_attach(gn_test.post_noimg('mem1'))$$, 'feature_off');
  end if;
  perform gn_test.allowed('06 글 지우기(본인)', $$delete from public.posts where id = gn_test.post_of('mem1')$$);
  perform gn_test.back();
  perform gn_test.eq('06 글을 지우면 댓글·좋아요도 함께', 'select (select count(*) from public.post_comments)::text || (select count(*) from public.post_likes)::text', '00');


  -- ===== [07] 탈퇴·정리 =====
  perform gn_test.as_user('anon1', true);
  perform gn_test.denied('07 익명 member_leave 거부', 'select public.member_leave()');
  perform gn_test.denied('07 일반 방문자 daily_cleanup 거부', 'select public.daily_cleanup()');
  perform gn_test.back();
  perform gn_test.as_user('adm1', false);
  perform gn_test.allowed('07 어드민 daily_cleanup 허용', 'select public.daily_cleanup()');
  perform gn_test.back();
  -- 8일 전에 만든 익명 계정은 90일 전이 아니므로 남아 있어야 한다
  update auth.users set created_at = now() - interval '8 days' where id in (select uid from gn_test.ids where who like 'anon%');
  perform gn_test.as_user('adm1', false);
  perform gn_test.allowed('07 정리 실행(오래된 익명 계정 포함)', 'select public.daily_cleanup()');
  perform gn_test.back();
  perform gn_test.eq('07 8일 된 익명 계정은 유지', $$select count(*)::text from auth.users where id in (select uid from gn_test.ids where who like 'anon%')$$, '2');
  -- 90일 미접속 익명 계정 삭제(D-104): anon1 은 100일 전부터 기록 없음 -> 삭제, anon2 는 계정은 오래됐지만 세션이 어제 갱신 -> 유지, adm1 은 어드민 -> 유지
  update auth.users set created_at = now() - interval '100 days', last_sign_in_at = now() - interval '100 days', is_anonymous = true
   where id in (select uid from gn_test.ids where who in ('anon1', 'anon2', 'adm1'));
  insert into auth.sessions (id, user_id, created_at, updated_at, refreshed_at)
    select gen_random_uuid(), gn_test.uid('anon2'), now() - interval '100 days', now() - interval '100 days', (now() - interval '1 day') at time zone 'UTC';
  perform gn_test.as_user('adm1', false);
  perform gn_test.eq('07 정리 결과에 익명 삭제 수', $$select (public.daily_cleanup() ->> 'anon')::text$$, '1');
  perform gn_test.back();
  perform gn_test.eq('07 90일 지난 익명 계정 삭제', $$select count(*)::text from auth.users where id = gn_test.uid('anon1')$$, '0');
  perform gn_test.eq('07 세션이 최근인 익명 계정 유지', $$select count(*)::text from auth.users where id = gn_test.uid('anon2')$$, '1');
  perform gn_test.eq('07 어드민 계정 유지', $$select count(*)::text from auth.users where id = gn_test.uid('adm1')$$, '1');
  update auth.users set is_anonymous = false where id = gn_test.uid('adm1');

  perform gn_test.as_user('mem1', false);
  perform gn_test.allowed('07 회원 탈퇴 허용', 'select public.member_leave()');
  perform gn_test.back();
  perform gn_test.eq('07 탈퇴하면 계정 삭제', $$select count(*)::text from auth.users where id = gn_test.uid('mem1')$$, '0');
  perform gn_test.eq('07 탈퇴하면 회원 행·교감 기록 삭제', $$select (select count(*) from public.members where uid = gn_test.uid('mem1'))::text || '/' || (select count(*) from public.bonds where uid = gn_test.uid('mem1'))::text$$, '0/0');


  -- 결과를 변수로 옮긴 뒤 일부러 오류를 내 위의 모든 변경을 되돌린다
  select string_agg(name || chr(31) || result, chr(30) order by n)
         || chr(30) || '== 합계: PASS ' || count(*) filter (where result = 'PASS') || ' / FAIL ' || count(*) filter (where result = 'FAIL') || chr(31)
    into r from gn_test.res;
  raise exception 'gn_undo';
  exception when others then
    if sqlerrm <> 'gn_undo' then
      get stacked diagnostics c = pg_exception_context;
      r := '중단: ' || sqlerrm || ' @ ' || left(replace(c, chr(10), ' / '), 300) || chr(31) || 'FAIL';
    end if;
  end;
  perform set_config('gn.check', coalesce(r, '중단: 결과 없음' || chr(31) || 'FAIL'), false);
end $main$;

-- ===== 결과 (SQL Editor 는 마지막 표만 보여 주므로 한 표로 낸다) =====
select split_part(x, chr(31), 1) as name, split_part(x, chr(31), 2) as result
from unnest(string_to_array(current_setting('gn.check'), chr(30))) with ordinality as t(x, n) order by n;

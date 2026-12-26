-- check_13_seen.sql: [13] 사람 수 집계 seen_now·seen_ping (13_seen.sql 이 없으면 항목 0건)
-- 단독 실행: SQL Editor 에 이 파일 하나만 통째로 붙여 넣는다(공통 준비·결과 출력 포함, 다른 check 파일과 독립).
-- 전제: 01~05·07·13_seen 를 실행한 뒤. gn_test 스키마·가짜 계정을 만들고 시험한 뒤 일부러 오류를 내 모두 되돌리므로 아무것도 남지 않는다.
-- 결과: 마지막 표의 result 열이 전부 PASS 이면 통과. FAIL·"중단:" 줄은 그 줄(name)을 그대로 알려 준다.
-- 공통 준비(헬퍼·가짜 계정·결과 출력)는 check_*.sql 이 같은 내용으로 갖는다. 고치면 모든 파일에 같이 고친다(D-108).
do $main$
declare r text; c text;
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

  -- 가짜 계정: 익명 2, 회원 1, 어드민 1
  insert into gn_test.ids values ('anon1', gen_random_uuid()), ('anon2', gen_random_uuid()), ('mem1', gen_random_uuid()), ('adm1', gen_random_uuid());
  insert into auth.users (id, aud, role, is_anonymous)
    select uid, 'authenticated', 'authenticated', who like 'anon%' from gn_test.ids;
  insert into public.admins (uid) select uid from gn_test.ids where who = 'adm1';

  -- ===== [13] 사람 수 집계 (13_seen.sql 이 있을 때만) =====
  if to_regprocedure('public.seen_ping(text,boolean)') is not null then
    -- 실제 자료가 있는 DB(라이브 포함)에서도 같은 결과가 나게 시험이 세는 자료를 비운다. 이 블록은 끝의 gn_undo 로 모두 되돌린다.
    delete from public.seen_now;
    -- 정적
    perform gn_test.eq('13 seen_ping security definer', $$select prosecdef::text from pg_proc where oid = 'public.seen_ping(text,boolean)'::regprocedure$$, 'true');
    perform gn_test.eq('13 seen_ping search_path 고정', $$select ('search_path=""' = any(proconfig))::text from pg_proc where oid = 'public.seen_ping(text,boolean)'::regprocedure$$, 'true');
    perform gn_test.eq('13 seen_ping anon 실행 불가', $$select has_function_privilege('anon', 'public.seen_ping(text,boolean)', 'execute')::text$$, 'false');
    perform gn_test.eq('13 seen_ping authenticated 실행 가능', $$select has_function_privilege('authenticated', 'public.seen_ping(text,boolean)', 'execute')::text$$, 'true');
    perform gn_test.eq('13 seen_now RLS 켬', $$select relrowsecurity::text from pg_class where oid = 'public.seen_now'::regclass$$, 'true');
    perform gn_test.eq('13 seen_now anon·authenticated 표 권한 없음', $$select (select count(*) from information_schema.role_table_grants where table_schema = 'public' and table_name = 'seen_now' and grantee in ('anon', 'authenticated', 'PUBLIC'))::text$$, '0');
    perform gn_test.eq('13 seen_now 인덱스(at)', $$select count(*)::text from pg_indexes where schemaname = 'public' and tablename = 'seen_now' and indexname = 'seen_now_at_idx'$$, '1');
    execute 'set local role authenticated';
    perform gn_test.denied('13 authenticated 직접 읽기 거부(권한)', 'select uid from public.seen_now');
    perform gn_test.denied('13 authenticated 직접 쓰기 거부', $$insert into public.seen_now (uid, r) values (gen_random_uuid(), 'r:1')$$);
    execute 'reset role';
    -- 로그인 없는 anon 역할은 호출 못 함
    perform set_config('request.jwt.claims', '', true);
    execute 'set local role anon';
    perform gn_test.denied('13 anon 역할 seen_ping 거부', $$select public.seen_ping('r:11')$$);
    execute 'reset role';

    -- 동작
    perform gn_test.as_user('anon1', true);
    perform gn_test.eq('13 첫 호출: 나 한 명', $$select public.seen_ping('r:11')::text$$, '{"all": 1, "here": 1}');
    perform gn_test.back();
    perform gn_test.as_user('anon2', true);
    perform gn_test.eq('13 둘째 호출: 같은 지역 2', $$select public.seen_ping('r:11')::text$$, '{"all": 2, "here": 2}');
    perform gn_test.back();
    perform gn_test.as_user('mem1', false);
    perform gn_test.eq('13 다른 지역: 지역 1·전체 3', $$select public.seen_ping('r:26')::text$$, '{"all": 3, "here": 1}');
    perform gn_test.eq('13 결과에 uid 키·값 없음', format($$select (public.seen_ping('r:26')::text like '%%uid%%' or public.seen_ping('r:26')::text like %L)::text$$, '%' || gn_test.uid('mem1')::text || '%'), 'false');
    perform gn_test.back();
    -- 지역 이동은 바로 반영(20초 안이어도)
    perform gn_test.as_user('anon1', true);
    perform gn_test.eq('13 지역 이동 즉시 반영', $$select public.seen_ping('r:26')::text$$, '{"all": 3, "here": 2}');
    perform gn_test.back();
    perform gn_test.eq('13 표에는 사람마다 한 행', $$select count(*)::text from public.seen_now where uid in (gn_test.uid('anon1'), gn_test.uid('anon2'), gn_test.uid('mem1'))$$, '3');
    -- 같은 지역 20초 안: 쓰기 생략(at 그대로) / 30초 지나면 갱신
    update public.seen_now set at = now() - interval '10 seconds' where uid = gn_test.uid('anon2');
    perform gn_test.as_user('anon2', true); perform public.seen_ping('r:11'); perform gn_test.back();
    perform gn_test.eq('13 20초 안 같은 지역: at 변화 없음', $$select (at < now() - interval '9 seconds')::text from public.seen_now where uid = gn_test.uid('anon2')$$, 'true');
    update public.seen_now set at = now() - interval '30 seconds' where uid = gn_test.uid('anon2');
    perform gn_test.as_user('anon2', true); perform public.seen_ping('r:11'); perform gn_test.back();
    perform gn_test.eq('13 30초 뒤 같은 지역: at 갱신', $$select (at > now() - interval '5 seconds')::text from public.seen_now where uid = gn_test.uid('anon2')$$, 'true');
    -- 150초 넘은 행은 세지 않음(표에는 남음)
    update public.seen_now set at = now() - interval '200 seconds' where uid = gn_test.uid('anon2');
    perform gn_test.as_user('anon1', true);
    perform gn_test.eq('13 150초 넘은 행 제외', $$select public.seen_ping('r:26')::text$$, '{"all": 2, "here": 2}');
    perform gn_test.back();
    -- 잘못된 지역 코드
    perform gn_test.as_user('anon1', true);
    perform gn_test.raises('13 지역 null 거부', $$select public.seen_ping(null)$$, 'bad_region');
    perform gn_test.raises('13 지역 빈 문자열 거부', $$select public.seen_ping('')$$, 'bad_region');
    perform gn_test.raises('13 지역 공백·기호 거부', $$select public.seen_ping('a b;--')$$, 'bad_region');
    perform gn_test.raises('13 지역 41자 거부', $$select public.seen_ping(repeat('a', 41))$$, 'bad_region');
    perform gn_test.allowed('13 지역 40자 허용', $$select public.seen_ping(repeat('a', 40))$$);
    perform gn_test.back();
    -- 나갈 때 내 행 삭제(남의 행은 그대로)
    perform gn_test.as_user('anon1', true);
    perform gn_test.allowed('13 나가기(p_leave)', $$select public.seen_ping(null, true)$$);
    perform gn_test.back();
    perform gn_test.eq('13 나가면 내 행만 지워짐', $$select (count(*) filter (where uid = gn_test.uid('anon1')))::text || '/' || count(*)::text from public.seen_now where uid in (gn_test.uid('anon1'), gn_test.uid('anon2'), gn_test.uid('mem1'))$$, '0/2');
    -- 정리: 1시간 넘은 행만 지움(07 daily_cleanup 이 seen 키를 돌려줌)
    update public.seen_now set at = now() - interval '2 hours' where uid = gn_test.uid('anon2');
    perform gn_test.as_user('adm1', false);
    perform gn_test.eq('13 daily_cleanup 이 1시간 넘은 행만 지움', $$select (public.daily_cleanup() ->> 'seen')$$, '1');
    perform gn_test.back();
    perform gn_test.eq('13 정리 뒤 남은 행(mem1)', $$select count(*)::text from public.seen_now where uid = gn_test.uid('mem1')$$, '1');
    -- 계정 삭제 시 행도 함께(cascade)
    delete from auth.users where id = gn_test.uid('mem1');
    perform gn_test.eq('13 계정 삭제 cascade', $$select count(*)::text from public.seen_now where uid = gn_test.uid('mem1')$$, '0');
  end if;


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

-- check_12_reads.sql: [12] 목록 읽기 함수 board_list·names_list (12_reads.sql 이 없으면 항목 0건)
-- 단독 실행: SQL Editor 에 이 파일 하나만 통째로 붙여 넣는다(공통 준비·결과 출력 포함, 다른 check 파일과 독립).
-- 전제: 01~05·12_reads 를 실행한 뒤. gn_test 스키마·가짜 계정을 만들고 시험한 뒤 일부러 오류를 내 모두 되돌리므로 아무것도 남지 않는다.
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



  -- 가짜 계정: 익명 2, 회원 1, 어드민 1 (uid 는 무작위로 만들어 이 블록에서만 쓴다)
  insert into gn_test.ids values ('anon1', gen_random_uuid()), ('anon2', gen_random_uuid()), ('mem1', gen_random_uuid()), ('adm1', gen_random_uuid());
  insert into auth.users (id, aud, role, is_anonymous)
    select uid, 'authenticated', 'authenticated', who like 'anon%' from gn_test.ids;
  insert into public.admins (uid) select uid from gn_test.ids where who = 'adm1';
  -- 실제 자료가 있는 DB(라이브 포함)에서도 같은 결과가 나게 시험이 세는 자료를 비운다. 이 블록은 끝의 gn_undo 로 모두 되돌린다.
  if to_regclass('public.names2') is not null then delete from public.names2; end if;

  update public.app_config set value = '{"login":false,"board_write":true,"names_anon":true}' where key = 'features';
  update public.app_config set value = '"2026-10"' where key = 'terms_ver';
  update public.app_config set value = '{"post":{"gap_s":0,"per10m":1000,"per1h":1000,"dup_h":0},"comment":{"gap_s":0,"per10m":1000,"per1h":1000,"dup_h":0},"name":{"gap_s":0,"per10m":1000,"per1h":1000},"nick":{"per1h":1000}}' where key = 'limits';
  delete from public.filter_words;
  -- 준비: 회원 mem1 (결과 항목 아님)
  perform gn_test.as_user('mem1', false);
  insert into public.members (uid, nick, age_ok, terms_ver) values (gn_test.uid('mem1'), 'new', true, '2026-10');
  perform gn_test.back();

  -- ===== [12] 목록 읽기 (12_reads.sql 이 있을 때만) =====
  if to_regprocedure('public.board_list(integer)') is not null then
    -- 정적: 존재·definer·search_path·권한
    perform gn_test.eq('12 board_list security definer', $$select prosecdef::text from pg_proc where oid = 'public.board_list(integer)'::regprocedure$$, 'true');
    perform gn_test.eq('12 names_list security definer', $$select prosecdef::text from pg_proc where oid = 'public.names_list(text,integer)'::regprocedure$$, 'true');
    perform gn_test.eq('12 board_list search_path 고정', $$select ('search_path=""' = any(proconfig))::text from pg_proc where oid = 'public.board_list(integer)'::regprocedure$$, 'true');
    perform gn_test.eq('12 names_list search_path 고정', $$select ('search_path=""' = any(proconfig))::text from pg_proc where oid = 'public.names_list(text,integer)'::regprocedure$$, 'true');
    perform gn_test.eq('12 board_list anon 실행 가능', $$select has_function_privilege('anon', 'public.board_list(integer)', 'execute')::text$$, 'true');
    perform gn_test.eq('12 names_list anon 실행 가능', $$select has_function_privilege('anon', 'public.names_list(text,integer)', 'execute')::text$$, 'true');

    -- 준비: mem1 글 1·댓글 1, anon1 좋아요 1, anon1 이름 2(하나는 숨김)
    perform gn_test.as_user('mem1', false);
    insert into public.posts (uid, body) values (gn_test.uid('mem1'), 'hello12');
    perform gn_test.back();
    perform gn_test.as_user('mem1', false);
    insert into public.post_comments (post_id, uid, body) select id, gn_test.uid('mem1'), 'c12' from public.posts where body = 'hello12';
    perform gn_test.back();
    perform gn_test.as_user('anon1', true);
    insert into public.post_likes (post_id, uid) select id, gn_test.uid('anon1') from public.posts where body = 'hello12';
    insert into public.names2 (region, name, uid) values ('11', '골목12', gn_test.uid('anon1'));
    insert into public.names2 (region, name, uid) values ('11', '숨김12', gn_test.uid('anon1'));
    perform gn_test.back();
    update public.names2 set status = 'hidden' where name = '숨김12';

    -- board_list: mem1 시점
    perform gn_test.as_user('mem1', false);
    perform gn_test.eq('12 board_list 글 mine(작성자)', $$select b->>'mine' from jsonb_array_elements(public.board_list()) b where b->>'body' = 'hello12'$$, 'true');
    perform gn_test.eq('12 board_list 댓글 mine(작성자)', $$select c->>'mine' from jsonb_array_elements(public.board_list()) b, jsonb_array_elements(b->'comments') c where b->>'body' = 'hello12'$$, 'true');
    perform gn_test.back();
    -- anon1 시점: 남의 글 mine=false, 내 좋아요
    perform gn_test.as_user('anon1', true);
    perform gn_test.eq('12 board_list 남의 글 mine=false', $$select b->>'mine' from jsonb_array_elements(public.board_list()) b where b->>'body' = 'hello12'$$, 'false');
    perform gn_test.eq('12 board_list 남의 댓글 mine=false', $$select c->>'mine' from jsonb_array_elements(public.board_list()) b, jsonb_array_elements(b->'comments') c where b->>'body' = 'hello12'$$, 'false');
    perform gn_test.eq('12 board_list liked·likes', $$select (b->>'liked') || '/' || (b->>'likes') from jsonb_array_elements(public.board_list()) b where b->>'body' = 'hello12'$$, 'true/1');
    perform gn_test.eq('12 board_list 결과에 uid 키·값 없음', format($$select (public.board_list()::text like '%%"uid"%%' or public.board_list()::text like %L)::text$$, '%' || gn_test.uid('mem1')::text || '%'), 'false');
    perform gn_test.back();
    -- 로그인 안 한 anon 역할: mine=false·liked=false
    perform set_config('request.jwt.claims', '', true);
    execute 'set local role anon';
    perform gn_test.eq('12 board_list 무로그인 읽기·mine=false', $$select (b->>'mine') || '/' || (b->>'liked') from jsonb_array_elements(public.board_list()) b where b->>'body' = 'hello12'$$, 'false/false');
    perform gn_test.back();
    perform gn_test.as_user('mem1', false);
    perform gn_test.eq('12 board_list likes 는 mem1 에게도 1', $$select b->>'likes' from jsonb_array_elements(public.board_list()) b where b->>'body' = 'hello12'$$, '1');
    perform gn_test.back();

    -- 그림 있는 글: 경로에 uid 없음(D-134)
    if to_regprocedure('public.post_attach(uuid)') is not null then
    perform gn_test.as_user('mem1', false);
    insert into storage.objects (bucket_id, name) select 'captures', 'p/' || id::text || '.webp' from public.posts where body = 'hello12';
    perform public.post_attach(id) from public.posts where body = 'hello12';
    perform gn_test.back();
    else   -- 06 저장소 없음(supabase/off/): 글에 그림 경로만 직접 채운다
    update public.posts set img = 'p/' || id::text || '.webp' where body = 'hello12';
    end if;
    perform gn_test.as_user('mem1', false);
    perform gn_test.eq('12 board_list 그림 경로 p/ 로 시작(작성자)', $$select (b->>'img' like 'p/%')::text from jsonb_array_elements(public.board_list()) b where b->>'body' = 'hello12'$$, 'true');
    perform gn_test.eq('12 board_list 그림 글 uid 키·값 없음(작성자)', format($$select (public.board_list()::text like '%%"uid"%%' or public.board_list()::text like %L)::text$$, '%' || gn_test.uid('mem1')::text || '%'), 'false');
    perform gn_test.back();
    perform gn_test.as_user('anon1', true);
    perform gn_test.eq('12 board_list 그림 경로 p/ 로 시작(남)', $$select (b->>'img' like 'p/%')::text from jsonb_array_elements(public.board_list()) b where b->>'body' = 'hello12'$$, 'true');
    perform gn_test.eq('12 board_list 그림 글 uid 키·값 없음(남)', format($$select (public.board_list()::text like '%%"uid"%%' or public.board_list()::text like %L)::text$$, '%' || gn_test.uid('mem1')::text || '%'), 'false');
    perform gn_test.back();

    -- names_list
    perform gn_test.as_user('anon1', true);
    perform gn_test.eq('12 names_list 내 제안 mine·my_vote', $$select (n->>'mine') || '/' || (n->>'my_vote') from jsonb_array_elements(public.names_list('11')) n where n->>'name' = '골목12'$$, 'true/up');
    perform gn_test.eq('12 names_list 내 숨김 이름은 본인에게 보임', $$select count(*)::text from jsonb_array_elements(public.names_list('11')) n where n->>'name' = '숨김12'$$, '1');
    perform gn_test.back();
    perform gn_test.as_user('anon2', true);
    perform gn_test.eq('12 names_list 남의 제안 mine=false·my_vote null', $$select (n->>'mine') || '/' || coalesce(n->>'my_vote', 'NULL') from jsonb_array_elements(public.names_list('11')) n where n->>'name' = '골목12'$$, 'false/NULL');
    perform gn_test.eq('12 names_list 숨김 이름은 남에게 안 보임', $$select count(*)::text from jsonb_array_elements(public.names_list('11')) n where n->>'name' = '숨김12'$$, '0');
    perform gn_test.eq('12 names_list 결과에 uid 키·값 없음', format($$select (public.names_list('11')::text like '%%"uid"%%' or public.names_list('11')::text like %L)::text$$, '%' || gn_test.uid('anon1')::text || '%'), 'false');
    perform gn_test.eq('12 names_list 다른 지역은 빈 배열', $$select count(*)::text from jsonb_array_elements(public.names_list('26'))$$, '0');
    perform gn_test.back();
    perform gn_test.as_user('adm1', false);
    perform gn_test.eq('12 names_list 어드민은 숨김 이름도 봄', $$select count(*)::text from jsonb_array_elements(public.names_list('11')) n where n->>'name' = '숨김12'$$, '1');
    perform gn_test.back();
  end if;

  -- ===== [12] uid 열 읽기 권한 회수(D-132): 03·04 의 열 단위 grant. 함수 유무와 무관 =====
  perform gn_test.as_user('mem1', false);
  perform gn_test.denied('12 회원이 posts.uid 읽기 거부', $$select uid from public.posts$$);
  perform gn_test.denied('12 회원이 post_comments.uid 읽기 거부', $$select uid from public.post_comments$$);
  perform gn_test.denied('12 회원이 names2.uid 읽기 거부', $$select uid from public.names2$$);
  perform gn_test.denied('12 회원이 post_likes.uid 읽기 거부', $$select uid from public.post_likes$$);
  perform gn_test.denied('12 회원이 select * from posts 거부(uid 열 포함)', $$select * from public.posts$$);
  perform gn_test.allowed('12 회원이 posts 의 id·body 읽기 허용', $$select id, body from public.posts$$);
  perform gn_test.allowed('12 회원이 names2 의 id·name 읽기 허용', $$select id, name from public.names2$$);
  perform gn_test.allowed('12 회원이 post_likes.post_id 읽기 허용(취소 WHERE 용)', $$select post_id from public.post_likes$$);
  perform gn_test.back();
  perform gn_test.as_user('anon1', true);
  perform gn_test.denied('12 익명 계정이 posts.uid 읽기 거부', $$select uid from public.posts$$);
  perform gn_test.denied('12 익명 계정이 names2.uid 읽기 거부', $$select uid from public.names2$$);
  perform gn_test.denied('12 익명 계정이 post_comments.uid 읽기 거부', $$select uid from public.post_comments$$);
  perform gn_test.back();
  -- 로그인 안 한 요청(anon 역할)
  begin
    execute 'set local role anon';
    perform gn_test.denied('12 anon 이 posts.uid 읽기 거부', $$select uid from public.posts$$);
    perform gn_test.denied('12 anon 이 post_comments.uid 읽기 거부', $$select uid from public.post_comments$$);
    perform gn_test.denied('12 anon 이 names2.uid 읽기 거부', $$select uid from public.names2$$);
    perform gn_test.denied('12 anon 이 post_likes 읽기 거부', $$select post_id from public.post_likes$$);
    perform gn_test.allowed('12 anon 이 posts 의 id·body 읽기 허용', $$select id, body from public.posts$$);
    execute 'reset role';
  end;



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

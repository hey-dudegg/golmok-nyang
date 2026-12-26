-- check_14_item.sql: [14] 시즌 아이템(14_item.sql 이 없으면 항목 0건)
-- 단독 실행: SQL Editor 에 이 파일 하나만 통째로 붙여 넣는다(공통 준비·결과 출력 포함, 다른 check 파일과 독립).
-- 전제: 01_base·02_members·07_misc·08_realtime·14_item 을 실행한 뒤. gn_test 스키마·가짜 계정을 만들고 시험한 뒤 일부러 오류를 내 모두 되돌리므로 아무것도 남지 않는다.
-- 결과: 마지막 표의 result 열이 전부 PASS 이면 통과. FAIL·"중단:" 줄은 그 줄(name)을 그대로 알려 준다.
-- 한 트랜잭션이라 now() 가 고정이다. 확률은 설정값 win 0·1 로, 만료는 item_clear 나 until 을 당겨서 만든다. 날짜 경계는 gn_item_open 에 시각을 넣어 본다.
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


  -- 가짜 계정: 익명 5, 회원 로그인(익명 아님) 1, 어드민 1
  insert into gn_test.ids values ('anon1', gen_random_uuid()), ('anon2', gen_random_uuid()), ('anon3', gen_random_uuid()), ('anon4', gen_random_uuid()), ('anon5', gen_random_uuid()), ('mem1', gen_random_uuid()), ('adm1', gen_random_uuid());
  insert into auth.users (id, aud, role, is_anonymous)
    select uid, 'authenticated', 'authenticated', who like 'anon%' from gn_test.ids;
  insert into public.admins (uid) select uid from gn_test.ids where who = 'adm1';

  -- ===== [14] 시즌 아이템 (14_item.sql 이 있을 때만) =====
  if to_regprocedure('public.item_try(text,text)') is not null then
    -- 시험 도우미(소유자 권한): 시도 기록 수, 설정 바꾸기, 씌워 보기 결과 요약
    create function gn_test.logn(p_who text) returns text language sql security definer set search_path = '' as $$ select count(*)::text from public.item_log where uid = gn_test.uid(p_who) $$;
    create function gn_test.lim(p jsonb) returns void language sql security definer set search_path = '' as
    $f$ update public.app_config set value = jsonb_build_object('item', p) where key = 'limits' $f$;
    -- 오늘(한국 시각) 하루만 여는 santa_hat, 꺼진 off_hat, 내일만 여는 next_hat
    create function gn_test.items(p_win numeric) returns void language sql security definer set search_path = '' as
    $f$ update public.app_config set value = jsonb_build_object(
          'santa_hat', jsonb_build_object('on', true, 'from', d, 'to', d, 'win', p_win, 'hold_s', 3600),
          'off_hat', jsonb_build_object('on', false, 'from', d, 'to', d, 'win', p_win, 'hold_s', 3600),
          'next_hat', jsonb_build_object('on', true, 'from', t, 'to', t, 'win', p_win, 'hold_s', 3600))
        from (select to_char(now() at time zone 'Asia/Seoul', 'MM-DD') as d,
                     to_char((now() + interval '1 day') at time zone 'Asia/Seoul', 'MM-DD') as t) x
        where key = 'items' $f$;
    grant execute on all functions in schema gn_test to public;

    perform gn_test.eq('14 설정 기본 키(items·limits.item)', $$select ((select count(*) from public.app_config where key = 'items') = 1 and (select value ? 'item' from public.app_config where key = 'limits'))::text$$, 'true');
    delete from public.item_log;    -- 실제 기록이 한도·방송 상한 시험에 섞이지 않게(끝에 모두 되돌림)
    delete from public.item_wear;
    update public.app_config set value = '{"login":false,"board_write":false,"names_anon":true}' where key = 'features';
    update public.app_config set value = '{}' where key = 'limits';   -- item 키 없이: 기본값 180·10·20
    perform gn_test.items(0);

    -- 기간(해 넘김, 한국 시각 경계)
    perform gn_test.eq('14 기간 12-01~01-06 경계', $$select string_agg(public.gn_item_open('{"on":true,"from":"12-01","to":"01-06"}', t::timestamptz)::int::text, '' order by n)
      from unnest(array['2026-11-30 14:59:59+00', '2026-11-30 15:00:00+00', '2026-12-31 15:00:00+00', '2027-01-06 14:59:59+00', '2027-01-06 15:00:00+00', '2027-07-01 00:00:00+00']) with ordinality u(t, n)$$, '011100');
    perform gn_test.eq('14 해를 넘기지 않는 기간', $$select string_agg(public.gn_item_open('{"on":true,"from":"07-01","to":"08-31"}', t::timestamptz)::int::text, '' order by n)
      from unnest(array['2027-06-30 00:00:00+00', '2027-07-01 00:00:00+00', '2027-08-31 00:00:00+00', '2027-09-01 00:00:00+00']) with ordinality u(t, n)$$, '0110');
    perform gn_test.eq('14 on:false 는 기간 안이어도 닫힘', $$select public.gn_item_open('{"on":false,"from":"01-01","to":"12-31"}', now())::text$$, 'false');

    -- 권한
    perform gn_test.as_user('anon1', true);
    perform gn_test.denied('14 표 직접 select 거부(item_wear)', $$select * from public.item_wear$$);
    perform gn_test.denied('14 표 직접 select 거부(item_log)', $$select * from public.item_log$$);
    perform gn_test.denied('14 표 직접 insert 거부(item_wear)', $$insert into public.item_wear (code, item, id, placed_at, until) values ('11', 'santa_hat', gen_random_uuid(), now(), now() + interval '1 hour')$$);
    perform gn_test.denied('14 표 직접 insert 거부(item_log)', format($$insert into public.item_log (uid, code, item, win) values (%L, '11', 'santa_hat', true)$$, gn_test.uid('anon1')));
    perform gn_test.denied('14 방송 도우미 직접 실행 거부', $$select public.gn_item_send('11', 'santa_hat', gen_random_uuid(), now(), now())$$);
    perform gn_test.eq('14 일반 사용자 item_clear 거부', $$select public.item_clear('11')->>'code'$$, 'forbidden');
    perform gn_test.back();
    execute 'set local role anon';
    perform gn_test.denied('14 anon 실행 거부(item_list)', $$select public.item_list()$$);
    perform gn_test.denied('14 anon 실행 거부(item_try)', $$select public.item_try('11', 'santa_hat')$$);
    perform gn_test.denied('14 anon 실행 거부(item_clear)', $$select public.item_clear('11')$$);
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    execute 'set local role authenticated';
    perform gn_test.eq('14 로그인 없음 item_list', $$select public.item_list()->>'code'$$, 'auth');
    perform gn_test.eq('14 로그인 없음 item_try', $$select public.item_try('11', 'santa_hat')->>'code'$$, 'auth');
    execute 'reset role';

    -- 거부 사례(횟수에 안 셈)
    perform gn_test.as_user('anon1', true);
    perform gn_test.eq('14 open 은 열린 것만', $$select (public.item_list()->'open')::text$$, '["santa_hat"]');
    perform gn_test.eq('14 처음 wait_s·left·wears', $$select concat_ws(',', r->>'wait_s', r->>'left', r->>'wears') from (select public.item_list() r) t$$, '0,10,[]');
    perform gn_test.eq('14 16곳 밖 bad_code', $$select public.item_try('99', 'santa_hat')->>'code'$$, 'bad_code');
    perform gn_test.eq('14 없는 아이템 closed', $$select public.item_try('11', 'no_hat')->>'code'$$, 'closed');
    perform gn_test.eq('14 on:false closed', $$select public.item_try('11', 'off_hat')->>'code'$$, 'closed');
    perform gn_test.eq('14 기간 밖 closed', $$select public.item_try('11', 'next_hat')->>'code'$$, 'closed');
    perform gn_test.back();
    perform gn_test.eq('14 거부는 기록 0', $$select gn_test.logn('anon1')$$, '0');

    -- win 0, 간격, 하루 한도
    perform gn_test.as_user('anon1', true);
    perform gn_test.eq('14 win 0 은 실패(ok,win,wait_s,left)', $$select concat_ws(',', r->>'ok', r->>'win', r->>'wait_s', r->>'left', coalesce(r->>'wear', '-')) from (select public.item_try('11', 'santa_hat') r) t$$, 'true,false,180,9,-');
    perform gn_test.eq('14 간격 안 wait', $$select concat_ws(',', r->>'code', r->>'wait_s', r->>'left') from (select public.item_try('26', 'santa_hat') r) t$$, 'wait,180,9');
    perform gn_test.eq('14 item_list 에 wait_s·left 반영', $$select concat_ws(',', r->>'wait_s', r->>'left') from (select public.item_list() r) t$$, '180,9');
    perform gn_test.back();
    perform gn_test.lim('{"gap_s":0,"per1d":2,"send1h":20}');
    perform gn_test.as_user('anon1', true);
    perform gn_test.eq('14 한도 안 2번째 ok', $$select concat_ws(',', r->>'ok', r->>'left') from (select public.item_try('11', 'santa_hat') r) t$$, 'true,0');
    perform gn_test.eq('14 하루 한도 rate_limit', $$select public.item_try('11', 'santa_hat')->>'code'$$, 'rate_limit');
    perform gn_test.back();
    perform gn_test.eq('14 wait·rate_limit 은 기록에 안 셈', $$select gn_test.logn('anon1')$$, '2');

    -- win 1, worn, 방송 상한(시간당 1)
    perform gn_test.items(1);
    perform gn_test.lim('{"gap_s":0,"per1d":100,"send1h":1}');
    perform gn_test.as_user('anon2', true);
    perform gn_test.eq('14 win 1 은 성공(ok,win,mine,착용 1시간,sent)', $$select concat_ws(',', r->>'ok', r->>'win', r->'wear'->>'mine', ((r->'wear'->>'until')::bigint - (r->'wear'->>'placed')::bigint)::text, r->>'sent') from (select public.item_try('11', 'santa_hat') r) t$$, 'true,true,true,3600000,true');
    perform gn_test.back();
    perform gn_test.as_user('anon3', true);
    perform gn_test.eq('14 착용 중 worn(wear 포함, 남의 것)', $$select concat_ws(',', r->>'code', r->'wear'->>'code', r->'wear'->>'mine') from (select public.item_try('11', 'santa_hat') r) t$$, 'worn,11,false');
    perform gn_test.back();
    perform gn_test.eq('14 worn 은 횟수에 안 셈', $$select gn_test.logn('anon3')$$, '0');
    perform gn_test.as_user('anon3', true);
    perform gn_test.eq('14 item_list wears', $$select string_agg(concat_ws(',', w->>'code', w->>'item', w->>'mine'), ';') from jsonb_array_elements(public.item_list()->'wears') w$$, '11,santa_hat,false');
    perform gn_test.eq('14 item_list 에 holder·uid 없음', format($$select (public.item_list()::text like '%%holder%%' or public.item_list()::text like %L)::text$$, '%' || gn_test.uid('anon2')::text || '%'), 'false');
    perform gn_test.eq('14 방송 상한 넘으면 착용만', $$select concat_ws(',', r->>'ok', r->>'win', r->>'sent', r->'wear'->>'code') from (select public.item_try('26', 'santa_hat') r) t$$, 'true,true,false,26');
    perform gn_test.back();
    perform gn_test.eq('14 방송 내용은 6개 키뿐(uid 없음)', $$select string_agg(k, ',' order by k collate "C") from jsonb_object_keys(public.gn_item_payload('11', 'santa_hat', gen_random_uuid(), now(), now())) k$$, 'at,code,id,item,placed,until');

    -- 만료 뒤 다시 입히기
    perform gn_test.as_user('adm1', false);
    perform gn_test.eq('14 어드민 item_clear', $$select public.item_clear('11')->>'cleared'$$, 'true');
    perform gn_test.eq('14 끝낸 착용은 다시 끝낼 것 없음', $$select public.item_clear('11')->>'cleared'$$, 'false');
    perform gn_test.eq('14 끝낸 착용은 목록에서 빠짐', $$select count(*)::text from jsonb_array_elements(public.item_list()->'wears') w where w->>'code' = '11'$$, '0');
    perform gn_test.back();
    perform gn_test.as_user('anon4', true);
    perform gn_test.eq('14 만료 뒤 다른 uid 성공', $$select concat_ws(',', r->>'win', r->'wear'->>'mine') from (select public.item_try('11', 'santa_hat') r) t$$, 'true,true');
    perform gn_test.back();
    update public.item_wear set until = now() - interval '1 second' where code = '26';
    perform gn_test.as_user('anon4', true);
    perform gn_test.eq('14 시간이 지난 칸도 다시 입힘', $$select public.item_try('26', 'santa_hat')->>'win'$$, 'true');
    perform gn_test.back();

    -- 탈퇴: 시도 기록은 삭제, 착용은 남고 holder 만 비움
    perform gn_test.as_user('mem1', false);
    perform gn_test.eq('14 탈퇴 전 성공', $$select public.item_try('27', 'santa_hat')->>'win'$$, 'true');
    perform gn_test.allowed('14 member_leave', 'select public.member_leave()');
    perform gn_test.back();
    perform gn_test.eq('14 탈퇴하면 기록 0·착용 holder null', $$select gn_test.logn('mem1') || ',' || (select (holder is null)::text from public.item_wear where code = '27')$$, '0,true');

    -- 정리(07): 2일 지난 기록·끝난 착용, 90일 미접속 익명 계정의 기록
    insert into public.item_log (uid, code, item, win, created_at) values
      (gn_test.uid('anon5'), '28', 'santa_hat', false, now() - interval '3 days'),
      (gn_test.uid('anon5'), '28', 'santa_hat', false, now());
    insert into public.item_wear (code, item, id, holder, placed_at, until) values ('28', 'santa_hat', gen_random_uuid(), null, now() - interval '2 hours', now() - interval '1 hour');
    update auth.users set created_at = now() - interval '100 days' where id = gn_test.uid('anon2');
    perform gn_test.as_user('adm1', false);
    perform gn_test.allowed('14 daily_cleanup 실행', 'select public.daily_cleanup()');
    perform gn_test.back();
    perform gn_test.eq('14 2일 지난 item_log 만 삭제', $$select gn_test.logn('anon5')$$, '1');
    perform gn_test.eq('14 끝난 착용 삭제, 착용 중은 유지', $$select string_agg(code, ',' order by code) from public.item_wear$$, '11,26,27');
    perform gn_test.eq('14 90일 미접속 익명 계정의 기록 삭제', $$select gn_test.logn('anon2')$$, '0');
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

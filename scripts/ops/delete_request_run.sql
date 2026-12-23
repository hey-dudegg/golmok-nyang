-- delete_request_run.sql: 삭제 요청 실행(익명 계정 1명의 모든 기록과 계정을 지움). 되돌릴 수 없습니다.
-- 먼저 delete_request_preview.sql 로 같은 8자리를 확인하세요. 아래 한 곳만 바꾼 뒤 전체를 SQL Editor 에서 Run.
-- 한 번의 실행 = 한 트랜잭션: 중간에 예외가 나면 아무것도 바뀌지 않습니다. 예시 값은 가짜입니다.
-- 중단 조건: 형식 오류 / 일치 0건·2건 이상 / 어드민 / 일반 회원 / 익명이 아닌 계정 / 저장소에 그림 파일이 남아 있음.
do $run$
declare
  v_prefix text := lower(trim('a1b2c3d4'));      -- <== 여기만 바꾸세요 (익명 번호 앞 8자리)
  v_cnt int; v_id uuid; v_anon boolean;
  v_names uuid[]; v_cnt_files int; v_n_names int; v_n_posts int; v_n_cmt int; v_n_rep int; v_n_box int; v_n_votes int;
  v_hidden_low int := 0; v_r record; v_c bigint;
begin
  if v_prefix !~ '^[0-9a-f]{8}$' then
    raise exception '형식 오류: 앞 8자리(0-9, a-f)만 넣으세요. 받은 값=%', v_prefix;
  end if;
  select count(*) into v_cnt from auth.users where id::text like v_prefix || '%';
  if v_cnt <> 1 then
    raise exception '일치 계정이 정확히 1건이어야 합니다. 지금 %건. 0건이면 번호를 다시 확인하고, 2건 이상이면 실행하지 말고 멈춘 뒤 개발 담당에게 문의하세요.', v_cnt;
  end if;
  select id, coalesce(is_anonymous, false) into v_id, v_anon from auth.users where id::text like v_prefix || '%';
  if exists (select 1 from public.admins where uid = v_id) then
    raise exception '어드민 계정입니다. 이 도구로 지울 수 없습니다.';
  end if;
  if exists (select 1 from public.members where uid = v_id) then
    raise exception '일반 회원 계정입니다. 이 도구는 익명 전용입니다. 회원은 앱의 탈퇴 기능이나 별도 절차를 쓰세요.';
  end if;
  if not v_anon then
    raise exception '익명 계정이 아닙니다(가입 안 끝난 소셜 계정 등). 이 도구로 지울 수 없습니다.';
  end if;

  -- 저장소 파일: SQL 로 직접 지우면 안 되므로, 남아 있으면 중단(대시보드 Storage 에서 먼저 지운 뒤 다시 실행)
  select count(*) into v_cnt_files from storage.objects o
   where o.bucket_id = 'captures'
     and exists (select 1 from public.posts q where q.uid = v_id and o.name in ('p/' || q.id::text || '.webp', 'p/' || q.id::text || '.jpg'));
  if v_cnt_files > 0 then
    raise exception '저장소(captures)에 이 사람의 그림 파일이 %개 남아 있습니다. 대시보드 Storage > captures > p 에서 먼저 지우고 다시 실행하세요. (미리보기의 "저장소 남은 그림 파일" 줄 참고)', v_cnt_files;
  end if;

  -- 지울 건수 기록(마지막 안내용)
  select count(*) into v_n_names from public.names2 where uid = v_id;
  select count(*) into v_n_posts from public.posts where uid = v_id;
  select count(*) into v_n_cmt from public.post_comments where uid = v_id;
  select count(*) into v_n_box from public.box_state where holder = v_id;
  select count(*) into v_n_votes from public.name_votes where uid = v_id;

  -- 1) 이 사람의 이름·글·댓글(남의 글에 단 것 포함)·상자에 들어온 신고를 먼저 지운다(대상이 사라지면 고아 신고가 됨, daily_cleanup 과 같은 취지)
  delete from public.reports x
   where (x.kind = 'name' and x.target in (select id from public.names2 where uid = v_id))
      or (x.kind = 'post' and x.target in (select id from public.posts where uid = v_id))
      or (x.kind = 'comment' and x.target in (select c.id from public.post_comments c where c.uid = v_id or c.post_id in (select id from public.posts where uid = v_id)))
      or (x.kind = 'box' and x.target in (select id from public.box_state where holder = v_id));
  get diagnostics v_n_rep = row_count;

  -- 2) 이 사람이 신고한 대상 중 지금 '숨김'인 것을 기억해 둔다(신고가 줄어 기준 미만이 되는지 마지막에 확인)
  create temp table _dr_rep on commit drop as
    select kind, target from public.reports where uid = v_id;
  -- 이 사람이 투표한 이름(집계를 다시 맞출 대상)
  select coalesce(array_agg(distinct name_id), '{}') into v_names from public.name_votes where uid = v_id;

  -- 3) 홍보 순서·상자 비움, 상자 행 삭제(이름이 상자에 남지 않게)
  update public.promo_state set holder = null where holder = v_id;
  delete from public.box_state where holder = v_id;

  -- 4) 계정 삭제: 외래키 cascade 로 names2·name_votes·name_vote_log·posts·post_comments·post_likes·reports·box_log·promo_log·promo_block 이 함께 지워짐
  delete from auth.users where id = v_id;

  -- 5) 남은 사람들의 이름 집계(up/down)를 남은 투표 수로 맞춤. 상태(status)는 건드리지 않음.
  update public.names2 n set
    up = (select count(*) from public.name_votes v where v.name_id = n.id and v.vote = 'up'),
    down = (select count(*) from public.name_votes v where v.name_id = n.id and v.vote = 'down')
   where n.id = any (v_names);

  -- 6) 남은 uid·holder 흔적이 없는지 모든 public 표에서 확인(있으면 예외로 전체 취소)
  for v_r in select c.table_name, c.column_name from information_schema.columns c
              join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
             where c.table_schema = 'public' and c.column_name in ('uid', 'holder') and c.data_type = 'uuid' loop
    execute format('select count(*) from public.%I where %I = $1', v_r.table_name, v_r.column_name) into v_c using v_id;
    if v_c > 0 then
      raise exception '남은 흔적이 있어 취소합니다: %.% = % 건', v_r.table_name, v_r.column_name, v_c;
    end if;
  end loop;

  -- 7) 신고 집계 확인: 이 사람의 신고가 사라져 기준(app_config report_hide, 없으면 5·상자 3) 미만이 됐는데 아직 '숨김'인 것 수
  select count(*) into v_hidden_low from (
    select r.kind, r.target from _dr_rep r
     where (select count(*) from public.reports x where x.kind = r.kind and x.target = r.target and not x.cleared)
           < coalesce((select (value ->> r.kind)::int from public.app_config where key = 'report_hide'), case r.kind when 'box' then 3 else 5 end)
       and ( (r.kind = 'name' and exists (select 1 from public.names2 where id = r.target and status = 'hidden'))
          or (r.kind = 'post' and exists (select 1 from public.posts where id = r.target and status = 'hidden'))
          or (r.kind = 'comment' and exists (select 1 from public.post_comments where id = r.target and status = 'hidden'))
          or (r.kind = 'box' and exists (select 1 from public.box_state where id = r.target and name_hidden))) ) z;

  -- SQL Editor 가 NOTICE 를 안 보여 줄 수 있어 세션 값으로 넘기고, 아래 마지막 SELECT 가 표로 보여 줌(요약에 번호는 넣지 않음)
  perform set_config('gn.dr_summary', format('삭제 완료: 계정 1, 이름 %s, 글 %s, 댓글 %s, 상자 %s, 투표 %s, 함께 지운 신고 %s, 집계를 다시 맞춘 이름 %s개',
    v_n_names, v_n_posts, v_n_cmt, v_n_box, v_n_votes, v_n_rep, coalesce(array_length(v_names, 1), 0)), false);
  perform set_config('gn.dr_hidden', v_hidden_low::text, false);
end $run$;

-- 결과 표: 예외로 중단되면 여기까지 오지 않습니다(표가 안 나오고 빨간 오류만 보임).
select current_setting('gn.dr_summary') as 결과,
       current_setting('gn.dr_hidden') as "숨김인데 신고 기준 미만인 항목 수(0이 아니면 검토 화면에서 복구 판단)";

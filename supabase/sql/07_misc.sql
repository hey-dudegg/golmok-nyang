-- 07_misc.sql  (실행 순서 7/8, 설계 2차_연결_표.md 2-7)
-- 목적: 탈퇴 member_leave(), 정리 daily_cleanup(). 정리는 90일 동안 들어오지 않은 익명 계정도 지운다(D-104, 계정 행 삭제로 그 사람의 이름·투표·신고가 함께 지워짐).
-- 선행: 01·02 (03~06 표가 아직 없어도 동작: 있는 표만 정리한다). 다시 실행해도 안전하다.

-- 탈퇴: 내 계정 삭제. cascade 로 회원·교감·글·댓글·좋아요·이름·투표·신고가 지워진다(그림 파일은 화면이 먼저 지움).
create or replace function public.member_leave() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.is_anon() then raise exception 'auth' using errcode = 'P0001'; end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.member_leave() from public, anon;
grant execute on function public.member_leave() to authenticated;

-- 하루 1회 정리(D-09). 호출 주체: 어드민 또는 데이터베이스 관리 역할(스케줄러). 일반 방문자는 거부.
create or replace function public.daily_cleanup() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare n_users int := 0; n_posts int := 0; n_names int := 0; n_reports int := 0; n_orphans int := 0; n_box int := 0; n_anon int := 0; n_vlog int := 0; n_seen int := 0; n_item int := 0;
begin
  -- session_user 는 set role 뒤에도 바뀌지 않으므로(관리 세션이 authenticated 로 바꿔 불러도 통과), 바꾼 역할(role 설정)도 본다.
  -- security definer 안에서 current_user 는 소유자라 쓸 수 없다. role 설정은 API(anon·authenticated)면 그 이름, 스케줄러면 'none'.
  if not (public.is_admin()
          or (session_user in ('postgres', 'supabase_admin')
              and coalesce(current_setting('role', true), 'none') not in ('anon', 'authenticated'))) then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  -- 가입 안 끝난 소셜 계정(회원 행 없음, 익명 아님) 7일 뒤 삭제.
  delete from auth.users u
   where coalesce(u.is_anonymous, false) = false
     and u.created_at < now() - interval '7 days'
     and not exists (select 1 from public.members m where m.uid = u.id)
     and not exists (select 1 from public.admins a where a.uid = u.id);
  get diagnostics n_users = row_count;
  -- 90일 미접속 익명 계정 삭제(D-104). 익명은 토큰을 갱신해도 last_sign_in_at 이 안 바뀌므로 계정의 created_at·last_sign_in_at,
  -- 세션의 created_at·updated_at(timestamptz)·refreshed_at(시간대 없는 timestamp = UTC, 이 열만 at time zone 'UTC' 로 바꿈) 중
  -- 가장 최근 값으로 판단한다. greatest 는 null 을 건너뛰므로 세션이 없거나 값이 비어도 된다. 어드민·회원 행이 있는 계정은 제외.
  delete from auth.users u
   where u.is_anonymous = true
     and greatest(u.created_at, u.last_sign_in_at,
           (select max(greatest(s.created_at, s.updated_at, s.refreshed_at at time zone 'UTC'))
              from auth.sessions s where s.user_id = u.id)) < now() - interval '90 days'
     and not exists (select 1 from public.admins a where a.uid = u.id)
     and not exists (select 1 from public.members m where m.uid = u.id);
  get diagnostics n_anon = row_count;
  if to_regclass('public.name_vote_log') is not null then   -- 투표 횟수 기록 1일 지난 행
    execute $q$delete from public.name_vote_log where created_at < now() - interval '1 day'$q$;
    get diagnostics n_vlog = row_count;
  end if;
  if to_regclass('public.posts') is not null then
    execute $q$delete from public.posts where status = 'removed' and created_at < now() - interval '30 days'$q$;
    get diagnostics n_posts = row_count;
  end if;
  if to_regclass('public.names2') is not null then
    execute $q$delete from public.names2 where status = 'removed' and coalesce(hidden_at, created_at) < now() - interval '30 days'$q$;
    get diagnostics n_names = row_count;
  end if;
  if to_regclass('public.reports') is not null then
    execute $q$delete from public.reports where created_at < now() - interval '30 days'$q$;
    get diagnostics n_reports = row_count;
    -- 대상(이름·글·댓글)이 이미 지워진 신고(고아)도 지운다. 대상 표가 없으면 그 종류는 건너뜀.
    if to_regclass('public.names2') is not null then
      execute $q$delete from public.reports r where r.kind = 'name' and not exists (select 1 from public.names2 n where n.id = r.target)$q$;
      get diagnostics n_orphans = row_count; n_reports := n_reports + n_orphans;
    end if;
    if to_regclass('public.posts') is not null then
      execute $q$delete from public.reports r where r.kind = 'post' and not exists (select 1 from public.posts p where p.id = r.target)$q$;
      get diagnostics n_orphans = row_count; n_reports := n_reports + n_orphans;
    end if;
    if to_regclass('public.post_comments') is not null then
      execute $q$delete from public.reports r where r.kind = 'comment' and not exists (select 1 from public.post_comments c where c.id = r.target)$q$;
      get diagnostics n_orphans = row_count; n_reports := n_reports + n_orphans;
    end if;
  end if;
  if to_regclass('public.box_log') is not null then   -- 상자 놓기 기록 2일 지난 행(M6-1)
    execute $q$delete from public.box_log where created_at < now() - interval '2 days'$q$;
    get diagnostics n_box = row_count;
  end if;
  if to_regclass('public.item_log') is not null then   -- 시즌 아이템 시도 기록 2일 지난 행(14_item)
    execute $q$delete from public.item_log where created_at < now() - interval '2 days'$q$;
    get diagnostics n_item = row_count;
  end if;
  if to_regclass('public.item_wear') is not null then   -- 끝난 착용
    execute $q$delete from public.item_wear where until <= now()$q$;
  end if;
  if to_regclass('public.seen_now') is not null then   -- 사람 수 집계 행(13_seen) 1시간 지난 행. 화면은 150초 안의 행만 센다
    execute $q$delete from public.seen_now where at < now() - interval '1 hour'$q$;
    get diagnostics n_seen = row_count;
  end if;
  if to_regprocedure('public.rotate_logs()') is not null then   -- 로그 일별 교체·30일 초과 삭제(11_log, 설계 로그_설계 6장). 내부에서 실패를 삼키므로 정리를 막지 않는다
    perform public.rotate_logs();
  end if;
  return jsonb_build_object('users', n_users, 'posts', n_posts, 'names', n_names, 'reports', n_reports, 'box', n_box, 'anon', n_anon, 'vote_log', n_vlog, 'seen', n_seen, 'item', n_item);
end $$;
revoke all on function public.daily_cleanup() from public, anon;
grant execute on function public.daily_cleanup() to authenticated;   -- 안에서 어드민·관리 역할만 통과

-- 13_seen.sql  (사람 수 집계, D-142, M26-21)
-- 목적: "지금 이 지역을 보고 있는 사람 수"를 Presence(실시간 접속) 대신 표 seen_now + RPC seen_ping 으로 센다.
--       화면은 보이는 동안 60초마다 seen_ping 을 부른다. 서버는 자기 행을 갱신하고 최근 150초 안의 {같은 지역 수, 전체 수}만 돌려준다(uid·닉네임 없음).
-- 보관: 지역 코드와 마지막 확인 시각만 둔다. 1시간 넘은 행은 daily_cleanup(07)이 지운다. 안내문(core/privacy_text.js)에 이 사실이 있다.
-- 선행: 01_base. 다시 실행해도 안전하다. 표는 RLS 켬·정책 없음·권한 회수(직접 읽기·쓰기 전부 거부), 함수만 쓴다.

create table if not exists public.seen_now (
  uid uuid primary key references auth.users on delete cascade,
  r text not null check (r ~ '^[0-9A-Za-z_.:-]{1,40}$'),
  at timestamptz not null default now());
create index if not exists seen_now_at_idx on public.seen_now (at);
alter table public.seen_now enable row level security;
revoke all on public.seen_now from public, anon, authenticated;

-- seen_ping(p_r, p_leave): p_leave 가 참이면 내 행을 지우고 끝(나갈 때). 아니면 내 행을 갱신하고 {here, all} 을 돌려준다.
-- 같은 지역이면 마지막 기록이 20초 안일 때 쓰기를 건너뛴다(잦은 호출이 표를 흔들지 않게). 지역을 옮기면 바로 쓴다.
-- 로그인 안 한 호출은 auth 오류. 지역 코드 모양이 틀리면 bad_region.
create or replace function public.seen_ping(p_r text default null, p_leave boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); v_here int; v_all int;
begin
  if me is null then raise exception 'auth' using errcode = 'P0001'; end if;
  if coalesce(p_leave, false) then
    delete from public.seen_now where uid = me;
    return jsonb_build_object('ok', true);
  end if;
  if p_r is null or p_r !~ '^[0-9A-Za-z_.:-]{1,40}$' then raise exception 'bad_region' using errcode = 'P0001'; end if;
  insert into public.seen_now as s (uid, r, at) values (me, p_r, now())
  on conflict (uid) do update set r = excluded.r, at = excluded.at
   where s.r <> excluded.r or s.at < now() - interval '20 seconds';
  select count(*) filter (where r = p_r), count(*) into v_here, v_all
    from public.seen_now where at > now() - interval '150 seconds';
  return jsonb_build_object('here', greatest(v_here, 1), 'all', greatest(v_all, 1));
end $$;
revoke all on function public.seen_ping(text, boolean) from public, anon;
grant execute on function public.seen_ping(text, boolean) to authenticated;

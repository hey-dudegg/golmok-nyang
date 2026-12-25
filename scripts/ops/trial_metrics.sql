-- trial_metrics.sql  (M26-28, R-26, D-145·148) 시험 성공 기준 집계. 사용법: docs/design/시험_성공기준_집계.md
-- Supabase SQL Editor 에 통째로 붙여 넣고 Run. SELECT 하나뿐이라 아무것도 바꾸지 않고, 결과에는 합계만 나온다.
-- 아래 param 의 값만 바꾼다(날짜는 한국 시각).
with param as (
  select date '2027-01-01' as start_day,   -- 시험 시작일 (반드시 바꾼다)
         null::date        as end_day,     -- 이 날까지 만든 계정만 셀 때. null = 제한 없음
         '{}'::uuid[]      as skip_uids    -- 운영자 기기의 익명 계정(선택). 넣은 값은 저장·커밋하지 않는다
),
cohort as (   -- 시험 시작 뒤 만든 익명 계정. 어드민·회원·제외 목록은 뺀다
  select u.id, u.created_at,
         -- 마지막 활동: 07_misc 의 90일 정리와 같은 계산. refreshed_at 은 시간대 없는 UTC
         greatest(u.created_at, u.last_sign_in_at,
           (select max(greatest(s.created_at, s.updated_at, s.refreshed_at at time zone 'UTC'))
              from auth.sessions s where s.user_id = u.id)) as last_at,
         exists (select 1 from auth.sessions s where s.user_id = u.id and s.refreshed_at is not null) as refreshed,
         exists (select 1 from public.names2 n where n.uid = u.id) as named   -- 지금 남아 있는 이름(상태 무관)
    from auth.users u cross join param p
   where u.is_anonymous = true
     and u.created_at >= p.start_day::timestamp at time zone 'Asia/Seoul'
     and (p.end_day is null or u.created_at < (p.end_day + 1)::timestamp at time zone 'Asia/Seoul')
     and u.id <> all (p.skip_uids)
     and not exists (select 1 from public.admins a where a.uid = u.id)
     and not exists (select 1 from public.members m where m.uid = u.id)
),
mature as (   -- 분모: 만든 지 7일이 지난 계정
  select named, refreshed,
         last_at >= created_at + interval '7 days'   as back7d,
         last_at >= created_at + interval '24 hours' as back24h
    from cohort where created_at <= now() - interval '7 days'
),
metric (ord, label, n, k, goal, redo) as (   -- goal 이상 = 목표, redo 이하 = 다시 설계 (%, D-148)
  select 1, '7일 재방문', count(*), count(*) filter (where back7d), 15, 5 from mature
  union all select 2, '이름 짓기', count(*), count(*) filter (where named), 20, 10 from mature
  union all select 3, '24시간 뒤 재방문', count(*), count(*) filter (where back24h), null, null from mature
  union all select 4, '7일 재방문: 이름 지은 사람', count(*), count(*) filter (where back7d), null, null from mature where named
  union all select 5, '7일 재방문: 이름 안 지은 사람', count(*), count(*) filter (where back7d), null, null from mature where not named
  union all select 6, '확인용: 접속 갱신 기록이 있는 계정', count(*), count(*) filter (where refreshed), null, null from mature
  union all select 7, '참고: 시작 뒤 만든 계정 전체', count(*), null, null, null from cohort
),
calc as (     -- 윌슨 95% 범위 (z = 1.96). 분모 0 이면 모두 null
  select *, k::float8 / nullif(n, 0) as r, 1.96::float8 * 1.96 / nullif(n, 0) as z2n from metric
),
ci as (
  select *, (r + z2n / 2) / (1 + z2n) as mid,
         1.96 * sqrt(r * (1 - r) / nullif(n, 0) + z2n / (4 * nullif(n, 0))) / (1 + z2n) as half
    from calc
)
select label as "지표", n as "분모", k as "수",
       round((100 * r)::numeric, 1) as "비율(%)",
       case when r is not null then round((100 * greatest(mid - half, 0))::numeric, 1) end as "95% 하한",   -- greatest·least 는 null 을 건너뛰므로 따로 막는다
       case when r is not null then round((100 * least(mid + half, 1))::numeric, 1) end as "95% 상한",
       case when goal is null then ''
            when n = 0 then '자료 없음'
            when k * 100 >= goal * n then '목표'
            when k * 100 <= redo * n then '다시 설계'
            else '애매함' end as "판정"
  from ci
 order by ord;

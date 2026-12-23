-- delete_request_preview.sql: 삭제 요청 미리보기(읽기 전용, 아무것도 바꾸지 않음).
-- 사용법: Supabase 대시보드 > SQL Editor 에 이 파일 전체를 붙여 넣고, 아래 한 곳(맨 처음 줄의 작은따옴표 안)만 바꾼 뒤 Run.
--   요청자가 알려 준 익명 번호 앞 8자리(16진수 0-9 a-f)를 넣습니다. 예시는 가짜 값입니다.
-- 읽는 법: "일치 계정 수"가 정확히 1이어야 삭제 실행 파일(delete_request_run.sql)을 쓸 수 있습니다.
with p as (select lower(trim('a1b2c3d4')) as prefix),               -- <== 여기만 바꾸세요
u as (select a.id, a.is_anonymous from auth.users a, p
       where p.prefix ~ '^[0-9a-f]{8}$' and a.id::text like p.prefix || '%'),
r as (
  select 10 as ord, '형식 확인(8자리 16진수면 OK)' as 항목,
         case when (select prefix from p) ~ '^[0-9a-f]{8}$' then 'OK' else '형식 오류: 8자리 0-9 a-f 만 가능' end as 값
  union all select 11, '일치 계정 수 (1이어야 함)', (select count(*)::text from u)
  union all select 12, '그중 어드민 계정 (0이어야 함)', (select count(*)::text from u where id in (select uid from public.admins))
  union all select 13, '그중 일반 회원 계정 (0이어야 함, 익명 전용)', (select count(*)::text from u where id in (select uid from public.members))
  union all select 14, '그중 익명이 아닌 계정', (select count(*)::text from u where coalesce(is_anonymous, false) = false)
  union all select 20, '이름(names2) 지울 건수', (select count(*)::text from public.names2 where uid in (select id from u))
  union all select 21, '그 이름에 달린 다른 사람 투표(함께 지워짐)', (select count(*)::text from public.name_votes v join public.names2 n on n.id = v.name_id where n.uid in (select id from u))
  union all select 22, '이 사람이 한 투표(지움, 대상 이름의 집계를 다시 맞춤)', (select count(*)::text from public.name_votes where uid in (select id from u))
  union all select 23, '투표 횟수 기록(name_vote_log)', (select count(*)::text from public.name_vote_log where uid in (select id from u))
  union all select 30, '글(posts) 지울 건수', (select count(*)::text from public.posts where uid in (select id from u))
  union all select 31, '그 글에 달린 다른 사람 댓글(함께 지워짐)', (select count(*)::text from public.post_comments c join public.posts q on q.id = c.post_id where q.uid in (select id from u) and coalesce(c.uid, '00000000-0000-0000-0000-000000000000') not in (select id from u))
  union all select 32, '이 사람이 쓴 댓글', (select count(*)::text from public.post_comments where uid in (select id from u))
  union all select 33, '이 사람의 좋아요', (select count(*)::text from public.post_likes where uid in (select id from u))
  union all select 34, '그 글에 눌린 다른 사람 좋아요(함께 지워짐)', (select count(*)::text from public.post_likes l join public.posts q on q.id = l.post_id where q.uid in (select id from u))
  union all select 40, '이 사람이 낸 신고(지움)', (select count(*)::text from public.reports where uid in (select id from u))
  union all select 41, '이 사람의 이름·글·댓글·상자에 들어온 신고(함께 지움)', (select count(*)::text from public.reports x where
      (x.kind = 'name' and x.target in (select id from public.names2 where uid in (select id from u)))
   or (x.kind = 'post' and x.target in (select id from public.posts where uid in (select id from u)))
   or (x.kind = 'comment' and x.target in (select c.id from public.post_comments c where c.uid in (select id from u) or c.post_id in (select id from public.posts where uid in (select id from u))))
   or (x.kind = 'box' and x.target in (select id from public.box_state where holder in (select id from u))))
  union all select 50, '선물 상자(box_state, 지움)', (select count(*)::text from public.box_state where holder in (select id from u))
  union all select 51, '상자 놓기 기록(box_log)', (select count(*)::text from public.box_log where uid in (select id from u))
  union all select 52, '홍보 기록(promo_log)', (select count(*)::text from public.promo_log where uid in (select id from u))
  union all select 53, '홍보 잠금(promo_block)', (select count(*)::text from public.promo_block where uid in (select id from u))
  union all select 54, '홍보 순서(promo_state)에 이름이 올라 있음(비움)', (select count(*)::text from public.promo_state where holder in (select id from u))
  union all select 60, '저장소(captures) 남은 그림 파일 (0이어야 함, 있으면 대시보드에서 먼저 지움)',
         (select count(*)::text from storage.objects o where o.bucket_id = 'captures' and exists (select 1 from public.posts q where q.uid in (select id from u) and o.name in ('p/' || q.id::text || '.webp', 'p/' || q.id::text || '.jpg')))
  union all select 90, '참고: 로그 표(log_all·log_err)는 날마다 바뀌는 해시라 사람을 찾을 수 없고 30일 뒤 저절로 지워짐', '대상 아님')
select 항목, 값 from r order by ord;

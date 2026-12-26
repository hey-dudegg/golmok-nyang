-- 12_reads.sql  (실행 순서 12, 설계 익명번호_숨김_설계.md 3장, D-132)
-- 목적: 게시판·이름 목록 읽기 함수 board_list·names_list. 결과에 uid 는 내보내지 않고 내 것이면 mine:true 만 낸다.
--       (uid 열 읽기 권한은 03·04 의 열 단위 grant 로 거둔다(D-132). 이 파일 끝의 항목이 확인한다. 이 표들은 supabase_realtime publication 에 넣지 않는다)
-- 선행: 01_base(is_admin)·03_board·04_names. create or replace + revoke/grant 라 다시 실행해도 안전하다.
-- 규칙: 조건은 표 정책과 같게 다시 쓴다. 게시판·이름 표를 supabase_realtime publication 에 넣지 않는다(열 권한 적용 여부 미확인).

-- 게시판 목록(글 최신순 + 댓글 오래된 순). 글 {id, nick, legacy_author, body, img, created_at, mine, likes, liked, comments}
create or replace function public.board_list(p_limit int default 30) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.j order by x.created_at desc), '[]'::jsonb)
  from (
    select p.created_at, jsonb_build_object(
      'id', p.id, 'nick', p.nick, 'legacy_author', p.legacy_author, 'body', p.body, 'img', p.img,
      'created_at', p.created_at,
      'mine', coalesce(p.uid = auth.uid(), false),
      'likes', (select count(*) from public.post_likes l where l.post_id = p.id),
      'liked', exists (select 1 from public.post_likes l where l.post_id = p.id and l.uid = auth.uid()),
      'comments', coalesce((
        select jsonb_agg(jsonb_build_object('id', c.id, 'nick', c.nick, 'legacy_author', c.legacy_author, 'body', c.body,
          'created_at', c.created_at, 'mine', coalesce(c.uid = auth.uid(), false)) order by c.created_at)
        from public.post_comments c where c.post_id = p.id and c.status = 'ok'), '[]'::jsonb)) as j
    from public.posts p
    where p.status = 'ok'
    order by p.created_at desc
    limit greatest(1, least(coalesce(p_limit, 30), 100))
  ) x
$$;
revoke all on function public.board_list(int) from public;
grant execute on function public.board_list(int) to anon, authenticated;

-- 지역 이름 목록(오래된 순). 보임 조건은 정책 names2_read 와 같다. {id, region, name, nick, up, down, status, created_at, mine, my_vote}
create or replace function public.names_list(p_region text, p_limit int default 200) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.j order by x.created_at), '[]'::jsonb)
  from (
    select n.created_at, jsonb_build_object(
      'id', n.id, 'region', n.region, 'name', n.name, 'nick', n.nick, 'up', n.up, 'down', n.down,
      'status', n.status, 'created_at', n.created_at,
      'mine', coalesce(n.uid = auth.uid(), false),
      'my_vote', (select v.vote from public.name_votes v where v.name_id = n.id and v.uid = auth.uid())) as j
    from public.names2 n
    where n.region = p_region and (n.status = 'ok' or n.uid = auth.uid() or public.is_admin())
    order by n.created_at
    limit greatest(1, least(coalesce(p_limit, 200), 500))
  ) x
$$;
revoke all on function public.names_list(text, int) from public;
grant execute on function public.names_list(text, int) to anon, authenticated;

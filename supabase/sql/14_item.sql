-- 14_item.sql  (실행 순서 14, 설계 시즌아이템_설계.md 4장, D-150·151)
-- 목적: 시즌 아이템(산타 모자). 지역(시/도 16곳)마다 착용 1칸. 표 item_wear·item_log, 함수 item_list·item_try·item_clear(+내부 도우미 gn_item_*).
--       app_config 에 items(기간·확률·착용 시간)와 limits.item(간격·하루·시간당 방송)을 더한다.
-- 선행: 01_base·08_realtime(gn:site 정책). 07 daily_cleanup 은 item_log·item_wear 가 있으면 정리. 다시 실행해도 안전하다.
-- 표는 RLS 켬·정책 없음: 함수로만 읽고 쓴다. 판정은 서버 시각 now(), 날짜는 한국 시각. 방송 실패는 삼키고 착용은 성공. 방송에 사람 정보는 넣지 않는다.

create table if not exists public.item_wear (
  code text primary key,
  item text not null,
  id uuid not null,
  holder uuid references auth.users on delete set null,
  placed_at timestamptz not null, until timestamptz not null);
alter table public.item_wear enable row level security;
revoke all on public.item_wear from anon, authenticated;

create table if not exists public.item_log (
  id bigint generated always as identity primary key,
  uid uuid not null references auth.users on delete cascade,
  code text not null, item text not null, win boolean not null,
  created_at timestamptz not null default now());
create index if not exists item_log_uid_created on public.item_log (uid, created_at);
create index if not exists item_log_created on public.item_log (created_at);
alter table public.item_log enable row level security;
revoke all on public.item_log from anon, authenticated;

-- 초깃값(이미 있는 키가 이긴다). 어드민이 app_config 에서 값만 바꾼다.
insert into public.app_config (key, value) values
  ('items', '{"santa_hat":{"on":true,"from":"12-01","to":"01-06","win":0.05,"hold_s":3600}}')
on conflict (key) do nothing;
update public.app_config set value = value || '{"item":{"gap_s":180,"per1d":10,"send1h":20}}'::jsonb
 where key = 'limits' and not (value ? 'item');

-- 내부: 아이템이 p_at 시각에 열려 있는지. from·to 는 한국 시각 'MM-DD'(양끝 포함), from > to 면 해를 넘긴다.
create or replace function public.gn_item_open(p_cfg jsonb, p_at timestamptz) returns boolean
language sql stable set search_path = '' as $$
  select coalesce((p_cfg ->> 'on')::boolean, false) and coalesce(
    case when p_cfg ->> 'from' <= p_cfg ->> 'to' then d between p_cfg ->> 'from' and p_cfg ->> 'to'
         else d >= p_cfg ->> 'from' or d <= p_cfg ->> 'to' end, false)
  from (select to_char(p_at at time zone 'Asia/Seoul', 'MM-DD') as d) t;
$$;
revoke all on function public.gn_item_open(jsonb, timestamptz) from public, anon, authenticated;

-- 내부: 착용 1건의 응답 모양. holder 는 내보내지 않고 p_me 것이면 mine:true
create or replace function public.gn_item_json(w public.item_wear, p_me uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('code', w.code, 'item', w.item, 'id', w.id,
    'placed', (extract(epoch from w.placed_at) * 1000)::bigint, 'until', (extract(epoch from w.until) * 1000)::bigint,
    'mine', coalesce(w.holder = p_me, false));
$$;
revoke all on function public.gn_item_json(public.item_wear, uuid) from public, anon, authenticated;

-- 내부: 방송 내용(사람 정보 없음)
create or replace function public.gn_item_payload(p_code text, p_item text, p_id uuid, p_placed timestamptz, p_until timestamptz) returns jsonb
language sql set search_path = '' as $$
  select jsonb_build_object('code', p_code, 'item', p_item, 'id', p_id,
    'placed', (extract(epoch from p_placed) * 1000)::bigint, 'until', (extract(epoch from p_until) * 1000)::bigint,
    'at', (extract(epoch from clock_timestamp()) * 1000)::bigint);
$$;
revoke all on function public.gn_item_payload(text, text, uuid, timestamptz, timestamptz) from public, anon, authenticated;

-- 내부 방송 도우미(밖에서 못 부름). 실패해도 호출한 쪽을 되돌리지 않는다. 반환: 보냈으면 true
create or replace function public.gn_item_send(p_code text, p_item text, p_id uuid, p_placed timestamptz, p_until timestamptz) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send(public.gn_item_payload(p_code, p_item, p_id, p_placed, p_until), 'wear', 'gn:site', true);
  return true;
exception when others then return false;
end $$;
revoke all on function public.gn_item_send(text, text, uuid, timestamptz, timestamptz) from public, anon, authenticated;

-- 열린 아이템·내 남은 횟수·지금 착용 목록. 확률·기간 값은 돌려주지 않는다.
create or replace function public.item_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid(); lim jsonb; gap_s int; per1d int; n int; last_at timestamptz;
begin
  if me is null then return jsonb_build_object('ok', false, 'code', 'auth'); end if;
  select value -> 'item' into lim from public.app_config where key = 'limits';
  gap_s := coalesce((lim ->> 'gap_s')::int, 180);
  per1d := coalesce((lim ->> 'per1d')::int, 10);
  select count(*), max(created_at) into n, last_at from public.item_log where uid = me and created_at > now() - interval '24 hours';
  return jsonb_build_object('now', (extract(epoch from now()) * 1000)::bigint,
    'open', coalesce((select jsonb_agg(e.key order by e.key)
      from jsonb_each((select value from public.app_config where key = 'items')) e where public.gn_item_open(e.value, now())), '[]'::jsonb),
    'wait_s', greatest(0, coalesce(ceil(gap_s - extract(epoch from now() - last_at))::int, 0)),
    'left', greatest(0, per1d - n),
    'wears', coalesce((select jsonb_agg(public.gn_item_json(w, me) order by w.code) from public.item_wear w where w.until > now()), '[]'::jsonb));
end $$;
revoke all on function public.item_list() from public, anon;
grant execute on function public.item_list() to authenticated;

-- 씌워 보기. 결과 {ok:true, win, now, wait_s, left, wear?, sent?} | {ok:false, code:'auth'|'bad_code'|'closed'|'worn'|'wait'|'rate_limit'}
-- worn 은 now·wear, wait·rate_limit 은 wait_s·left 를 함께 준다. 거부와 worn 은 횟수에 세지 않는다. 어드민도 한도는 같다.
create or replace function public.item_try(p_code text, p_item text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid(); cfg jsonb; lim jsonb; gap_s int; per1d int; send1h int; hold_s int;
  n int; last_at timestamptz; wait int; won boolean; sent boolean := false; st public.item_wear; res jsonb;
  codes text[] := array['11','12','26','27','28','30','31','36','41','43','44','47','48','50','51','52'];   -- 시/도 16곳(core/regions.js 와 같게)
begin
  if me is null or not public.can_name() then return jsonb_build_object('ok', false, 'code', 'auth'); end if;
  if p_code is null or not (p_code = any (codes)) then return jsonb_build_object('ok', false, 'code', 'bad_code'); end if;
  select value -> p_item into cfg from public.app_config where key = 'items';
  if cfg is null or not public.gn_item_open(cfg, now()) then return jsonb_build_object('ok', false, 'code', 'closed'); end if;
  select value -> 'item' into lim from public.app_config where key = 'limits';
  gap_s := coalesce((lim ->> 'gap_s')::int, 180);
  per1d := coalesce((lim ->> 'per1d')::int, 10);
  send1h := coalesce((lim ->> 'send1h')::int, 20);
  hold_s := least(coalesce((cfg ->> 'hold_s')::int, 3600), 7200);   -- 상자와 같은 상한 2시간
  perform pg_advisory_xact_lock(hashtext(me::text));   -- 같은 사람의 동시 요청을 줄 세운다(wait·rate_limit 검사 보호)
  select * into st from public.item_wear where code = p_code and until > now();
  if found then
    return jsonb_build_object('ok', false, 'code', 'worn', 'now', (extract(epoch from now()) * 1000)::bigint, 'wear', public.gn_item_json(st, me));
  end if;
  select count(*), max(created_at) into n, last_at from public.item_log where uid = me and created_at > now() - interval '24 hours';
  wait := greatest(0, coalesce(ceil(gap_s - extract(epoch from now() - last_at))::int, 0));
  if n >= per1d then return jsonb_build_object('ok', false, 'code', 'rate_limit', 'wait_s', wait, 'left', 0); end if;
  if wait > 0 then return jsonb_build_object('ok', false, 'code', 'wait', 'wait_s', wait, 'left', per1d - n); end if;
  won := random() < coalesce((cfg ->> 'win')::float8, 0);   -- random() 은 [0,1): 0 이면 늘 실패, 1 이면 늘 성공
  if won then
    -- 한 문장으로 잡기: 비었거나 만료된 칸만 덮어쓴다(동시에 성공해도 한 명)
    insert into public.item_wear as w (code, item, id, holder, placed_at, until)
      values (p_code, p_item, gen_random_uuid(), me, now(), now() + make_interval(secs => hold_s))
    on conflict (code) do update set item = excluded.item, id = excluded.id, holder = excluded.holder,
      placed_at = excluded.placed_at, until = excluded.until
      where w.until <= now()
    returning * into st;
    if not found then
      select * into st from public.item_wear where code = p_code;
      return jsonb_build_object('ok', false, 'code', 'worn', 'now', (extract(epoch from now()) * 1000)::bigint, 'wear', public.gn_item_json(st, me));
    end if;
  end if;
  insert into public.item_log (uid, code, item, win) values (me, p_code, p_item, won);
  res := jsonb_build_object('ok', true, 'win', won, 'now', (extract(epoch from now()) * 1000)::bigint,
    'wait_s', greatest(0, gap_s), 'left', greatest(0, per1d - n - 1));
  if won then
    perform pg_advisory_xact_lock(hashtext('gn_item_send'));   -- 성공끼리 줄 세워 상한을 넘겨 보내지 않는다
    if (select count(*) from public.item_log l where l.win and l.created_at > now() - interval '1 hour') <= send1h then
      sent := public.gn_item_send(st.code, st.item, st.id, st.placed_at, st.until);
    end if;
    res := res || jsonb_build_object('wear', public.gn_item_json(st, me), 'sent', sent);
  end if;
  return res;
end $$;
revoke all on function public.item_try(text, text) from public, anon;
grant execute on function public.item_try(text, text) to authenticated;

-- 어드민 전용: 착용을 바로 끝내고(until = now()) 방송
create or replace function public.item_clear(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare st public.item_wear;
begin
  if not public.is_admin() then return jsonb_build_object('ok', false, 'code', 'forbidden'); end if;
  update public.item_wear set until = now() where code = p_code and until > now() returning * into st;
  if not found then return jsonb_build_object('ok', true, 'cleared', false); end if;
  perform public.gn_item_send(st.code, st.item, st.id, st.placed_at, st.until);
  return jsonb_build_object('ok', true, 'cleared', true);
end $$;
revoke all on function public.item_clear(text) from public, anon;
grant execute on function public.item_clear(text) to authenticated;

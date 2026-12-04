-- 8단계: AI 사용량 판정 (F-LAND-06, BR-06·07). service_role(서버 라우트)만 부른다.
-- check_ai_quota: 지금 쓸 수 있는지. record_ai_usage: 서점 단위 잠금 안에서 다시 판정하고 기록한다(AI 호출 전에 부른다).

-- 누가 부르는지 정한다: 슈퍼유저 / 그 서점 멤버 / 방문자(로그인했어도 남의 서점이면 방문자)
create function private.ai_caller(p_store uuid, p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when p_user is not null and exists (select 1 from platform_admins where user_id = p_user) then 'admin'
    when p_user is not null and exists (select 1 from memberships
                                         where store_id = p_store and user_id = p_user and status = 'active') then 'member'
    else 'public' end;
$$;

create function check_ai_quota(
  p_slug text, p_kind ai_kind, p_user uuid default null, p_ip_hash text default null, p_session_key text default null)
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_store     stores%rowtype;
  v_caller    text;
  v_max       integer;
  v_public    integer;
  v_member    integer;
  v_now       timestamptz := now();
  v_minute    timestamptz := now() - interval '1 minute';
  v_day       timestamptz := date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
  v_oldest    timestamptz;
  v_recent    integer;
begin
  select * into v_store from stores where slug = p_slug::citext;
  if not found or v_store.status in ('suspended', 'closed') then
    return jsonb_build_object('allowed', false, 'reason', 'NOT_FOUND');
  end if;
  v_caller := private.ai_caller(v_store.id, p_user);
  -- 콘텐츠 작성은 대표·직원만
  if p_kind = 'content' and v_caller = 'public' then
    return jsonb_build_object('allowed', false, 'reason', 'FORBIDDEN');
  end if;
  -- ① 슈퍼유저는 어떤 제한도 없다
  if v_caller = 'admin' then
    return jsonb_build_object('allowed', true, 'caller', v_caller);
  end if;

  select max_ai_per_month into v_max from plans where id = v_store.plan_id;
  select coalesce(sum(ai_public_count), 0), coalesce(sum(ai_member_count), 0) into v_public, v_member
    from usage_counters where store_id = v_store.id and month = to_char(v_now at time zone 'Asia/Seoul', 'YYYY-MM');

  -- ② 서점 월 한도
  if v_public + v_member >= v_max then
    return jsonb_build_object('allowed', false, 'reason', 'LIMIT_STORE', 'limit', v_max, 'caller', v_caller);
  end if;

  if v_caller = 'public' then
    if p_ip_hash is null or p_session_key is null then
      return jsonb_build_object('allowed', false, 'reason', 'FORBIDDEN');
    end if;
    -- ③ 방문자 몫은 월 한도의 70%까지
    if v_public >= floor(v_max * 0.7) then
      return jsonb_build_object('allowed', false, 'reason', 'LIMIT_PUBLIC', 'caller', v_caller);
    end if;
    -- 같은 IP나 같은 세션 중 하나라도 분당 10회, 하루 100회면 거절. 캐시 응답은 세지 않는다.
    select count(*), min(created_at) into v_recent, v_oldest from ai_usage
     where is_public and not cache_hit and ip_hash = p_ip_hash and created_at > v_minute;
    if v_recent < 10 then
      select count(*), min(created_at) into v_recent, v_oldest from ai_usage
       where is_public and not cache_hit and session_key = p_session_key and created_at > v_minute;
    end if;
    if v_recent >= 10 then
      return jsonb_build_object('allowed', false, 'reason', 'RATE', 'caller', v_caller,
        'retry_after', greatest(1, ceil(extract(epoch from v_oldest + interval '1 minute' - v_now)))::int);
    end if;
    if (select count(*) from ai_usage where is_public and not cache_hit and ip_hash = p_ip_hash and created_at >= v_day) >= 100
       or (select count(*) from ai_usage where is_public and not cache_hit and session_key = p_session_key and created_at >= v_day) >= 100 then
      return jsonb_build_object('allowed', false, 'reason', 'LIMIT_DAY', 'caller', v_caller);
    end if;
  else
    -- ④ 대표·직원: 분당 10회만
    select count(*), min(created_at) into v_recent, v_oldest from ai_usage
     where not is_public and not cache_hit and user_id = p_user and created_at > v_minute;
    if v_recent >= 10 then
      return jsonb_build_object('allowed', false, 'reason', 'RATE', 'caller', v_caller,
        'retry_after', greatest(1, ceil(extract(epoch from v_oldest + interval '1 minute' - v_now)))::int);
    end if;
  end if;

  return jsonb_build_object('allowed', true, 'caller', v_caller, 'remaining', v_max - v_public - v_member);
end $$;

create function record_ai_usage(
  p_slug text, p_kind ai_kind, p_user uuid default null, p_ip_hash text default null, p_session_key text default null,
  p_query text default null, p_cache_hit boolean default false)
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_store  uuid;
  v_caller text;
  v_check  jsonb;
begin
  select id into v_store from stores where slug = p_slug::citext;
  if v_store is null then
    return jsonb_build_object('allowed', false, 'reason', 'NOT_FOUND');
  end if;
  -- 동시에 여러 건이 한도를 넘지 않도록 서점 단위로 줄을 세운다
  perform pg_advisory_xact_lock(hashtextextended('ai:' || v_store::text, 0));
  v_caller := private.ai_caller(v_store, p_user);

  -- 캐시 응답은 횟수에 넣지 않으므로 판정하지 않는다
  if p_cache_hit then
    v_check := jsonb_build_object('allowed', true, 'caller', v_caller);
  else
    v_check := check_ai_quota(p_slug, p_kind, p_user, p_ip_hash, p_session_key);
    if not (v_check->>'allowed')::boolean then
      return v_check;
    end if;
  end if;

  insert into ai_usage (store_id, user_id, is_public, session_key, ip_hash, kind, query_summary, cache_hit)
  values (
    case when v_caller = 'admin' then null else v_store end,   -- 슈퍼유저는 플랫폼 사용량
    case when v_caller = 'public' then null else p_user end,
    v_caller = 'public',
    case when v_caller = 'public' then p_session_key end,
    case when v_caller = 'public' then p_ip_hash end,
    p_kind, left(p_query, 100), p_cache_hit);

  if not p_cache_hit and v_caller <> 'admin' then
    insert into usage_counters (store_id, month, ai_public_count, ai_member_count)
    values (v_store, to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM'),
            (v_caller = 'public')::int, (v_caller = 'member')::int)
    on conflict (store_id, month) do update set
      ai_public_count = usage_counters.ai_public_count + excluded.ai_public_count,
      ai_member_count = usage_counters.ai_member_count + excluded.ai_member_count;
  end if;
  return v_check;
end $$;

revoke execute on function
  check_ai_quota(text, ai_kind, uuid, text, text), record_ai_usage(text, ai_kind, uuid, text, text, text, boolean)
from public, anon, authenticated;
grant execute on function
  check_ai_quota(text, ai_kind, uuid, text, text), record_ai_usage(text, ai_kind, uuid, text, text, text, boolean)
to service_role;

-- 11단계: 셀프 가입(F-JOIN-01), 지원 접근(F-STORE-06, F-ADM-07), 공개 요금제(P-01)
-- 요금제 한도(F-PLAN-01)는 앞선 함수들(create_book, update_book, invite_member, check_ai_quota)이 이미 검사한다.

-- ---------------------------------------------------------------------
-- P-01: 방문자에게 공개 요금제의 이름·가격·한도만 준다. plans 표는 계속 닫혀 있다.
-- ---------------------------------------------------------------------
create function public_plans()
returns table (id text, name text, monthly_price integer, max_members integer, max_books integer, max_ai_per_month integer)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.monthly_price, p.max_members, p.max_books, p.max_ai_per_month
    from plans p where p.is_public order by p.max_members, p.id;
$$;
revoke execute on function public_plans() from public;
grant execute on function public_plans() to anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 서점 만들기. 슈퍼유저 = 파일럿(대표 없이), 그 밖의 로그인 사용자 = 셀프 가입(대표 + 체험).
-- 체험은 30일, 한도는 플랫폼 설정의 기본 요금제를 쓴다. create or replace라 실행 권한은 유지된다.
-- ---------------------------------------------------------------------
create or replace function create_store(p_name text, p_slug text, p_prefix text)
returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_uid   uuid := auth.uid();
  v_admin boolean := is_platform_admin();
  v_name  text := private.clean(p_name);
  v_slug  text := lower(private.clean(p_slug));
  v_plan  text := 'pilot';
  v_ends  timestamptz;
  v_mine  text;
  v_id    uuid;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;
  if not v_admin then
    if not exists (select 1 from auth.users where id = v_uid and email_confirmed_at is not null) then
      raise exception 'EMAIL_NOT_CONFIRMED' using errcode = '42501';
    end if;
    -- 같은 계정의 동시 가입을 한 줄로 세운다
    perform 1 from profiles where id = v_uid for update;
    select s.name into v_mine from memberships m join stores s on s.id = m.store_id
     where m.user_id = v_uid and m.status = 'active';
    if v_mine is not null then
      raise exception 'ALREADY_HAS_STORE' using detail = v_mine;
    end if;
    select default_plan_id into v_plan from platform_settings;
    v_ends := now() + interval '30 days';
  end if;

  if v_name is null or char_length(v_name) > 50
     or coalesce(v_slug, '') !~ '^[a-z0-9][a-z0-9-]{2,29}$'
     or coalesce(p_prefix, '') !~ '^[A-Z]{2,4}$' then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  if exists (select 1 from platform_settings where v_slug = any(reserved_slugs)) then
    raise exception 'SLUG_RESERVED';
  end if;

  insert into stores (name, slug, status, plan_id, order_prefix, trial_ends_at)
  values (v_name, v_slug, case when v_admin then 'active' else 'trial' end::store_status, v_plan, p_prefix, v_ends)
  on conflict (slug) do nothing
  returning id into v_id;
  if v_id is null then
    raise exception 'SLUG_TAKEN';
  end if;

  if v_admin then
    perform private.audit(v_id, 'platform.store_create', 'stores', v_id,
                          jsonb_build_object('name', v_name, 'slug', v_slug, 'plan', v_plan));
  else
    insert into memberships (store_id, user_id, role) values (v_id, v_uid, 'owner');
    insert into subscriptions (store_id, plan_id, status, current_period_end)
    values (v_id, v_plan, 'trialing', v_ends);
    -- 가입 화면의 [서점 만들기]가 약관·개인정보 처리 위탁 동의다
    perform private.audit(v_id, 'store.create', 'stores', v_id, jsonb_build_object(
      'name', v_name, 'slug', v_slug, 'plan', v_plan, 'terms_agreed_at', now()));
  end if;
  return v_id;
end $$;

-- 입력 중 중복·예약어 검사(P-04). 쓸 수 없으면 쓸 수 있는 추천 2개를 같이 준다.
create function check_store_slug(p_slug text)
returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare
  v_slug   text := lower(private.clean(p_slug));
  v_reason text;
  v_tips   text[];
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;
  if coalesce(v_slug, '') !~ '^[a-z0-9][a-z0-9-]{2,29}$' then
    return jsonb_build_object('available', false, 'reason', 'INVALID', 'suggestions', '[]'::jsonb);
  end if;
  if exists (select 1 from platform_settings where v_slug = any(reserved_slugs)) then
    v_reason := 'RESERVED';
  elsif exists (select 1 from stores where slug = v_slug::citext) then
    v_reason := 'TAKEN';
  else
    return jsonb_build_object('available', true, 'suggestions', '[]'::jsonb);
  end if;

  select array_agg(c.tip order by c.n) into v_tips from (
    select tip, n from (
      select rtrim(left(v_slug, 30 - char_length(suffix)), '-') || suffix as tip, n
        from unnest(array['-books','-shop','-2','-3','-4','-5']) with ordinality as t(suffix, n)) x
     where tip ~ '^[a-z0-9][a-z0-9-]{2,29}$'
       and not exists (select 1 from stores where slug = x.tip::citext)
       and not exists (select 1 from platform_settings where x.tip = any(reserved_slugs))
     order by n limit 2) c;
  return jsonb_build_object('available', false, 'reason', v_reason,
                            'suggestions', to_jsonb(coalesce(v_tips, '{}')));
end $$;

-- ---------------------------------------------------------------------
-- 지원 접근 (BR-04): 대표가 켜면 72시간. 읽기 전용 서점도 켜고 끌 수 있어 require_writer를 쓰지 않는다.
-- ---------------------------------------------------------------------
create function set_support_access(p_store uuid, p_on boolean)
returns timestamptz
language plpgsql security definer set search_path = public as $$
declare v_until timestamptz;
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;
  if p_store is null or not is_store_member(p_store) then
    raise exception 'NOT_FOUND' using errcode = '42501';
  end if;
  if not is_store_member(p_store, array['owner']) then
    raise exception 'OWNER_ONLY' using errcode = '42501';
  end if;
  if p_on is null then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  v_until := case when p_on then now() + interval '72 hours' end;
  update stores set support_access_until = v_until where id = p_store;
  perform private.audit(p_store, case when p_on then 'support.on' else 'support.off' end, 'stores', p_store,
                        jsonb_build_object('until', v_until));
  return v_until;
end $$;

-- A-09는 화면마다 조회 전에 부른다. 허용 중이 아니면 실패한다.
create function log_support_view(p_store uuid, p_screen text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  perform private.require_admin();
  if not can_support_read(p_store) then
    raise exception 'SUPPORT_NOT_ALLOWED' using errcode = '42501';
  end if;
  if private.clean(p_screen) is null or char_length(p_screen) > 100 then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  perform private.audit(p_store, 'support_view', 'stores', p_store, jsonb_build_object('screen', p_screen));
end $$;

-- 지난 허용 시각은 비운다(판정은 시각 비교라 늦어도 읽히지 않는다).
create or replace function private.expire_requests()
returns void
language sql security definer set search_path = public as $$
  update invitations set expired_at = now()
   where accepted_at is null and canceled_at is null and expired_at is null and expires_at <= now();
  update ownership_transfers set status = 'expired', decided_at = now()
   where status = 'pending' and expires_at <= now();
  update stores set support_access_until = null where support_access_until <= now();
$$;

revoke execute on function check_store_slug(text), set_support_access(uuid, boolean), log_support_view(uuid, text)
  from public, anon;
grant execute on function check_store_slug(text), set_support_access(uuid, boolean), log_support_view(uuid, text)
  to authenticated, service_role;

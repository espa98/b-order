-- 10단계: 슈퍼유저 콘솔 R1 (F-ADM-01~03·05·06·08, F-JOIN-02)
-- 콘솔의 쓰기와 집계는 모두 security definer 함수이고 맨 앞에서 private.require_admin()을 부른다.
-- 집계 함수는 숫자만 돌려준다. 고객·주문 내용은 어떤 함수도 돌려주지 않는다(지원 접근은 11단계).

alter table stores add column status_before_suspend store_status;
alter table platform_settings add column default_plan_id text not null default 'basic' references plans(id);

-- ---------------------------------------------------------------------
-- 외부 서비스 오류 (A-08). 서점·질문·개인정보 없이 서비스와 오류 코드만 남긴다.
-- 서버(service role)만 쓴다: lib/yes24/server.ts, lib/ai/server.ts
-- ---------------------------------------------------------------------
create table external_errors (
  id          bigint generated always as identity primary key,
  service     text not null check (service in ('yes24','ai','payment')),
  detail      text not null check (char_length(detail) <= 200),
  created_at  timestamptz not null default now()
);
create index external_errors_created_idx on external_errors(created_at desc);
alter table external_errors enable row level security;
revoke all on external_errors from anon, authenticated;
grant select on external_errors to authenticated;
grant all on external_errors to service_role;
create policy external_errors_select on external_errors for select using (is_platform_admin());

-- ---------------------------------------------------------------------
-- 감사 이력: 슈퍼유저는 플랫폼 기록(자기 조치, 서점 없는 기록, 정합성 알림)만 읽는다.
-- 서점 감사 기록에는 주문번호·금액·사유가 있어 지원 접근 허용 중에만 읽는다(BR-04).
-- ---------------------------------------------------------------------
drop policy audit_logs_select on audit_logs;
create policy audit_logs_select on audit_logs for select using (
  (store_id is not null and is_store_member(store_id, array['owner']))
  or (is_platform_admin() and (actor_is_admin or store_id is null or action = 'integrity_alert'))
  or can_support_read(store_id));

create function private.require_admin() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;
  if not is_platform_admin() then
    raise exception 'ADMIN_ONLY' using errcode = '42501';
  end if;
end $$;

create function private.require_reason(p_reason text) returns text
language plpgsql immutable as $$
declare v text := nullif(btrim(p_reason), '');
begin
  if v is null then
    raise exception 'REASON_REQUIRED' using errcode = '22023';
  end if;
  if char_length(v) > 500 then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  return v;
end $$;

-- 관리자 조치 대상 서점을 잠그고 읽는다. 해지한 서점은 바꾸지 않는다.
create function private.admin_lock_store(p_store uuid) returns stores
language plpgsql security definer set search_path = public as $$
declare v stores%rowtype;
begin
  perform private.require_admin();
  select * into v from stores where id = p_store for no key update;
  if not found or v.status = 'closed' then
    raise exception 'NOT_FOUND';
  end if;
  return v;
end $$;

-- ---------------------------------------------------------------------
-- 파일럿 서점 생성 (F-JOIN-02). 지금은 슈퍼유저만. 셀프 가입(R2)에서 권한을 넓힌다.
-- ---------------------------------------------------------------------
create function create_store(p_name text, p_slug text, p_prefix text)
returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_name text := private.clean(p_name);
  v_slug text := lower(private.clean(p_slug));
  v_id   uuid;
begin
  perform private.require_admin();
  if v_name is null or char_length(v_name) > 50
     or coalesce(v_slug, '') !~ '^[a-z0-9][a-z0-9-]{2,29}$'
     or coalesce(p_prefix, '') !~ '^[A-Z]{2,4}$' then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  if exists (select 1 from platform_settings where v_slug = any(reserved_slugs)) then
    raise exception 'SLUG_RESERVED';
  end if;

  insert into stores (name, slug, status, plan_id, order_prefix)
  values (v_name, v_slug, 'active', 'pilot', p_prefix)
  on conflict (slug) do nothing
  returning id into v_id;
  if v_id is null then
    raise exception 'SLUG_TAKEN';
  end if;

  perform private.audit(v_id, 'platform.store_create', 'stores', v_id,
                        jsonb_build_object('name', v_name, 'slug', v_slug, 'plan', 'pilot'));
  return v_id;
end $$;

-- 대표가 아직 없는 서점에 대표 초대. 같은 이메일이면 재발송, 다른 이메일이면 이전 초대는 취소한다.
create function admin_invite_owner(p_store uuid, p_email text)
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_store   stores%rowtype := private.admin_lock_store(p_store);
  v_email   text := lower(private.clean(p_email));
  v_token   text := encode(gen_random_bytes(32), 'hex');
  v_expires timestamptz := now() + interval '7 days';
  v_id      uuid;
  v_other   boolean;
begin
  if v_email is null or char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  if v_store.status not in ('trial','active','past_due') then
    raise exception 'STORE_UNAVAILABLE';
  end if;
  if exists (select 1 from memberships where store_id = p_store and role = 'owner' and status = 'active') then
    raise exception 'OWNER_EXISTS';
  end if;

  update invitations set canceled_at = now()
   where store_id = p_store and email <> v_email::citext and accepted_at is null and canceled_at is null;

  update invitations
     set token_hash = encode(digest(v_token, 'sha256'), 'hex'), role = 'owner', expires_at = v_expires,
         expired_at = null, invited_by = auth.uid()
   where store_id = p_store and email = v_email::citext and accepted_at is null and canceled_at is null
  returning id into v_id;
  if v_id is null then
    insert into invitations (store_id, email, role, token_hash, expires_at, invited_by)
    values (p_store, v_email, 'owner', encode(digest(v_token, 'sha256'), 'hex'), v_expires, auth.uid())
    returning id into v_id;
  end if;

  v_other := exists (select 1 from memberships m join profiles p on p.id = m.user_id
                      where m.store_id <> p_store and m.status = 'active' and p.email = v_email::citext);
  perform private.audit(p_store, 'platform.owner_invite', 'invitations', v_id, jsonb_build_object('email', v_email));
  return jsonb_build_object('email', v_email, 'token', v_token, 'store_name', v_store.name, 'other_store', v_other);
end $$;

-- ---------------------------------------------------------------------
-- 서점 조치 (F-ADM-02). 모두 사유 필수, 플랫폼 감사 기록.
-- ---------------------------------------------------------------------
create function admin_suspend_store(p_store uuid, p_reason text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_store  stores%rowtype := private.admin_lock_store(p_store);
  v_reason text := private.require_reason(p_reason);
begin
  if v_store.status = 'suspended' then
    raise exception 'ALREADY_SUSPENDED';
  end if;
  update stores set status = 'suspended', status_before_suspend = v_store.status, suspended_reason = v_reason
   where id = p_store;
  perform private.audit(p_store, 'platform.suspend', 'stores', p_store,
                        jsonb_build_object('reason', v_reason, 'status', v_store.status));
end $$;

create function admin_unsuspend_store(p_store uuid, p_reason text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_store  stores%rowtype := private.admin_lock_store(p_store);
  v_reason text := private.require_reason(p_reason);
  v_status store_status;
begin
  if v_store.status <> 'suspended' then
    raise exception 'NOT_SUSPENDED';
  end if;
  v_status := coalesce(v_store.status_before_suspend, 'active');
  update stores set status = v_status, status_before_suspend = null, suspended_reason = null where id = p_store;
  perform private.audit(p_store, 'platform.unsuspend', 'stores', p_store,
                        jsonb_build_object('reason', v_reason, 'status', v_status));
end $$;

-- 남은 체험 종료일(지났으면 지금)에 일수를 더한다.
create function admin_extend_trial(p_store uuid, p_days integer, p_reason text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_store  stores%rowtype := private.admin_lock_store(p_store);
  v_reason text := private.require_reason(p_reason);
  v_ends   timestamptz;
begin
  if p_days is null or p_days not between 1 and 90 then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  if v_store.status <> 'trial' then
    raise exception 'NOT_TRIAL';
  end if;
  v_ends := greatest(coalesce(v_store.trial_ends_at, now()), now()) + make_interval(days => p_days);
  update stores set trial_ends_at = v_ends where id = p_store;
  perform private.audit(p_store, 'platform.trial_extend', 'stores', p_store, jsonb_build_object(
    'reason', v_reason, 'days', p_days, 'trial_ends_at', jsonb_build_object('old', v_store.trial_ends_at, 'new', v_ends)));
end $$;

-- 파일럿은 무료이므로 체험·결제 실패·읽기 전용 상태를 정상으로 돌린다(BR-09). 정지 중이면 해제 뒤 상태만 바꾼다.
create function admin_change_plan(p_store uuid, p_plan text, p_reason text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_store  stores%rowtype := private.admin_lock_store(p_store);
  v_reason text := private.require_reason(p_reason);
  v_free   constant store_status[] := array['trial','past_due','read_only']::store_status[];
begin
  if not exists (select 1 from plans where id = p_plan) then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  if v_store.plan_id = p_plan then
    raise exception 'SAME_PLAN';
  end if;

  update stores set
    plan_id = p_plan,
    status = case when p_plan = 'pilot' and status = any(v_free) then 'active'::store_status else status end,
    status_before_suspend = case when p_plan = 'pilot' and status_before_suspend = any(v_free)
                                 then 'active'::store_status else status_before_suspend end,
    trial_ends_at = case when p_plan = 'pilot' then null else trial_ends_at end
  where id = p_store;
  update subscriptions set plan_id = p_plan, updated_at = now() where store_id = p_store;
  perform private.audit(p_store, 'platform.plan_change', 'stores', p_store, jsonb_build_object(
    'reason', v_reason, 'plan', jsonb_build_object('old', v_store.plan_id, 'new', p_plan)));
end $$;

-- 대표가 양도할 수 없을 때의 강제 교체(FR-T09). 새 대표는 그 서점의 직원이어야 하고 이전 대표는 직원이 된다.
create function admin_replace_owner(p_store uuid, p_new_owner uuid, p_reason text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_store  stores%rowtype := private.admin_lock_store(p_store);
  v_reason text := private.require_reason(p_reason);
  v_old    uuid;
begin
  if not exists (select 1 from memberships
                  where store_id = p_store and user_id = p_new_owner and role = 'staff' and status = 'active') then
    raise exception 'NOT_STAFF';
  end if;
  -- 서점당 대표 1명 unique 때문에 내리기를 먼저 한다
  update memberships set role = 'staff' where store_id = p_store and role = 'owner' and status = 'active'
  returning user_id into v_old;
  update memberships set role = 'owner' where store_id = p_store and user_id = p_new_owner and status = 'active';
  update ownership_transfers set status = 'canceled', decided_at = now()
   where store_id = p_store and status = 'pending';
  perform private.audit(p_store, 'platform.owner_replace', 'stores', p_store,
                        jsonb_build_object('reason', v_reason, 'from_user_id', v_old, 'to_user_id', p_new_owner));
end $$;

-- ---------------------------------------------------------------------
-- 서점 목록·상세·사용량 (F-ADM-01~03). 숫자와 계정 정보만.
-- ---------------------------------------------------------------------
create function admin_store_list()
returns table (
  id uuid, name text, slug text, status store_status, plan_id text, plan_name text,
  created_at timestamptz, last_activity_at timestamptz, member_count bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  perform private.require_admin();
  return query
  select s.id, s.name, s.slug::text, s.status, s.plan_id, p.name, s.created_at,
         greatest(
           (select max(o.updated_at) from orders o where o.store_id = s.id),
           (select max(m.created_at) from stock_movements m where m.store_id = s.id),
           (select max(c.updated_at) from contents c where c.store_id = s.id),
           (select max(a.created_at) from audit_logs a
             where a.store_id = s.id and not a.actor_is_admin and a.actor_id is not null)),
         (select count(*) from memberships m where m.store_id = s.id and m.status = 'active')
    from stores s join plans p on p.id = s.plan_id
   order by s.created_at desc, s.id;
end $$;

create function admin_usage()
returns table (
  store_id uuid, name text, slug text, status store_status, plan_name text,
  month_orders bigint, books bigint, max_books integer, members bigint, max_members integer,
  yes24 integer, ai_public integer, ai_member integer, max_ai integer, usage_ratio numeric)
language plpgsql stable security definer set search_path = public as $$
declare
  v_month text := to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM');
  v_from  timestamptz := date_trunc('month', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
begin
  perform private.require_admin();
  return query
  with base as (
    select s.id, s.name, s.slug::text as slug, s.status, p.name as plan_name,
           (select count(*) from orders o where o.store_id = s.id and o.created_at >= v_from) as month_orders,
           (select count(*) from books b where b.store_id = s.id and b.is_active) as books,
           p.max_books,
           (select count(*) from memberships m where m.store_id = s.id and m.status = 'active') as members,
           p.max_members,
           coalesce(u.yes24_count, 0) as yes24, coalesce(u.ai_public_count, 0) as ai_public,
           coalesce(u.ai_member_count, 0) as ai_member, p.max_ai_per_month as max_ai
      from stores s
      join plans p on p.id = s.plan_id
      left join usage_counters u on u.store_id = s.id and u.month = v_month
     where s.status <> 'closed'
  )
  -- 한도 대비 가장 많이 쓴 항목의 비율
  select b.*,
         round(greatest(
           coalesce(b.books::numeric / b.max_books, 0),
           b.members::numeric / b.max_members,
           coalesce((b.ai_public + b.ai_member)::numeric / nullif(b.max_ai, 0), 0)), 4) as usage_ratio
    from base b
   order by usage_ratio desc, b.name, b.id;
end $$;

-- 이번 달 플랫폼 합계. AI는 서점 한도에 안 넣는 슈퍼유저 사용(store_id null)까지 센다.
create function admin_platform_usage()
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_month text := to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM');
  v_from  timestamptz := date_trunc('month', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
begin
  perform private.require_admin();
  return (
    select jsonb_build_object(
      'ai_public', count(*) filter (where is_public),
      'ai_member', count(*) filter (where not is_public and store_id is not null),
      'ai_admin',  count(*) filter (where not is_public and store_id is null),
      'yes24', (select coalesce(sum(yes24_count), 0) from usage_counters where month = v_month))
      from ai_usage where created_at >= v_from and not cache_hit);
end $$;

create function admin_store_detail(p_store uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_store stores%rowtype;
begin
  perform private.require_admin();
  select * into v_store from stores where id = p_store;
  if not found then
    return null;
  end if;
  return jsonb_build_object(
    'store', jsonb_build_object(
      'id', v_store.id, 'name', v_store.name, 'slug', v_store.slug, 'status', v_store.status,
      'plan_id', v_store.plan_id, 'trial_ends_at', v_store.trial_ends_at, 'created_at', v_store.created_at,
      'order_prefix', v_store.order_prefix, 'address', v_store.address, 'phone', v_store.phone,
      'suspended_reason', v_store.suspended_reason, 'support_access_until', v_store.support_access_until),
    'owner', (select jsonb_build_object('user_id', p.id, 'name', p.display_name, 'email', p.email)
                from memberships m join profiles p on p.id = m.user_id
               where m.store_id = p_store and m.role = 'owner' and m.status = 'active'),
    'staff', (select coalesce(jsonb_agg(jsonb_build_object('user_id', p.id, 'name', p.display_name, 'email', p.email)
                                        order by m.created_at), '[]')
                from memberships m join profiles p on p.id = m.user_id
               where m.store_id = p_store and m.role = 'staff' and m.status = 'active'),
    'owner_invitation', (select jsonb_build_object('email', i.email, 'expires_at', i.expires_at,
                                                   'expired', i.expires_at <= now())
                           from invitations i
                          where i.store_id = p_store and i.role = 'owner'
                            and i.accepted_at is null and i.canceled_at is null
                          order by i.created_at desc limit 1),
    'usage', (select to_jsonb(u) from admin_usage() u where u.store_id = p_store),
    'subscription', (select jsonb_build_object('status', status, 'current_period_end', current_period_end,
                                               'grace_until', grace_until)
                       from subscriptions where store_id = p_store));
end $$;

-- 일별(서울) 외부 서비스 오류 건수
create function admin_error_counts(p_days integer default 14)
returns table (day date, service text, errors bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  perform private.require_admin();
  return query
  select (e.created_at at time zone 'Asia/Seoul')::date, e.service, count(*)
    from external_errors e
   where e.created_at >= (((now() at time zone 'Asia/Seoul')::date - (least(greatest(p_days, 1), 90) - 1))::timestamp
                          at time zone 'Asia/Seoul')
   group by 1, 2
   order by 1 desc, 2;
end $$;

-- ---------------------------------------------------------------------
-- 공지 (F-ADM-05)
-- ---------------------------------------------------------------------
create function admin_create_notice(p_title text, p_body text, p_starts timestamptz, p_ends timestamptz)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_title text := private.clean(p_title);
  v_body  text := private.clean(p_body);
  v_id    uuid;
begin
  perform private.require_admin();
  if v_title is null or char_length(v_title) > 100 or v_body is null or char_length(v_body) > 1000
     or (p_ends is not null and p_ends <= coalesce(p_starts, now())) then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  insert into notices (title, body, starts_at, ends_at, created_by)
  values (v_title, v_body, coalesce(p_starts, now()), p_ends, auth.uid())
  returning id into v_id;
  perform private.audit(null, 'platform.notice_create', 'notices', v_id, jsonb_build_object('title', v_title));
  return v_id;
end $$;

create function admin_delete_notice(p_notice uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare v_title text;
begin
  perform private.require_admin();
  delete from notices where id = p_notice returning title into v_title;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  perform private.audit(null, 'platform.notice_delete', 'notices', p_notice, jsonb_build_object('title', v_title));
end $$;

-- ---------------------------------------------------------------------
-- 플랫폼 설정 (F-ADM-06)
-- ---------------------------------------------------------------------
create function admin_update_settings(p_yes24_data_to_ai boolean, p_reserved_slugs text[], p_default_plan text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_old   platform_settings%rowtype;
  v_slugs text[];
begin
  perform private.require_admin();
  select coalesce(array_agg(distinct s order by s), '{}') into v_slugs
    from (select lower(btrim(x)) as s from unnest(p_reserved_slugs) x) t where s <> '';
  -- 파일럿처럼 비공개인 요금제는 기본값이 될 수 없다(BR-09)
  if p_yes24_data_to_ai is null or p_reserved_slugs is null or cardinality(v_slugs) > 200
     or exists (select 1 from unnest(v_slugs) s where s !~ '^[a-z0-9-]{1,30}$')
     or not exists (select 1 from plans where id = p_default_plan and is_public) then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;

  select * into v_old from platform_settings for update;
  update platform_settings
     set yes24_data_to_ai = p_yes24_data_to_ai, reserved_slugs = v_slugs,
         default_plan_id = p_default_plan, updated_at = now()
   where id;
  perform private.audit(null, 'platform.settings_update', 'platform_settings', null, jsonb_build_object(
    'old', jsonb_build_object('yes24_data_to_ai', v_old.yes24_data_to_ai, 'reserved_slugs', v_old.reserved_slugs,
                              'default_plan_id', v_old.default_plan_id),
    'new', jsonb_build_object('yes24_data_to_ai', p_yes24_data_to_ai, 'reserved_slugs', v_slugs,
                              'default_plan_id', p_default_plan)));
end $$;

create function admin_update_plan(p_plan text, p_max_members integer, p_max_books integer, p_max_ai integer)
returns void
language plpgsql security definer set search_path = public as $$
declare v_old plans%rowtype;
begin
  perform private.require_admin();
  select * into v_old from plans where id = p_plan for update;
  if not found or p_max_members is null or p_max_members not between 1 and 1000
     or (p_max_books is not null and p_max_books not between 1 and 10000000)
     or p_max_ai is null or p_max_ai not between 0 and 10000000 then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  update plans set max_members = p_max_members, max_books = p_max_books, max_ai_per_month = p_max_ai
   where id = p_plan;
  perform private.audit(null, 'platform.plan_limits', 'plans', null, jsonb_build_object(
    'plan', p_plan,
    'old', jsonb_build_object('max_members', v_old.max_members, 'max_books', v_old.max_books,
                              'max_ai_per_month', v_old.max_ai_per_month),
    'new', jsonb_build_object('max_members', p_max_members, 'max_books', p_max_books, 'max_ai_per_month', p_max_ai)));
end $$;

revoke execute on function private.require_admin(), private.require_reason(text), private.admin_lock_store(uuid)
  from public;
revoke execute on function
  create_store(text, text, text), admin_invite_owner(uuid, text), admin_suspend_store(uuid, text),
  admin_unsuspend_store(uuid, text), admin_extend_trial(uuid, integer, text), admin_change_plan(uuid, text, text),
  admin_replace_owner(uuid, uuid, text), admin_store_list(), admin_usage(), admin_platform_usage(),
  admin_store_detail(uuid), admin_error_counts(integer),
  admin_create_notice(text, text, timestamptz, timestamptz), admin_delete_notice(uuid),
  admin_update_settings(boolean, text[], text), admin_update_plan(text, integer, integer, integer)
  from public, anon;
grant execute on function
  create_store(text, text, text), admin_invite_owner(uuid, text), admin_suspend_store(uuid, text),
  admin_unsuspend_store(uuid, text), admin_extend_trial(uuid, integer, text), admin_change_plan(uuid, text, text),
  admin_replace_owner(uuid, uuid, text), admin_store_list(), admin_usage(), admin_platform_usage(),
  admin_store_detail(uuid), admin_error_counts(integer),
  admin_create_notice(text, text, timestamptz, timestamptz), admin_delete_notice(uuid),
  admin_update_settings(boolean, text[], text), admin_update_plan(text, integer, integer, integer)
  to authenticated, service_role;

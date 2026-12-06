-- 사업자 정보 (PRD Q-05 기본안, FR-G03): 가입 즉시 사용, 유료 전환(결제 수단 등록) 때 필수.
-- 항목: 사업자등록번호(체크 숫자 검사), 상호, 대표자명. 대표만 쓰고, 읽기는 대표와 슈퍼유저(사후 확인용).

-- 사업자등록번호 체크 숫자: 가중치 1,3,7,1,3,7,1,3,5 + (9번째 숫자×5÷10의 몫), 10에서 합의 일의 자리를 뺀 값의 일의 자리
create function private.valid_business_no(p text)
returns boolean
language sql immutable as $$
  select case when p ~ '^[0-9]{10}$' then
    (10 - (
      substr(p, 1, 1)::int * 1 + substr(p, 2, 1)::int * 3 + substr(p, 3, 1)::int * 7
      + substr(p, 4, 1)::int * 1 + substr(p, 5, 1)::int * 3 + substr(p, 6, 1)::int * 7
      + substr(p, 7, 1)::int * 1 + substr(p, 8, 1)::int * 3 + substr(p, 9, 1)::int * 5
      + (substr(p, 9, 1)::int * 5) / 10) % 10) % 10 = substr(p, 10, 1)::int
    else false end
$$;

create table store_business_info (
  store_id            uuid primary key references stores(id) on delete cascade,
  business_no         text not null check (private.valid_business_no(business_no)),
  business_name       text not null check (char_length(business_name) between 1 and 100),
  representative_name text not null check (char_length(representative_name) between 1 and 50),
  updated_at          timestamptz not null default now()
);
alter table store_business_info enable row level security;
revoke all on store_business_info from anon, authenticated;
grant select on store_business_info to authenticated;
grant all on store_business_info to service_role;
-- 쓰기는 save_business_info(security definer)로만. 직원은 읽지 못한다.
create policy store_business_info_select on store_business_info for select
  using (is_store_member(store_id, array['owner']) or is_platform_admin());

create function save_business_info(p_store uuid, p_info jsonb)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_no   text := regexp_replace(coalesce(p_info->>'business_no', ''), '[^0-9]', '', 'g');
  v_name text := private.clean(p_info->>'business_name');
  v_rep  text := private.clean(p_info->>'representative_name');
begin
  perform private.owner_store(p_store);
  if not private.valid_business_no(v_no)
     or v_name is null or char_length(v_name) > 100
     or v_rep is null or char_length(v_rep) > 50 then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  insert into store_business_info (store_id, business_no, business_name, representative_name)
  values (p_store, v_no, v_name, v_rep)
  on conflict (store_id) do update
    set business_no = excluded.business_no, business_name = excluded.business_name,
        representative_name = excluded.representative_name, updated_at = now();
  -- 값은 감사 기록에 넣지 않는다(항목만)
  perform private.audit(p_store, 'billing.business_info', 'store_business_info', null, '{}');
end $$;

revoke execute on function save_business_info(uuid, jsonb) from public, anon;
grant execute on function save_business_info(uuid, jsonb) to authenticated, service_role;
revoke execute on function private.valid_business_no(text) from public;

-- 결제 수단 준비에 사업자 정보 유무를 싣는다(서버가 결제사에 빌링키를 요청하기 전에 확인)
create or replace function billing_context(p_store uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_store stores%rowtype;
  v_sub   subscriptions;
  v_plan  plans%rowtype;
begin
  select * into v_store from stores where id = p_store for no key update;
  if not found or v_store.status = 'closed' then
    raise exception 'NOT_FOUND';
  end if;
  v_sub := private.ensure_subscription(p_store);
  select * into v_plan from plans where id = v_sub.plan_id;
  return jsonb_build_object(
    'customer_key', v_sub.billing_customer_key, 'plan_id', v_plan.id, 'plan_name', v_plan.name,
    'amount', v_plan.monthly_price, 'sub_status', v_sub.status, 'store_status', v_store.status,
    'canceled_at', v_sub.canceled_at, 'current_period_end', v_sub.current_period_end,
    'grace_until', v_sub.grace_until,
    'has_business_info', exists (select 1 from store_business_info where store_id = p_store),
    'billing_key', (select billing_key from billing_secrets where store_id = p_store));
end $$;

-- 사업자 정보가 없으면 결제 수단을 저장하지 않는다(유료 전환 조건)
create or replace function billing_save_payment_method(p_store uuid, p_provider text, p_billing_key text, p_label text, p_actor uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(p_billing_key, '') = '' or coalesce(p_provider, '') = '' then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  perform 1 from stores where id = p_store and status <> 'closed' for no key update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  if not exists (select 1 from store_business_info where store_id = p_store) then
    raise exception 'BUSINESS_INFO_REQUIRED';
  end if;
  perform private.ensure_subscription(p_store);
  insert into billing_secrets (store_id, billing_key) values (p_store, p_billing_key)
  on conflict (store_id) do update set billing_key = excluded.billing_key, updated_at = now();
  update subscriptions
     set payment_provider = p_provider, payment_method_label = left(p_label, 60),
         last_attempt_at = null, updated_at = now()
   where store_id = p_store;
  insert into audit_logs (store_id, actor_id, action, target_table, target_id, detail)
  values (p_store, p_actor, 'billing.method_change', 'subscriptions', null, jsonb_build_object('label', left(p_label, 60)));
end $$;

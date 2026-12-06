-- 12단계: 구독 결제 상태 흐름, 해지·내보내기, 해지 서점 삭제 (F-PLAN-03~05, F-ADM-04, 설계서 4.1·9·10.1)
-- 결제사(Q-04)는 아직 정해지지 않았다. 이 파일은 결제사와 무관한 부분만 담는다:
-- 결제 결과를 받아 상태를 바꾸는 함수는 결제사 이름을 모르고 고객 키·결제 ID·금액·성공 여부만 받는다.
-- 청구 시작 스위치(platform_settings.billing_enabled)가 꺼져 있는 동안 체험 만료·유예 전환은 일어나지 않는다.

alter table platform_settings add column billing_enabled boolean not null default false;
alter table stores            add column purged_at timestamptz;
alter table subscriptions
  add column payment_provider     text,
  add column payment_method_label text,        -- 화면에 보이는 "신한 ****1234" 같은 글자. 비밀값 아님
  add column last_attempt_at      timestamptz; -- 정기 결제 시도 시각(하루 한 번만 시도)
alter table invoices
  add column plan_id      text references plans(id),
  add column failure_code text check (failure_code is null or char_length(failure_code) <= 100),
  add column refunded_at  timestamptz;

-- 결제 수단 비밀값(빌링키). service_role만 읽고 쓴다: RLS 정책을 만들지 않는다.
create table billing_secrets (
  store_id    uuid primary key references stores(id) on delete cascade,
  billing_key text not null,
  updated_at  timestamptz not null default now()
);
alter table billing_secrets enable row level security;
revoke all on billing_secrets from anon, authenticated;
-- authenticated의 select는 RLS 정책이 없어 항상 0행이다(조회 오류 대신 빈 결과). 쓰기 권한은 없다.
grant select on billing_secrets to authenticated;
grant all on billing_secrets to service_role;

-- ---------------------------------------------------------------------
-- 이력 보호 트리거: 해지 서점의 보관 기간이 지난 행의 삭제만 연다 (설계서 D-08, 10.1)
-- 수정은 언제나 막는다. audit_logs는 1년, 나머지는 90일.
-- ---------------------------------------------------------------------
create or replace function private.forbid_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' and exists (
       select 1 from stores s
        where s.id = old.store_id and s.status = 'closed' and s.closed_at is not null
          and s.closed_at <= now() - case when tg_table_name = 'audit_logs' then interval '1 year'
                                          else interval '90 days' end) then
    return old;
  end if;
  raise exception '% 테이블은 수정·삭제할 수 없습니다', tg_table_name using errcode = '42501';
end $$;

-- ---------------------------------------------------------------------
-- 내부 도우미
-- ---------------------------------------------------------------------
-- 구독 행이 없는 서점(슈퍼유저가 만든 파일럿)에도 만들어 준다. 호출 전에 서점 행을 잠근다.
create function private.ensure_subscription(p_store uuid)
returns subscriptions
language plpgsql security definer set search_path = public as $$
declare v subscriptions;
begin
  insert into subscriptions (store_id, plan_id, status, current_period_end)
  select s.id, s.plan_id, case when s.status = 'trial' then 'trialing' else 'active' end::subscription_status,
         s.trial_ends_at
    from stores s where s.id = p_store
  on conflict (store_id) do nothing;
  update subscriptions
     set billing_customer_key = coalesce(billing_customer_key, 'bo_' || replace(gen_random_uuid()::text, '-', ''))
   where store_id = p_store
  returning * into v;
  return v;
end $$;

-- 대표 본인의 서점을 잠그고 돌려준다. 정지·해지 서점은 is_store_member가 막는다.
create function private.owner_store(p_store uuid)
returns stores
language plpgsql security definer set search_path = public as $$
declare v stores%rowtype;
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;
  if p_store is null or not is_store_member(p_store, array['owner']) then
    raise exception 'OWNER_ONLY' using errcode = '42501';
  end if;
  select * into v from stores where id = p_store for no key update;
  -- 잠금을 기다리는 사이 상태가 바뀔 수 있다
  if not is_store_member(p_store, array['owner']) then
    raise exception 'OWNER_ONLY' using errcode = '42501';
  end if;
  return v;
end $$;

-- 서점을 해지 상태로 닫는다(결제 수단은 지운다).
create function private.close_store(p_store uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  update stores set status = 'closed', closed_at = now() where id = p_store and status <> 'closed';
  update subscriptions set status = 'canceled', grace_until = null, updated_at = now() where store_id = p_store;
  delete from billing_secrets where store_id = p_store;
  perform private.audit(p_store, 'billing.closed', 'stores', p_store, '{}');
end $$;

-- ---------------------------------------------------------------------
-- 결제 결과 반영 (F-PLAN-03·04). 웹훅과 정기 결제 작업이 같은 함수로 들어온다.
-- provider_payment_id가 같은 호출은 청구서를 늘리지 않는다(재전송 방지).
-- ---------------------------------------------------------------------
create function billing_record_payment(
  p_customer_key text, p_payment_id text, p_amount integer, p_status text,
  p_failure_code text default null, p_paid_at timestamptz default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_sub    subscriptions;
  v_store  stores%rowtype;
  v_inv    invoices;
  v_id     uuid;
  v_base   timestamptz;
  v_owner  text;
begin
  if p_status not in ('paid','failed') or coalesce(p_payment_id, '') = '' or p_amount is null or p_amount < 0 then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;

  select * into v_sub from subscriptions where billing_customer_key = p_customer_key for update;
  if not found then
    return jsonb_build_object('result', 'unknown_customer');
  end if;
  select * into v_store from stores where id = v_sub.store_id for update;

  select * into v_inv from invoices where provider_payment_id = p_payment_id;
  if found then
    -- 같은 결제의 재전송. 실패로 기록된 건이 나중에 성공으로 바뀌는 경우만 이어서 처리한다.
    if v_inv.store_id <> v_sub.store_id or v_inv.status <> 'failed' or p_status <> 'paid' then
      return jsonb_build_object('result', 'duplicate', 'store_id', v_sub.store_id);
    end if;
    update invoices set status = 'paid', paid_at = coalesce(p_paid_at, now()), failure_code = null
     where id = v_inv.id returning id into v_id;
  else
    insert into invoices (store_id, amount, period, status, paid_at, provider_payment_id, plan_id, failure_code)
    values (v_sub.store_id, p_amount, to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM'),
            p_status::invoice_status, case when p_status = 'paid' then coalesce(p_paid_at, now()) end,
            p_payment_id, v_sub.plan_id, case when p_status = 'failed' then left(p_failure_code, 100) end)
    returning id into v_id;
  end if;

  if v_store.status <> 'closed' then
    if p_status = 'paid' then
      v_base := greatest(coalesce(v_sub.current_period_end, now()), now());
      update subscriptions
         set status = 'active', current_period_end = v_base + interval '1 month',
             grace_until = null, updated_at = now()
       where store_id = v_sub.store_id;
      if v_store.status in ('trial','past_due','read_only') then
        update stores set status = 'active' where id = v_store.id;
      elsif v_store.status = 'suspended' and v_store.status_before_suspend in ('trial','past_due','read_only') then
        update stores set status_before_suspend = 'active' where id = v_store.id;
      end if;
    else
      -- 이미 유예 중이면 끝나는 날을 늘리지 않는다
      update subscriptions
         set status = 'past_due', grace_until = coalesce(grace_until, now() + interval '14 days'), updated_at = now()
       where store_id = v_sub.store_id;
      if v_store.status in ('trial','active') then
        update stores set status = 'past_due' where id = v_store.id;
      elsif v_store.status = 'suspended' and v_store.status_before_suspend in ('trial','active') then
        update stores set status_before_suspend = 'past_due' where id = v_store.id;
      end if;
    end if;
  end if;

  insert into audit_logs (store_id, action, target_table, target_id, detail)
  values (v_sub.store_id, case when p_status = 'paid' then 'billing.paid' else 'billing.failed' end,
          'invoices', v_id, jsonb_build_object('amount', p_amount, 'failure_code', left(p_failure_code, 100)));

  select p.email::text into v_owner from memberships m join profiles p on p.id = m.user_id
   where m.store_id = v_sub.store_id and m.role = 'owner' and m.status = 'active';

  return jsonb_build_object(
    'result', 'applied', 'store_id', v_sub.store_id, 'store_name', v_store.name, 'owner_email', v_owner,
    'paid', p_status = 'paid',
    'grace_until', (select grace_until from subscriptions where store_id = v_sub.store_id));
end $$;

-- 정기 결제 대상. 빌링키까지 돌려주므로 service_role만 부른다.
create function billing_charge_candidates()
returns table (store_id uuid, customer_key text, billing_key text, plan_id text, amount integer,
               plan_name text, provider text)
language sql stable security definer set search_path = public as $$
  select sub.store_id, sub.billing_customer_key, k.billing_key, sub.plan_id, p.monthly_price, p.name,
         sub.payment_provider
    from subscriptions sub
    join stores st on st.id = sub.store_id
    join plans p on p.id = sub.plan_id
    join billing_secrets k on k.store_id = sub.store_id
   where (select billing_enabled from platform_settings)
     and st.status in ('trial','active','past_due')
     and sub.canceled_at is null
     and p.monthly_price > 0
     and sub.billing_customer_key is not null
     and (   (sub.status in ('trialing','active') and sub.current_period_end <= now())
          or (sub.status = 'past_due' and sub.grace_until > now()))
     and (sub.last_attempt_at is null or sub.last_attempt_at < now() - interval '20 hours')
   order by sub.current_period_end nulls first
$$;

create function billing_mark_attempt(p_store uuid)
returns void
language sql security definer set search_path = public as $$
  update subscriptions set last_attempt_at = now() where store_id = p_store;
$$;

-- 결제 수단 등록·교체 준비: 고객 키와 현재 요금제를 돌려준다. 대표 확인은 서버 액션이 먼저 한다.
create function billing_context(p_store uuid)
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
    'billing_key', (select billing_key from billing_secrets where store_id = p_store));
end $$;

create function billing_save_payment_method(p_store uuid, p_provider text, p_billing_key text, p_label text, p_actor uuid)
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

-- 결제 서비스 오류 기록(A-08). 서점·카드 정보 없이 오류 코드만.
create function billing_log_error(p_detail text)
returns void
language sql security definer set search_path = public as $$
  insert into external_errors (service, detail) values ('payment', left(coalesce(p_detail, 'unknown'), 200));
$$;

-- ---------------------------------------------------------------------
-- 요금제 변경 (E-04, F-PLAN-03). 새 한도보다 사용량이 많으면 막는다.
-- ---------------------------------------------------------------------
create function change_plan(p_store uuid, p_plan text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_store   stores%rowtype := private.owner_store(p_store);
  v_plan    plans%rowtype;
  v_members integer;
  v_books   integer;
begin
  if v_store.plan_id = 'pilot' then
    raise exception 'PILOT_PLAN';
  end if;
  select * into v_plan from plans where id = p_plan and is_public;
  if not found or v_plan.monthly_price <= 0 then
    raise exception 'PLAN_UNAVAILABLE';
  end if;
  if v_store.plan_id = p_plan then
    raise exception 'SAME_PLAN';
  end if;

  select count(*) into v_members from memberships where store_id = p_store and status = 'active';
  v_members := v_members + (select count(*) from invitations
                             where store_id = p_store and accepted_at is null and canceled_at is null
                               and expires_at > now());
  select count(*) into v_books from books where store_id = p_store and is_active;
  if v_members > v_plan.max_members or (v_plan.max_books is not null and v_books > v_plan.max_books) then
    raise exception 'OVER_LIMIT';
  end if;

  perform private.ensure_subscription(p_store);
  update stores set plan_id = p_plan where id = p_store;
  update subscriptions set plan_id = p_plan, updated_at = now() where store_id = p_store;
  perform private.audit(p_store, 'billing.plan_change', 'stores', p_store,
                        jsonb_build_object('plan', jsonb_build_object('old', v_store.plan_id, 'new', p_plan)));
end $$;

-- ---------------------------------------------------------------------
-- 해지·철회 (E-05, F-PLAN-05). 비밀번호 재확인은 서버 액션이 한다.
-- 현재 결제 기간(체험 중이면 체험 기간)이 끝나면 닫힌다. 기간이 이미 끝났으면 바로 닫는다.
-- ---------------------------------------------------------------------
create function cancel_subscription(p_store uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_sub   subscriptions;
  v_now   boolean;
begin
  perform private.owner_store(p_store);
  v_sub := private.ensure_subscription(p_store);
  if v_sub.canceled_at is not null then
    raise exception 'ALREADY_CANCELED';
  end if;
  v_now := v_sub.current_period_end is null or v_sub.current_period_end <= now();
  update subscriptions set canceled_at = now(), updated_at = now() where store_id = p_store;
  perform private.audit(p_store, 'billing.cancel', 'subscriptions', v_sub.id,
                        jsonb_build_object('period_end', v_sub.current_period_end, 'immediate', v_now));
  if v_now then
    perform private.close_store(p_store);
  end if;
  return jsonb_build_object('closed', v_now, 'period_end', v_sub.current_period_end);
end $$;

create function resume_subscription(p_store uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_sub subscriptions;
begin
  perform private.owner_store(p_store);
  update subscriptions set canceled_at = null, updated_at = now()
   where store_id = p_store and canceled_at is not null returning * into v_sub;
  if not found then
    raise exception 'NOT_CANCELED';
  end if;
  perform private.audit(p_store, 'billing.resume', 'subscriptions', v_sub.id, '{}');
end $$;

-- 모든 멤버가 보는 배너용: 결제 실패 유예 끝나는 날과 해지 예정일
create function store_billing_state(p_store uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('grace_until', sub.grace_until, 'canceled_at', sub.canceled_at,
                            'period_end', sub.current_period_end)
    from subscriptions sub
   where sub.store_id = p_store and is_store_member(p_store)
$$;

-- ---------------------------------------------------------------------
-- 데이터 내보내기 (E-05). 대표만, 해지 후 보관 기간에도 읽는다(is_store_member는 해지 서점을 막으므로 따로 검사).
-- 한 번에 한 종류씩 돌려주고, 열 순서는 서버가 정한다. 다른 서점의 행은 섞이지 않는다(p_store 조건).
-- ---------------------------------------------------------------------
create function private.require_export_owner(p_store uuid)
returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;
  if not exists (
       select 1 from memberships m join stores s on s.id = m.store_id
        where m.store_id = p_store and m.user_id = auth.uid() and m.role = 'owner' and m.status = 'active'
          and s.status <> 'suspended' and s.purged_at is null) then
    raise exception 'OWNER_ONLY' using errcode = '42501';
  end if;
end $$;

create function export_store_dataset(p_store uuid, p_kind text)
returns setof jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform private.require_export_owner(p_store);
  if p_kind = 'books' then
    return query
      select jsonb_build_object(
        'book_code', b.book_code, 'isbn13', b.isbn13, 'variant_label', b.variant_label, 'title', b.title,
        'author', b.author, 'publisher', b.publisher, 'list_price', b.list_price, 'price', b.price,
        'avg_cost', b.avg_cost, 'last_cost', b.last_cost, 'on_hand_qty', b.on_hand_qty,
        'reserved_qty', b.reserved_qty, 'available_qty', b.available_qty, 'safety_stock', b.safety_stock,
        'supplier', sp.name, 'tags', array_to_string(b.tags, ' '), 'memo', b.memo, 'is_active', b.is_active,
        'created_at', b.created_at)
        from books b left join suppliers sp on sp.store_id = b.store_id and sp.id = b.default_supplier_id
       where b.store_id = p_store order by b.book_code;
  elsif p_kind = 'orders' then
    return query
      select jsonb_build_object(
        'order_no', o.order_no, 'status', o.status, 'channel', o.channel, 'customer', c.name, 'phone', c.phone,
        'created_at', o.created_at, 'ready_at', o.ready_at, 'completed_at', o.completed_at,
        'canceled_at', o.canceled_at, 'cancel_reason', o.cancel_reason, 'total_amount', o.total_amount,
        'memo', o.memo, 'book_code', b.book_code, 'title', b.title, 'quantity', i.quantity,
        'unit_price', i.unit_price, 'reserved_qty', i.reserved_qty)
        from orders o
        join customers c on c.store_id = o.store_id and c.id = o.customer_id
        left join order_items i on i.store_id = o.store_id and i.order_id = o.id
        left join books b on b.store_id = i.store_id and b.id = i.book_id
       where o.store_id = p_store order by o.created_at, o.order_no, b.book_code;
  elsif p_kind = 'customers' then
    return query
      select jsonb_build_object(
        'name', c.name, 'phone', c.phone, 'email', c.email, 'favorite_genres', array_to_string(c.favorite_genres, ' '),
        'memo', c.memo, 'marketing_opt_in', c.marketing_opt_in, 'total_orders', c.total_orders,
        'total_amount', c.total_amount, 'last_order_at', c.last_order_at, 'merged', c.merged_into is not null,
        'created_at', c.created_at)
        from customers c where c.store_id = p_store order by c.created_at, c.name;
  elsif p_kind = 'sales' then
    return query
      select jsonb_build_object(
        'order_no', o.order_no, 'customer', c.name, 'amount', s.amount, 'paid_amount', s.paid_amount,
        'payment_method', s.payment_method, 'sold_at', s.sold_at, 'presale', s.presale,
        'returned_qty', coalesce(r.qty, 0), 'refund_amount', coalesce(r.refund, 0))
        from sales s
        join orders o on o.store_id = s.store_id and o.id = s.order_id
        join customers c on c.store_id = o.store_id and c.id = o.customer_id
        left join lateral (select sum(quantity) as qty, sum(refund_amount) as refund
                             from returns where store_id = s.store_id and sale_id = s.id) r on true
       where s.store_id = p_store order by s.sold_at, o.order_no;
  elsif p_kind = 'receipts' then
    return query
      select jsonb_build_object(
        'received_at', r.received_at, 'supplier', sp.name, 'invoice_no', r.invoice_no, 'memo', r.memo,
        'book_code', b.book_code, 'title', b.title, 'qty', i.qty, 'unit_cost', i.unit_cost)
        from receipts r
        join suppliers sp on sp.store_id = r.store_id and sp.id = r.supplier_id
        left join receipt_items i on i.store_id = r.store_id and i.receipt_id = r.id
        left join books b on b.store_id = i.store_id and b.id = i.book_id
       where r.store_id = p_store order by r.received_at, r.created_at, b.book_code;
  elsif p_kind = 'supplier_returns' then
    return query
      select jsonb_build_object(
        'returned_at', r.returned_at, 'supplier', sp.name, 'memo', r.memo,
        'book_code', b.book_code, 'title', b.title, 'qty', i.qty, 'unit_cost', i.unit_cost)
        from supplier_returns r
        join suppliers sp on sp.store_id = r.store_id and sp.id = r.supplier_id
        left join supplier_return_items i on i.store_id = r.store_id and i.supplier_return_id = r.id
        left join books b on b.store_id = i.store_id and b.id = i.book_id
       where r.store_id = p_store order by r.returned_at, r.created_at, b.book_code;
  else
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
end $$;

create function log_store_export(p_store uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  perform private.require_export_owner(p_store);
  perform private.audit(p_store, 'store.export', 'stores', p_store, '{}');
end $$;

-- ---------------------------------------------------------------------
-- 해지 서점 삭제 (설계서 10.1). 서점 행은 지우지 않는다(슬러그 재사용 금지, 감사 로그 유지).
-- ---------------------------------------------------------------------
create function purge_closed_store(p_store uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare v stores%rowtype;
begin
  select * into v from stores where id = p_store for update;
  if not found or v.status <> 'closed' or v.purged_at is not null
     or v.closed_at is null or v.closed_at > now() - interval '90 days' then
    raise exception 'NOT_PURGEABLE';
  end if;

  delete from restock_watches       where store_id = p_store;
  delete from contents              where store_id = p_store;
  delete from supplier_return_items where store_id = p_store;
  delete from supplier_returns      where store_id = p_store;
  delete from stock_movements       where store_id = p_store;
  delete from returns               where store_id = p_store;
  delete from sales                 where store_id = p_store;
  delete from order_events          where store_id = p_store;
  delete from order_items           where store_id = p_store;
  delete from orders                where store_id = p_store;
  delete from receipt_items         where store_id = p_store;
  delete from receipts              where store_id = p_store;
  delete from books                 where store_id = p_store;
  delete from customers             where store_id = p_store;
  delete from suppliers             where store_id = p_store;
  delete from ai_usage              where store_id = p_store;
  delete from usage_counters        where store_id = p_store;
  delete from invitations           where store_id = p_store;
  delete from ownership_transfers   where store_id = p_store;
  delete from memberships           where store_id = p_store;
  delete from billing_secrets       where store_id = p_store;

  update stores set address = null, phone = null, business_hours = null, logo_url = null, purged_at = now()
   where id = p_store;
  update subscriptions set billing_customer_key = null, payment_method_label = null where store_id = p_store;
  insert into audit_logs (store_id, action, target_table, target_id) values (p_store, 'store.purge', 'stores', p_store);
end $$;

-- 삭제할 서점과 지울 로고 파일 경로
create function billing_purge_candidates()
returns table (store_id uuid, logo_path text)
language sql stable security definer set search_path = public as $$
  select id, logo_url from stores
   where status = 'closed' and purged_at is null and closed_at <= now() - interval '90 days'
$$;

-- 1년 지난 해지 서점의 감사 로그 (설계서 9장)
create function billing_purge_old_audit()
returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  delete from audit_logs a using stores s
   where a.store_id = s.id and s.status = 'closed' and s.closed_at <= now() - interval '1 year';
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------------------------------------------------------------------
-- 예약 작업 (설계서 9장): 서울 04:00
-- 1) 체험 종료 → past_due (결제 수단이 없거나, 자동 결제가 하루 넘게 처리되지 않은 서점)
-- 2) 유예 종료 → read_only
-- 3) 해지 예약의 기간이 끝나면 닫는다
-- 청구 시작 스위치가 꺼져 있으면 1)·2)는 건너뛴다.
-- ---------------------------------------------------------------------
create function private.advance_billing()
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_on boolean := (select billing_enabled from platform_settings);
  r record;
begin
  if v_on then
    for r in
      select st.id from stores st
       where st.status = 'trial' and st.plan_id <> 'pilot' and st.trial_ends_at <= now()
         and (not exists (select 1 from billing_secrets k where k.store_id = st.id)
              or st.trial_ends_at <= now() - interval '1 day')
         for update of st skip locked
    loop
      perform private.ensure_subscription(r.id);
      update stores set status = 'past_due' where id = r.id;
      update subscriptions set status = 'past_due', grace_until = coalesce(grace_until, now() + interval '14 days'),
             updated_at = now() where store_id = r.id;
      insert into audit_logs (store_id, action, target_table, target_id) values (r.id, 'billing.trial_expired', 'stores', r.id);
    end loop;

    for r in
      select st.id from stores st join subscriptions sub on sub.store_id = st.id
       where st.status = 'past_due' and sub.grace_until <= now()
         for update of st skip locked
    loop
      update stores set status = 'read_only' where id = r.id;
      insert into audit_logs (store_id, action, target_table, target_id) values (r.id, 'billing.read_only', 'stores', r.id);
    end loop;
  end if;

  for r in
    select st.id from stores st join subscriptions sub on sub.store_id = st.id
     where st.status <> 'closed' and sub.canceled_at is not null
       and (sub.current_period_end is null or sub.current_period_end <= now())
       for update of st skip locked
  loop
    perform private.close_store(r.id);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 슈퍼유저 콘솔 (A-05, F-ADM-04): 결제 상태 목록, 청구 이력, 수동 연장, 환불 기록, 청구 시작 스위치
-- ---------------------------------------------------------------------
create function admin_billing_overview()
returns table (store_id uuid, name text, slug text, store_status store_status, plan_id text, plan_name text,
               sub_status subscription_status, current_period_end timestamptz, grace_until timestamptz,
               canceled_at timestamptz, payment_method_label text, last_invoice_status invoice_status,
               last_invoice_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  perform private.require_admin();
  return query
    select s.id, s.name, s.slug::text, s.status, s.plan_id, p.name, sub.status, sub.current_period_end,
           sub.grace_until, sub.canceled_at, sub.payment_method_label, li.status, li.created_at
      from stores s
      join plans p on p.id = s.plan_id
      left join subscriptions sub on sub.store_id = s.id
      left join lateral (select i.status, i.created_at from invoices i where i.store_id = s.id
                          order by i.created_at desc limit 1) li on true
     order by case s.status when 'read_only' then 0 when 'past_due' then 1 else 2 end,
              sub.grace_until nulls last, s.name;
end $$;

create function admin_invoices(p_limit integer default 100)
returns table (id uuid, store_id uuid, store_name text, slug text, amount integer, period text,
               status invoice_status, paid_at timestamptz, created_at timestamptz, failure_code text,
               provider_payment_id text)
language plpgsql stable security definer set search_path = public as $$
begin
  perform private.require_admin();
  return query
    select i.id, i.store_id, s.name, s.slug::text, i.amount, i.period, i.status, i.paid_at, i.created_at,
           i.failure_code, i.provider_payment_id
      from invoices i join stores s on s.id = i.store_id
     order by i.created_at desc limit least(greatest(coalesce(p_limit, 100), 1), 500);
end $$;

-- 수동 연장: 유예 중이면 유예를, 읽기 전용이면 유예로 되돌려 그만큼을, 정상이면 결제 기간을 늘린다.
create function admin_extend_billing(p_store uuid, p_days integer, p_reason text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_store  stores%rowtype := private.admin_lock_store(p_store);
  v_reason text := private.require_reason(p_reason);
  v_sub    subscriptions;
begin
  if p_days is null or p_days not between 1 and 90 then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  if v_store.status not in ('active','past_due','read_only') then
    raise exception 'NOT_BILLING';
  end if;
  v_sub := private.ensure_subscription(p_store);
  if v_store.status = 'active' then
    update subscriptions set current_period_end = greatest(coalesce(current_period_end, now()), now()) + make_interval(days => p_days),
           updated_at = now() where store_id = p_store;
  else
    update subscriptions
       set status = 'past_due', updated_at = now(),
           grace_until = case when v_store.status = 'read_only' then now() + make_interval(days => p_days)
                              else greatest(coalesce(grace_until, now()), now()) + make_interval(days => p_days) end
     where store_id = p_store;
    update stores set status = 'past_due' where id = p_store;
  end if;
  perform private.audit(p_store, 'platform.billing_extend', 'subscriptions', v_sub.id,
                        jsonb_build_object('reason', v_reason, 'days', p_days, 'status', v_store.status));
end $$;

-- 환불 기록: 실제 환불은 결제사 화면에서 하고, 여기에는 기록만 남긴다.
create function admin_record_refund(p_invoice uuid, p_reason text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_reason text;
  v_inv    invoices;
begin
  perform private.require_admin();
  v_reason := private.require_reason(p_reason);
  select * into v_inv from invoices where id = p_invoice for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  if v_inv.status <> 'paid' then
    raise exception 'NOT_PAID';
  end if;
  update invoices set status = 'refunded', refunded_at = now() where id = p_invoice;
  perform private.audit(v_inv.store_id, 'platform.refund_record', 'invoices', p_invoice,
                        jsonb_build_object('reason', v_reason, 'amount', v_inv.amount));
end $$;

-- 청구 시작 스위치: 공개 요금제에 가격이 모두 있어야 켤 수 있다(Q-04)
create function admin_set_billing_enabled(p_enabled boolean)
returns void
language plpgsql security definer set search_path = public as $$
begin
  perform private.require_admin();
  if p_enabled is null then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  if p_enabled and exists (select 1 from plans where is_public and monthly_price <= 0) then
    raise exception 'PRICE_UNSET';
  end if;
  update platform_settings set billing_enabled = p_enabled, updated_at = now() where id;
  perform private.audit(null, 'platform.billing_enabled', 'platform_settings', null,
                        jsonb_build_object('enabled', p_enabled));
end $$;

-- ---------------------------------------------------------------------
-- 권한
-- ---------------------------------------------------------------------
revoke execute on function private.ensure_subscription(uuid), private.owner_store(uuid), private.close_store(uuid),
  private.require_export_owner(uuid), private.advance_billing() from public;

-- 서버(service_role)만: 결제사 응답·빌링키를 다루는 함수
revoke execute on function billing_record_payment(text, text, integer, text, text, timestamptz),
  billing_charge_candidates(), billing_mark_attempt(uuid), billing_context(uuid),
  billing_save_payment_method(uuid, text, text, text, uuid), billing_log_error(text),
  purge_closed_store(uuid), billing_purge_candidates(), billing_purge_old_audit()
  from public, anon, authenticated;
grant execute on function billing_record_payment(text, text, integer, text, text, timestamptz),
  billing_charge_candidates(), billing_mark_attempt(uuid), billing_context(uuid),
  billing_save_payment_method(uuid, text, text, text, uuid), billing_log_error(text),
  purge_closed_store(uuid), billing_purge_candidates(), billing_purge_old_audit()
  to service_role;

-- 대표·멤버·슈퍼유저(함수 안에서 권한 검사)
revoke execute on function change_plan(uuid, text), cancel_subscription(uuid), resume_subscription(uuid),
  store_billing_state(uuid), export_store_dataset(uuid, text), log_store_export(uuid),
  admin_billing_overview(), admin_invoices(integer), admin_extend_billing(uuid, integer, text),
  admin_record_refund(uuid, text), admin_set_billing_enabled(boolean)
  from public, anon;
grant execute on function change_plan(uuid, text), cancel_subscription(uuid), resume_subscription(uuid),
  store_billing_state(uuid), export_store_dataset(uuid, text), log_store_export(uuid),
  admin_billing_overview(), admin_invoices(integer), admin_extend_billing(uuid, integer, text),
  admin_record_refund(uuid, text), admin_set_billing_enabled(boolean)
  to authenticated, service_role;

-- 서울 04:00 (UTC 19:00). 서울 03:00의 만료 작업과 02:00(UTC 17:00)의 정기 결제 다음에 돈다.
select cron.schedule('b-order-advance-billing', '0 19 * * *', 'select private.advance_billing()');

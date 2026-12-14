-- 다른 테스트가 함께 쓰는 도우미. 파일 이름이 000이라 가장 먼저 실행된다.
-- 로컬 테스트 DB 전용(tests 스키마가 남는다). seed.sql이 적용돼 있어야 한다.
create extension if not exists pgtap with schema extensions;
create schema if not exists tests;
grant usage on schema tests to anon, authenticated, service_role;

-- 이 트랜잭션 동안 해당 계정으로 로그인한 상태가 된다. 다시 로그인하기 전에 tests.logout().
create or replace function tests.login_as(p_email text) returns void
language plpgsql as $$
declare v_id uuid;
begin
  select id into strict v_id from auth.users where email = p_email;
  perform set_config('request.jwt.claims',
                     json_build_object('sub', v_id, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

create or replace function tests.logout() returns void
language plpgsql as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

-- store_id 열이 있는 public 테이블·뷰 (목록을 하드코딩하지 않기 위한 함수)
create or replace function tests.store_relations() returns setof text
language sql stable as $$
  select c.relname::text
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
  join pg_catalog.pg_attribute a on a.attrelid = c.oid and a.attname = 'store_id' and not a.attisdropped
  where c.relkind in ('r','p','v','m')
  order by 1;
$$;

-- 호출한 역할의 권한(RLS)으로 센다
create or replace function tests.count_rows(p_rel text, p_store uuid) returns bigint
language plpgsql as $$
declare n bigint;
begin
  execute format('select count(*) from public.%I where store_id = $1', p_rel) into n using p_store;
  return n;
end $$;

-- 시드에 없는 서점 테이블에 한 행 이상씩 넣는다. 테스트 트랜잭션 안에서 postgres로 호출(rollback됨).
-- store_id가 있는 테이블을 새로 만들면 여기에도 행을 추가한다(안 하면 isolation 테스트가 실패한다).
create or replace function tests.fill_store(p_store uuid) returns void
language plpgsql as $$
declare
  v_owner uuid; v_staff uuid; v_book uuid; v_supplier uuid; v_customer uuid;
  v_receipt uuid; v_order uuid; v_sale uuid; v_move uuid; v_return_slip uuid; v_po uuid;
begin
  select user_id into strict v_owner from public.memberships where store_id = p_store and role = 'owner' and status = 'active';
  select user_id into strict v_staff from public.memberships where store_id = p_store and role = 'staff' and status = 'active' limit 1;
  select id into strict v_book     from public.books     where store_id = p_store and book_code = 'OB-B000001';
  select id into strict v_supplier from public.suppliers where store_id = p_store and name = '한빛총판';
  select id into strict v_customer from public.customers where store_id = p_store order by phone_normalized limit 1;

  insert into public.invitations (store_id, email, token_hash, expires_at, invited_by)
  values (p_store, 'invitee@b-order.test', 'hash-' || p_store, now() + interval '7 days', v_owner);
  insert into public.ownership_transfers (store_id, from_user_id, to_user_id, status, expires_at)
  values (p_store, v_owner, v_staff, 'declined', now() + interval '7 days');
  insert into public.subscriptions (store_id, plan_id) values (p_store, 'basic');
  insert into public.invoices (store_id, amount, period) values (p_store, 0, '2026-12');
  insert into public.store_business_info (store_id, business_no, business_name, representative_name)
  values (p_store, '1234567891', '테스트 상호', '테스트 대표') on conflict (store_id) do nothing;
  insert into public.billing_secrets (store_id, billing_key) values (p_store, 'test-billing-key-' || p_store)
  on conflict (store_id) do nothing;
  insert into public.usage_counters (store_id, month) values (p_store, '2026-12')
  on conflict do nothing; -- 로컬에서 앱을 쓰면 이번 달 행이 이미 있다

  insert into public.receipts (store_id, supplier_id, actor_id)
  values (p_store, v_supplier, v_owner) returning id into v_receipt;
  insert into public.receipt_items (store_id, receipt_id, book_id, qty) values (p_store, v_receipt, v_book, 3);
  insert into public.stock_lots (store_id, book_id, purchase_rate, qty) values (p_store, v_book, 65, 3);

  insert into public.orders (store_id, order_no, customer_id, channel, idempotency_key, created_by)
  values (p_store, 'OB-261203-001', v_customer, 'visit', gen_random_uuid(), v_owner) returning id into v_order;
  insert into public.order_items (store_id, order_id, book_id, quantity, unit_price)
  values (p_store, v_order, v_book, 1, 13500);
  insert into public.order_events (store_id, order_id, to_status, actor_id)
  values (p_store, v_order, 'received', v_owner);
  insert into public.sales (store_id, order_id, amount, payment_method, actor_id)
  values (p_store, v_order, 13500, 'card', v_owner) returning id into v_sale;
  insert into public.returns (store_id, sale_id, book_id, quantity, reason, actor_id)
  values (p_store, v_sale, v_book, 1, '테스트', v_owner);

  -- 매입처 반품 조정 2건: 하나는 전표에 연결, 하나는 대기(v_pending_supplier_returns)
  insert into public.stock_movements (store_id, book_id, type, affects, qty_delta, on_hand_after, adjust_reason, supplier_id, actor_id)
  values (p_store, v_book, 'adjust', 'on_hand', -1, 2, 'supplier_return', v_supplier, v_owner) returning id into v_move;
  insert into public.stock_movements (store_id, book_id, type, affects, qty_delta, on_hand_after, adjust_reason, supplier_id, actor_id)
  values (p_store, v_book, 'adjust', 'on_hand', -1, 1, 'supplier_return', v_supplier, v_owner);
  insert into public.supplier_returns (store_id, supplier_id, actor_id)
  values (p_store, v_supplier, v_owner) returning id into v_return_slip;
  insert into public.supplier_return_items (store_id, supplier_return_id, book_id, adjust_movement_id, qty)
  values (p_store, v_return_slip, v_book, v_move, 1);

  insert into public.purchase_orders (store_id, po_no, supplier_id, created_by, idempotency_key)
  values (p_store, 'OB-PO-261203-001', v_supplier, v_owner, gen_random_uuid()) returning id into v_po;
  insert into public.purchase_order_items (store_id, po_id, book_id, line_no, qty)
  values (p_store, v_po, v_book, 1, 1);

  insert into public.restock_watches (store_id, book_id, customer_id) values (p_store, v_book, v_customer);
  insert into public.contents (store_id, book_id, channel, body, author_id)
  values (p_store, v_book, 'instagram', '테스트 콘텐츠', v_owner);
  insert into public.ai_usage (store_id, user_id, is_public, kind) values (p_store, v_owner, false, 'search');
  insert into public.audit_logs (store_id, actor_id, action) values (p_store, v_owner, 'test');
end $$;

begin;
set local search_path = public, extensions;
select plan(1);
select has_function('tests', 'fill_store', array['uuid'], '테스트 도우미가 준비됐다');
select * from finish();
rollback;

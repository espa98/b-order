-- 7단계: 주문·고객 화면에 필요한 함수 (고객 저장, 발주 정보, 담당자, 입고 안내 대상, 주문 검색)

-- F-ORD-03 품목별 발주 정보의 "메모"
alter table order_items add column purchase_memo text check (char_length(purchase_memo) <= 500);

-- ---------------------------------------------------------------------
-- 고객 등록·수정 (F-CUST-01). 연락처는 숫자만 저장해 중복을 검사한다.
-- ---------------------------------------------------------------------
create function save_customer(p_store uuid, p_data jsonb, p_customer uuid default null)
returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_name   text := private.clean(p_data->>'name');
  v_phone  text := private.clean(p_data->>'phone');
  v_digits text := regexp_replace(coalesce(p_data->>'phone', ''), '\D', '', 'g');
  v_opt_in boolean := coalesce((p_data->>'marketing_opt_in')::boolean, false);
  v_old    customers%rowtype;
  v_dup    customers%rowtype;
  v_id     uuid;
begin
  perform private.require_writer(p_store);
  if v_name is null or char_length(v_name) > 50 or char_length(v_digits) not between 8 and 12
     or char_length(v_phone) > 20 or char_length(coalesce(p_data->>'memo', '')) > 1000 then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  if p_customer is not null then
    select * into v_old from customers where id = p_customer and store_id = p_store for update;
    if not found then raise exception 'NOT_FOUND'; end if;
    if v_old.merged_into is not null then raise exception 'ALREADY_MERGED'; end if;
  end if;

  select * into v_dup from customers
   where store_id = p_store and phone_normalized = v_digits and merged_into is null
     and id is distinct from p_customer;
  if found then
    raise exception 'DUPLICATE_PHONE' using detail = jsonb_build_object('id', v_dup.id, 'name', v_dup.name)::text;
  end if;

  begin
    if p_customer is null then
      insert into customers (store_id, name, phone, phone_normalized, email, favorite_genres, memo,
                             marketing_opt_in, marketing_opt_in_at)
      values (p_store, v_name, v_phone, v_digits, private.clean(p_data->>'email'),
              private.json_tags(p_data->'favorite_genres'), private.clean(p_data->>'memo'),
              v_opt_in, case when v_opt_in then now() end)
      returning id into v_id;
    else
      update customers set
        name = v_name, phone = v_phone, phone_normalized = v_digits, email = private.clean(p_data->>'email'),
        favorite_genres = private.json_tags(p_data->'favorite_genres'), memo = private.clean(p_data->>'memo'),
        marketing_opt_in = v_opt_in,
        -- 동의한 시각은 새로 동의할 때만 바뀐다
        marketing_opt_in_at = case when not v_opt_in then null
                                   when marketing_opt_in then marketing_opt_in_at else now() end
      where id = p_customer
      returning id into v_id;
    end if;
  exception when unique_violation then
    raise exception 'DUPLICATE_PHONE';
  end;

  -- 감사 이력에는 개인정보를 남기지 않는다
  perform private.audit(p_store, case when p_customer is null then 'customer.create' else 'customer.update' end,
                        'customers', v_id, '{}');
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- 품목별 발주 정보 (F-ORD-03): 입고대기 주문에만
-- ---------------------------------------------------------------------
create function set_order_item_purchase(
  p_item uuid, p_supplier uuid default null, p_ordered_at date default null,
  p_expected_at date default null, p_memo text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_item  order_items%rowtype;
  v_order orders%rowtype;
begin
  select * into v_item from order_items where id = p_item;
  perform private.require_writer(v_item.store_id);
  select * into v_order from orders where id = v_item.order_id for update;
  if v_order.status <> 'awaiting_stock' then
    raise exception 'INVALID_TRANSITION';
  end if;
  if char_length(coalesce(p_memo, '')) > 500 then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  if p_supplier is not null then
    perform private.require_supplier(v_item.store_id, p_supplier);
  end if;

  update order_items set supplier_id = p_supplier, purchase_ordered_at = p_ordered_at,
                         expected_at = p_expected_at, purchase_memo = private.clean(p_memo)
   where id = p_item;
  insert into order_events (store_id, order_id, from_status, to_status, note, actor_id)
  select v_item.store_id, v_order.id, v_order.status, v_order.status, '발주 정보 입력: ' || b.book_code || ' ' || b.title, auth.uid()
    from books b where b.id = v_item.book_id;
  perform private.audit(v_item.store_id, 'order.purchase', 'order_items', p_item, jsonb_build_object(
    'supplier_id', p_supplier, 'ordered_at', p_ordered_at, 'expected_at', p_expected_at));
end $$;

-- 담당자 변경 (O-03)
create function set_order_assignee(p_order uuid, p_assignee uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_order orders%rowtype;
  v_name  text;
begin
  select * into v_order from orders where id = p_order;
  perform private.require_writer(v_order.store_id);
  select * into v_order from orders where id = p_order for update;
  select p.display_name into v_name from memberships m join profiles p on p.id = m.user_id
   where m.store_id = v_order.store_id and m.user_id = p_assignee and m.status = 'active';
  if v_name is null then
    raise exception 'ASSIGNEE_NOT_FOUND';
  end if;
  if v_order.assignee_id is not distinct from p_assignee then
    return;
  end if;

  update orders set assignee_id = p_assignee where id = p_order;
  insert into order_events (store_id, order_id, from_status, to_status, note, actor_id)
  values (v_order.store_id, p_order, v_order.status, v_order.status, '담당자 변경: ' || v_name, auth.uid());
  perform private.audit(v_order.store_id, 'order.assignee', 'orders', p_order,
                        jsonb_build_object('assignee_id', jsonb_build_object('old', v_order.assignee_id, 'new', p_assignee)));
end $$;

-- ---------------------------------------------------------------------
-- 입고 안내 대상 (F-CUST-05)
-- ---------------------------------------------------------------------
create function add_restock_watch(p_book uuid, p_customer uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_store uuid;
  v_id    uuid;
begin
  select store_id into v_store from books where id = p_book;
  perform private.require_writer(v_store);
  if not exists (select 1 from customers where id = p_customer and store_id = v_store and merged_into is null) then
    raise exception 'CUSTOMER_NOT_FOUND';
  end if;
  begin
    insert into restock_watches (store_id, book_id, customer_id) values (v_store, p_book, p_customer)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'ALREADY_WATCHING';
  end;
  perform private.audit(v_store, 'restock_watch.add', 'restock_watches', v_id, '{}');
  return v_id;
end $$;

create function mark_watch_notified(p_watch uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare v_store uuid;
begin
  select store_id into v_store from restock_watches where id = p_watch;
  perform private.require_writer(v_store);
  update restock_watches set notified_at = now() where id = p_watch and notified_at is null;
  perform private.audit(v_store, 'restock_watch.notified', 'restock_watches', p_watch, '{}');
end $$;

-- ---------------------------------------------------------------------
-- 주문 목록 검색 (F-ORD-02). 호출자 권한(RLS)으로 돈다.
-- 검색어: 주문번호, 고객 이름, 연락처 뒤 4자리, 도서명, 도서 코드
-- ---------------------------------------------------------------------
create function search_orders(p_store uuid, p_query text default '')
returns setof orders
language sql stable as $$
  with q as (
    select btrim(coalesce(p_query, '')) as text,
           '%' || replace(replace(replace(btrim(coalesce(p_query, '')), '\', '\\'), '%', '\%'), '_', '\_') || '%' as pattern
  )
  select o.* from orders o, q
   where o.store_id = p_store
     and (q.text = ''
       or o.order_no ilike q.pattern
       or exists (select 1 from customers c where c.id = o.customer_id
                   and (c.name ilike q.pattern or (q.text ~ '^\d{4}$' and c.phone_normalized like '%' || q.text)))
       or exists (select 1 from order_items i join books b on b.id = i.book_id
                   where i.order_id = o.id and (b.title ilike q.pattern or b.book_code ilike q.pattern)));
$$;

-- 보관 초과 계산 필드 (v_order_overview와 같은 식)
create function is_overdue(o orders) returns boolean
language sql stable as $$
  select coalesce(o.status = 'ready'
    and o.ready_at + make_interval(days => (select pickup_hold_days from stores where id = o.store_id)) < now(), false);
$$;

revoke execute on function
  save_customer(uuid, jsonb, uuid), set_order_item_purchase(uuid, uuid, date, date, text), set_order_assignee(uuid, uuid),
  add_restock_watch(uuid, uuid), mark_watch_notified(uuid), search_orders(uuid, text), is_overdue(orders)
from public, anon;
grant execute on function
  save_customer(uuid, jsonb, uuid), set_order_item_purchase(uuid, uuid, date, date, text), set_order_assignee(uuid, uuid),
  add_restock_watch(uuid, uuid), mark_watch_notified(uuid), search_orders(uuid, text), is_overdue(orders)
to authenticated, service_role;

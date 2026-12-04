-- 6단계: 주문·판매 쓰기 함수 (설계서 8장, 8.1 전이표)
-- 잠금 순서: (주문 등록만 서점 행) → 주문 행 → 도서 행(id 순) → 고객 행. 순서를 지켜 교착을 막는다.
-- 서점 행은 FOR NO KEY UPDATE: 다른 트랜잭션의 외래 키 확인(KEY SHARE)을 막지 않는다.
-- 오류는 코드로 던진다. 화면 문구는 lib/errors.ts.

-- C-04: 반품을 두 번 눌러도 재입고가 두 번 되지 않게 한다 (한 요청이 품목 수만큼 행을 만들어 unique는 아니다)
alter table returns add column idempotency_key uuid;
create index returns_idem_idx on returns(store_id, idempotency_key) where idempotency_key is not null;

-- ---------------------------------------------------------------------
-- 도우미
-- ---------------------------------------------------------------------
create function private.require_member(p_store uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;
  if p_store is null or not is_store_member(p_store) then
    raise exception 'NOT_FOUND' using errcode = '42501';
  end if;
end $$;

create function private.require_owner(p_store uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  perform private.require_writer(p_store);
  if not is_store_member(p_store, array['owner']) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
end $$;

create function private.lock_order_books(p_order uuid)
returns void
language sql security definer set search_path = public as $$
  select 1 from books where id in (select book_id from order_items where order_id = p_order) order by id for update;
$$;

-- 상태를 바꾸고 처리 이력을 남긴다. 전이 검사는 부르는 쪽 책임이 아니라 여기서 한 번 더 한다.
create function private.move_order(p_order uuid, p_to order_status, p_note text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare v_order orders%rowtype;
begin
  select * into v_order from orders where id = p_order;
  if not private.order_transition_allowed(v_order.status, p_to) then
    raise exception 'INVALID_TRANSITION';
  end if;
  update orders set
    status       = p_to,
    ready_at     = case when p_to = 'ready' then now() else ready_at end,
    completed_at = case when p_to = 'completed' then now() else completed_at end,
    canceled_at  = case when p_to = 'canceled' then now() else canceled_at end,
    returned_at  = case when p_to = 'returned' then now() else returned_at end
  where id = p_order;
  insert into order_events (store_id, order_id, from_status, to_status, note, actor_id)
  values (v_order.store_id, p_order, v_order.status, p_to, p_note, auth.uid());
end $$;

create function private.fully_reserved(p_order uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from order_items where order_id = p_order and reserved_qty < quantity);
$$;

-- 가용이 양수인 만큼만 예약한다. 부르기 전에 도서 행을 잠근다. 예약한 권수를 돌려준다.
create function private.reserve_items(p_order uuid, p_item_ids uuid[] default null)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_item  order_items%rowtype;
  v_book  books%rowtype;
  v_n     integer;
  v_total integer := 0;
begin
  for v_item in
    select * from order_items
     where order_id = p_order and reserved_qty < quantity and (p_item_ids is null or id = any(p_item_ids))
     order by book_id, id
  loop
    select * into v_book from books where id = v_item.book_id;
    v_n := least(v_item.quantity - v_item.reserved_qty, greatest(v_book.on_hand_qty - v_book.reserved_qty, 0));
    continue when v_n = 0;

    update books set reserved_qty = reserved_qty + v_n where id = v_book.id;
    update order_items set reserved_qty = reserved_qty + v_n where id = v_item.id;
    insert into stock_movements (store_id, book_id, type, affects, qty_delta, on_hand_after, order_id, actor_id)
    values (v_item.store_id, v_book.id, 'reserve', 'reserved', v_n, v_book.on_hand_qty, p_order, auth.uid());
    v_total := v_total + v_n;
  end loop;
  return v_total;
end $$;

-- 주문의 예약을 모두 푼다. 부르기 전에 도서 행을 잠근다.
create function private.release_items(p_order uuid)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_item    order_items%rowtype;
  v_on_hand integer;
  v_total   integer := 0;
begin
  for v_item in select * from order_items where order_id = p_order and reserved_qty > 0 order by book_id, id loop
    update books set reserved_qty = reserved_qty - v_item.reserved_qty where id = v_item.book_id
    returning on_hand_qty into v_on_hand;
    update order_items set reserved_qty = 0 where id = v_item.id;
    insert into stock_movements (store_id, book_id, type, affects, qty_delta, on_hand_after, order_id, actor_id)
    values (v_item.store_id, v_item.book_id, 'release', 'reserved', -v_item.reserved_qty, v_on_hand, p_order, auth.uid());
    v_total := v_total + v_item.reserved_qty;
  end loop;
  return v_total;
end $$;

-- ---------------------------------------------------------------------
-- 주문 등록 (F-ORD-01). p_items: [{book_id, quantity, unit_price?}]
-- ---------------------------------------------------------------------
create function create_order(
  p_store uuid, p_customer uuid, p_items jsonb, p_channel order_channel, p_idem_key uuid,
  p_memo text default null, p_assignee uuid default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_order    orders%rowtype;
  v_store    stores%rowtype;
  v_today    date := private.seoul_today();
  v_seq      integer;
  v_assignee uuid := coalesce(p_assignee, auth.uid());
  v_memo     text := private.clean(p_memo);
  v_book_ids uuid[];
begin
  perform private.require_writer(p_store);
  if p_idem_key is null or p_channel is null or char_length(coalesce(v_memo, '')) > 500
     or jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 100 then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;

  -- 같은 키의 동시 요청은 차례로 처리하고, 이미 있으면 그 주문을 돌려준다
  perform pg_advisory_xact_lock(hashtextextended(p_idem_key::text, 0));
  select * into v_order from orders where store_id = p_store and idempotency_key = p_idem_key;
  if found then
    return jsonb_build_object('order_id', v_order.id, 'order_no', v_order.order_no, 'status', v_order.status, 'created', false);
  end if;

  if jsonb_array_length(p_items) = 0 then
    raise exception 'NO_ITEMS';
  end if;
  if exists (select 1 from jsonb_to_recordset(p_items) as x(book_id uuid, quantity integer, unit_price integer)
             where x.book_id is null or x.quantity is null or x.quantity not between 1 and 99 or x.unit_price < 0) then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  if not exists (select 1 from customers where id = p_customer and store_id = p_store and merged_into is null) then
    raise exception 'CUSTOMER_NOT_FOUND';
  end if;
  if not exists (select 1 from memberships where store_id = p_store and user_id = v_assignee and status = 'active') then
    raise exception 'ASSIGNEE_NOT_FOUND';
  end if;

  -- 서점 행 잠금: 날짜별 주문번호
  select * into v_store from stores where id = p_store for no key update;
  v_seq := case when v_store.order_seq_date = v_today then v_store.order_seq + 1 else 1 end;
  update stores set order_seq_date = v_today, order_seq = v_seq where id = p_store;

  select array_agg(distinct x.book_id) into v_book_ids from jsonb_to_recordset(p_items) as x(book_id uuid);
  perform 1 from books where store_id = p_store and id = any(v_book_ids) order by id for update;
  if (select count(*) from books where store_id = p_store and id = any(v_book_ids)) <> cardinality(v_book_ids) then
    raise exception 'NOT_FOUND';
  end if;
  if exists (select 1 from books where id = any(v_book_ids) and not is_active) then
    raise exception 'BOOK_INACTIVE';
  end if;

  insert into orders (store_id, order_no, customer_id, channel, assignee_id, total_amount, memo, idempotency_key, created_by)
  select p_store,
         v_store.order_prefix || '-' || to_char(v_today, 'YYMMDD') || '-'
           || case when v_seq < 1000 then lpad(v_seq::text, 3, '0') else v_seq::text end,
         p_customer, p_channel, v_assignee,
         sum(x.quantity * coalesce(x.unit_price, b.price)), v_memo, p_idem_key, auth.uid()
    from jsonb_to_recordset(p_items) as x(book_id uuid, quantity integer, unit_price integer)
    join books b on b.id = x.book_id
  returning * into v_order;

  insert into order_items (store_id, order_id, book_id, quantity, unit_price)
  select p_store, v_order.id, x.book_id, x.quantity, coalesce(x.unit_price, b.price)
    from jsonb_to_recordset(p_items) as x(book_id uuid, quantity integer, unit_price integer)
    join books b on b.id = x.book_id;

  insert into order_events (store_id, order_id, to_status, actor_id)
  values (p_store, v_order.id, 'received', auth.uid());

  perform private.reserve_items(v_order.id);
  perform private.move_order(v_order.id,
    case when private.fully_reserved(v_order.id) then 'confirmed' else 'awaiting_stock' end::order_status);

  insert into usage_counters (store_id, month, order_count)
  values (p_store, to_char(v_today, 'YYYY-MM'), 1)
  on conflict (store_id, month) do update set order_count = usage_counters.order_count + 1;

  perform private.audit(p_store, 'order.create', 'orders', v_order.id,
                        jsonb_build_object('order_no', v_order.order_no, 'total_amount', v_order.total_amount));
  select * into v_order from orders where id = v_order.id;
  return jsonb_build_object('order_id', v_order.id, 'order_no', v_order.order_no, 'status', v_order.status, 'created', true);
end $$;

-- ---------------------------------------------------------------------
-- 재고 예약 시도 (F-ORD-04). p_items = 예약할 order_items id (null이면 전체)
-- ---------------------------------------------------------------------
create function reserve_for_order(p_order uuid, p_items uuid[] default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_order    orders%rowtype;
  v_reserved integer;
begin
  select * into v_order from orders where id = p_order;
  perform private.require_writer(v_order.store_id);
  select * into v_order from orders where id = p_order for update;
  if v_order.status not in ('received', 'awaiting_stock') then
    raise exception 'INVALID_TRANSITION';
  end if;

  perform private.lock_order_books(p_order);
  v_reserved := private.reserve_items(p_order, p_items);
  if private.fully_reserved(p_order) then
    perform private.move_order(p_order, 'confirmed');
  end if;
  if v_reserved > 0 then
    perform private.audit(v_order.store_id, 'order.reserve', 'orders', p_order, jsonb_build_object('reserved', v_reserved));
  end if;

  return jsonb_build_object(
    'reserved', v_reserved,
    'shortage', (select coalesce(sum(quantity - reserved_qty), 0) from order_items where order_id = p_order),
    'status', (select status from orders where id = p_order));
end $$;

-- ---------------------------------------------------------------------
-- 상태 변경 (F-ORD-03). 완료·취소·반품은 재고가 함께 움직이므로 전용 함수만 쓴다.
-- ---------------------------------------------------------------------
create function set_order_status(p_order uuid, p_to order_status, p_note text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare v_order orders%rowtype;
begin
  select * into v_order from orders where id = p_order;
  perform private.require_writer(v_order.store_id);
  select * into v_order from orders where id = p_order for update;

  if p_to is null or p_to not in ('confirmed', 'awaiting_stock', 'ready')
     or not private.order_transition_allowed(v_order.status, p_to) then
    raise exception 'INVALID_TRANSITION';
  end if;
  -- 확인·수령가능은 전량 예약된 주문만 (F-ORD-05)
  if p_to in ('confirmed', 'ready') and not private.fully_reserved(p_order) then
    raise exception 'NOT_FULLY_RESERVED';
  end if;

  perform private.move_order(p_order, p_to, private.clean(p_note));
  perform private.audit(v_order.store_id, 'order.status', 'orders', p_order,
                        jsonb_build_object('status', jsonb_build_object('old', v_order.status, 'new', p_to)));
end $$;

-- ---------------------------------------------------------------------
-- 완료(인도·판매) (F-ORD-06, BR-08, BR-11)
-- ---------------------------------------------------------------------
create function complete_order(
  p_order uuid, p_payment_method payment_method, p_paid_amount integer default null, p_allow_negative boolean default false)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_order    orders%rowtype;
  v_sale     sales%rowtype;
  v_item     order_items%rowtype;
  v_on_hand  integer;
  v_shortage jsonb;
begin
  select * into v_order from orders where id = p_order;
  perform private.require_member(v_order.store_id);
  select * into v_order from orders where id = p_order for update;

  -- 두 번 눌러도 판매는 1건
  select * into v_sale from sales where order_id = p_order;
  if found then
    return jsonb_build_object('sale_id', v_sale.id, 'amount', v_sale.amount, 'presale', v_sale.presale, 'created', false);
  end if;

  -- 읽기 전용 서점은 수령가능 주문의 인도만 (BR-08)
  if not store_is_writable(v_order.store_id)
     and not (v_order.status = 'ready'
              and exists (select 1 from stores where id = v_order.store_id and status = 'read_only')) then
    raise exception 'STORE_READ_ONLY' using errcode = '42501';
  end if;
  if not private.order_transition_allowed(v_order.status, 'completed') then
    raise exception 'INVALID_TRANSITION';
  end if;
  if p_payment_method is null or p_paid_amount < 0 then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;

  perform private.lock_order_books(p_order);

  -- 보유가 모자란 도서(같은 도서의 여러 품목은 합쳐서 본다)
  select jsonb_agg(jsonb_build_object('book_id', b.id, 'book_code', b.book_code, 'title', b.title,
                                      'on_hand', b.on_hand_qty, 'after', b.on_hand_qty - n.qty) order by b.book_code)
    into v_shortage
    from (select book_id, sum(quantity) as qty from order_items where order_id = p_order group by book_id) n
    join books b on b.id = n.book_id
   where b.on_hand_qty < n.qty;
  if v_shortage is not null and p_allow_negative is not true then
    raise exception 'NEEDS_PRESALE_CONFIRM' using detail = v_shortage::text;
  end if;

  perform private.release_items(p_order);
  for v_item in select * from order_items where order_id = p_order order by book_id, id loop
    update books set
      on_hand_qty = on_hand_qty - v_item.quantity,
      negative_since = case when on_hand_qty - v_item.quantity < 0 then coalesce(negative_since, now()) end
    where id = v_item.book_id
    returning on_hand_qty into v_on_hand;
    insert into stock_movements (store_id, book_id, type, affects, qty_delta, on_hand_after, order_id, actor_id)
    values (v_item.store_id, v_item.book_id, 'sale', 'on_hand', -v_item.quantity, v_on_hand, p_order, auth.uid());
  end loop;

  insert into sales (store_id, order_id, amount, paid_amount, payment_method, presale, actor_id)
  values (v_order.store_id, p_order, v_order.total_amount, coalesce(p_paid_amount, v_order.total_amount),
          p_payment_method, v_shortage is not null, auth.uid())
  returning * into v_sale;

  perform private.move_order(p_order, 'completed');
  update customers set total_orders = total_orders + 1, total_amount = total_amount + v_sale.amount, last_order_at = now()
   where id = v_order.customer_id;

  perform private.audit(v_order.store_id, 'order.complete', 'orders', p_order, jsonb_build_object(
    'sale_id', v_sale.id, 'amount', v_sale.amount, 'paid_amount', v_sale.paid_amount, 'presale', v_sale.presale));
  return jsonb_build_object('sale_id', v_sale.id, 'amount', v_sale.amount, 'presale', v_sale.presale, 'created', true);
end $$;

-- ---------------------------------------------------------------------
-- 취소 (F-ORD-07)
-- ---------------------------------------------------------------------
create function cancel_order(p_order uuid, p_reason text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_order    orders%rowtype;
  v_reason   text := private.clean(p_reason);
  v_released integer;
begin
  select * into v_order from orders where id = p_order;
  perform private.require_writer(v_order.store_id);
  select * into v_order from orders where id = p_order for update;

  if v_order.status in ('completed', 'returned') then
    raise exception 'ORDER_COMPLETED';
  end if;
  if not private.order_transition_allowed(v_order.status, 'canceled') then
    raise exception 'INVALID_TRANSITION';
  end if;
  if v_reason is null or char_length(v_reason) > 500 then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;

  perform private.lock_order_books(p_order);
  v_released := private.release_items(p_order);
  update orders set cancel_reason = v_reason where id = p_order;
  perform private.move_order(p_order, 'canceled', v_reason);
  perform private.audit(v_order.store_id, 'order.cancel', 'orders', p_order,
                        jsonb_build_object('reason', v_reason, 'released', v_released));
  return jsonb_build_object('released', v_released);
end $$;

-- ---------------------------------------------------------------------
-- 판매 반품 (F-ORD-08, 대표). p_items: [{book_id, quantity, restock_qty}]
-- 환불 금액은 요청 전체에 하나: 첫 품목 행에 적고 나머지는 0 (합계가 환불액).
-- ---------------------------------------------------------------------
create function return_sale(p_sale uuid, p_items jsonb, p_refund_amount integer, p_reason text, p_idem_key uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_sale    sales%rowtype;
  v_order   orders%rowtype;
  v_reason  text := private.clean(p_reason);
  v_item    record;
  v_return  uuid;
  v_on_hand integer;
  v_refund  integer := p_refund_amount;
  v_full    boolean;
begin
  select * into v_sale from sales where id = p_sale;
  perform private.require_owner(v_sale.store_id);
  if p_idem_key is null or v_reason is null or p_refund_amount is null or p_refund_amount < 0
     or jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 100
     or exists (select 1 from jsonb_to_recordset(p_items) as x(book_id uuid, quantity integer, restock_qty integer)
                where x.book_id is null or x.quantity is null or x.quantity <= 0
                   or coalesce(x.restock_qty, 0) not between 0 and x.quantity) then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;

  select * into v_order from orders where id = v_sale.order_id for update;
  if exists (select 1 from returns where store_id = v_sale.store_id and idempotency_key = p_idem_key) then
    return jsonb_build_object('status', v_order.status, 'created', false);
  end if;
  if v_order.status <> 'completed' then
    raise exception 'INVALID_TRANSITION';
  end if;

  -- 반품 수량 ≤ 판매 수량 − 이미 반품한 수량
  if exists (
    select 1
      from (select x.book_id, sum(x.quantity) as qty
              from jsonb_to_recordset(p_items) as x(book_id uuid, quantity integer) group by x.book_id) req
     where req.qty > coalesce((select sum(i.quantity) from order_items i where i.order_id = v_order.id and i.book_id = req.book_id), 0)
                   - coalesce((select sum(r.quantity) from returns r where r.sale_id = p_sale and r.book_id = req.book_id), 0)) then
    raise exception 'RETURN_QTY_EXCEEDED';
  end if;
  if p_refund_amount > v_sale.amount - coalesce((select sum(refund_amount) from returns where sale_id = p_sale), 0) then
    raise exception 'REFUND_EXCEEDED';
  end if;

  perform private.lock_order_books(v_order.id);
  for v_item in
    select x.book_id, sum(x.quantity)::integer as quantity, sum(coalesce(x.restock_qty, 0))::integer as restock_qty
      from jsonb_to_recordset(p_items) as x(book_id uuid, quantity integer, restock_qty integer)
     group by x.book_id order by x.book_id
  loop
    insert into returns (store_id, sale_id, book_id, quantity, restock_qty, refund_amount, reason, actor_id, idempotency_key)
    values (v_sale.store_id, p_sale, v_item.book_id, v_item.quantity, v_item.restock_qty, v_refund, v_reason,
            auth.uid(), p_idem_key)
    returning id into v_return;
    v_refund := 0;

    -- 다시 팔 수 있는 책만 보유를 늘린다
    if v_item.restock_qty > 0 then
      update books set
        on_hand_qty = on_hand_qty + v_item.restock_qty,
        negative_since = case when on_hand_qty + v_item.restock_qty < 0 then coalesce(negative_since, now()) end
      where id = v_item.book_id
      returning on_hand_qty into v_on_hand;
      insert into stock_movements (store_id, book_id, type, affects, qty_delta, on_hand_after, order_id, return_id, actor_id)
      values (v_sale.store_id, v_item.book_id, 'sale_return', 'on_hand', v_item.restock_qty, v_on_hand,
              v_order.id, v_return, auth.uid());
    end if;
  end loop;

  v_full := (select sum(quantity) from returns where sale_id = p_sale)
            = (select sum(quantity) from order_items where order_id = v_order.id);
  if v_full then
    perform private.move_order(v_order.id, 'returned', v_reason);
  else
    insert into order_events (store_id, order_id, from_status, to_status, note, actor_id)
    values (v_sale.store_id, v_order.id, 'completed', 'completed', '부분 반품: ' || v_reason, auth.uid());
  end if;

  -- 고객 누적: 환불액을 빼고, 전량 반품이면 주문 수도 뺀다
  update customers set total_amount = greatest(total_amount - p_refund_amount, 0),
                       total_orders = greatest(total_orders - case when v_full then 1 else 0 end, 0)
   where id = v_order.customer_id;

  perform private.audit(v_sale.store_id, 'sale.return', 'sales', p_sale,
                        jsonb_build_object('items', p_items, 'refund_amount', p_refund_amount, 'reason', v_reason));
  return jsonb_build_object('status', case when v_full then 'returned' else 'completed' end, 'created', true);
end $$;

-- ---------------------------------------------------------------------
-- 고객 병합 (F-CUST-03, 대표)
-- ---------------------------------------------------------------------
create function merge_customers(p_from uuid, p_into uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_from customers%rowtype;
  v_into customers%rowtype;
begin
  select * into v_from from customers where id = p_from;
  perform private.require_owner(v_from.store_id);
  if p_into is null or p_from = p_into then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;

  perform 1 from customers where id in (p_from, p_into) and store_id = v_from.store_id order by id for update;
  select * into v_from from customers where id = p_from;
  select * into v_into from customers where id = p_into and store_id = v_from.store_id;
  if v_into.id is null then
    raise exception 'NOT_FOUND';
  end if;
  if v_from.merged_into is not null or v_into.merged_into is not null then
    raise exception 'ALREADY_MERGED';
  end if;

  update orders set customer_id = p_into where store_id = v_from.store_id and customer_id = p_from;
  -- 같은 도서를 둘 다 기다리면 하나만 남긴다
  delete from restock_watches w
   where w.customer_id = p_from and w.notified_at is null
     and exists (select 1 from restock_watches k
                  where k.customer_id = p_into and k.book_id = w.book_id and k.notified_at is null);
  update restock_watches set customer_id = p_into where customer_id = p_from;

  update customers set total_orders = total_orders + v_from.total_orders,
                       total_amount = total_amount + v_from.total_amount,
                       last_order_at = greatest(last_order_at, v_from.last_order_at)
   where id = p_into;
  update customers set merged_into = p_into where merged_into = p_from;
  update customers set merged_into = p_into, total_orders = 0, total_amount = 0 where id = p_from;

  perform private.audit(v_from.store_id, 'customer.merge', 'customers', p_into, jsonb_build_object('from', p_from));
end $$;

-- ---------------------------------------------------------------------
-- 실행 권한: 로그인 사용자와 service_role만
-- ---------------------------------------------------------------------
revoke execute on function
  create_order(uuid, uuid, jsonb, order_channel, uuid, text, uuid), reserve_for_order(uuid, uuid[]),
  set_order_status(uuid, order_status, text), complete_order(uuid, payment_method, integer, boolean),
  cancel_order(uuid, text), return_sale(uuid, jsonb, integer, text, uuid), merge_customers(uuid, uuid)
from public, anon;
grant execute on function
  create_order(uuid, uuid, jsonb, order_channel, uuid, text, uuid), reserve_for_order(uuid, uuid[]),
  set_order_status(uuid, order_status, text), complete_order(uuid, payment_method, integer, boolean),
  cancel_order(uuid, text), return_sale(uuid, jsonb, integer, text, uuid), merge_customers(uuid, uuid)
to authenticated, service_role;

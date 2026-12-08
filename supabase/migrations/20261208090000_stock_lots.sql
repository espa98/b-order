-- 매입율별 재고(로트). 같은 도서도 매입율이 다르게 입고될 수 있어 매입율마다 수량을 따로 둔다.
-- · books.on_hand_qty는 그 도서 로트 수량의 합으로 유지한다(재고 함수가 함께 바꾼다). 예약은 지금처럼 도서 단위.
-- · purchase_rate가 null인 로트는 '매입율 미정': 이 변경 전 재고, 매입율 없이 들어온 입고.
-- · 로트도 음수를 허용한다(BR-13). 판매·조정에서 고른 로트가 음수가 되고, 같은 매입율 입고가 먼저 메운다.
-- · 판매(complete_order)·조정(adjust_stock)은 수량이 0이 아닌 로트가 2개 이상이면 로트를 골라야 한다(LOT_REQUIRED).

-- ---------------------------------------------------------------------
-- 1. 테이블
-- ---------------------------------------------------------------------
create table stock_lots (
  id             uuid primary key default gen_random_uuid(),
  store_id       uuid not null references stores(id) on delete cascade,
  book_id        uuid not null,
  purchase_rate  numeric(4,1) check (purchase_rate is null or purchase_rate between 0 and 100),
  qty            integer not null default 0,                      -- 음수 허용, 하한 없음 (BR-13)
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (store_id, id),
  constraint stock_lots_book_rate_key unique nulls not distinct (store_id, book_id, purchase_rate),
  foreign key (store_id, book_id) references books(store_id, id) on delete cascade
);
create trigger stock_lots_touch before update on stock_lots for each row execute function private.touch_updated_at();

alter table stock_lots enable row level security;
create policy stock_lots_select on stock_lots for select using (can_read_store(store_id));
grant select on stock_lots to authenticated;

-- 입고 품목: 입고 시점의 정가와 매입율. 단가(unit_cost)는 정가 × 매입율(직접 고칠 수 있다).
alter table receipt_items
  add column list_price    integer check (list_price is null or list_price >= 0),
  add column purchase_rate numeric(4,1) check (purchase_rate is null or purchase_rate between 0 and 100);

-- 보유를 바꾼 이력은 어느 로트였는지 남긴다 (예약·해제는 도서 단위라 null)
alter table stock_movements add column lot_id uuid;
alter table stock_movements add foreign key (store_id, lot_id) references stock_lots(store_id, id);

-- 지금 보유는 '매입율 미정' 로트로 옮긴다
insert into stock_lots (store_id, book_id, purchase_rate, qty)
select store_id, id, null, on_hand_qty from books where on_hand_qty <> 0;

-- ---------------------------------------------------------------------
-- 2. 도우미 (도서 행을 잠근 뒤에 부른다)
-- ---------------------------------------------------------------------
-- 그 매입율의 로트. 없으면 만든다.
create function private.lot_for(p_store uuid, p_book uuid, p_rate numeric)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_lot uuid;
begin
  select id into v_lot from stock_lots
   where store_id = p_store and book_id = p_book and purchase_rate is not distinct from p_rate;
  if v_lot is null then
    insert into stock_lots (store_id, book_id, purchase_rate) values (p_store, p_book, p_rate)
    returning id into v_lot;
  end if;
  return v_lot;
end $$;

-- 로트를 고르지 않았을 때 쓸 로트. 수량이 0이 아닌 로트가 2개 이상이면 사용자가 골라야 한다.
-- 1개면 그것, 0개면 가장 최근 로트, 로트가 없으면 '매입율 미정' 로트.
create function private.default_lot(p_store uuid, p_book uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_lots jsonb;
  v_lot  uuid;
begin
  select jsonb_agg(jsonb_build_object('id', id, 'purchase_rate', purchase_rate, 'qty', qty)
                   order by purchase_rate nulls first)
    into v_lots
    from stock_lots where store_id = p_store and book_id = p_book and qty <> 0;
  if jsonb_array_length(coalesce(v_lots, '[]')) >= 2 then
    raise exception 'LOT_REQUIRED' using detail = jsonb_build_object('book_id', p_book, 'lots', v_lots)::text;
  end if;
  if v_lots is not null then
    return (v_lots->0->>'id')::uuid;
  end if;
  select id into v_lot from stock_lots where store_id = p_store and book_id = p_book order by updated_at desc limit 1;
  return coalesce(v_lot, private.lot_for(p_store, p_book, null));
end $$;

-- 로트와 도서 보유를 함께 바꾸고, 바뀐 도서 보유를 돌려준다
create function private.move_lot(p_lot uuid, p_delta integer)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_book    uuid;
  v_on_hand integer;
begin
  update stock_lots set qty = qty + p_delta where id = p_lot returning book_id into v_book;
  update books set
    on_hand_qty = on_hand_qty + p_delta,
    negative_since = case when on_hand_qty + p_delta < 0 then coalesce(negative_since, now()) end
  where id = v_book
  returning on_hand_qty into v_on_hand;
  return v_on_hand;
end $$;

revoke execute on function private.lot_for(uuid, uuid, numeric), private.default_lot(uuid, uuid),
                           private.move_lot(uuid, integer) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. 입고 (F-BOOK-05). p_items: [{book_id, qty, unit_cost?, purchase_rate?}]
-- 같은 도서도 매입율이 다르면 품목을 나눠 담는다. 단가를 비우고 매입율만 주면 정가 × 매입율.
-- ---------------------------------------------------------------------
create or replace function receive_stock(
  p_store uuid, p_supplier uuid, p_items jsonb, p_idem_key uuid,
  p_received_at date default null, p_invoice_no text default null, p_memo text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_receipt  uuid;
  v_item     record;
  v_book     books%rowtype;
  v_cost     integer;
  v_lot      uuid;
  v_on_hand  integer;
  v_base     integer;
  v_book_ids uuid[];
begin
  perform private.require_writer(p_store);
  if p_idem_key is null or jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) not between 1 and 200
     or exists (select 1 from jsonb_to_recordset(p_items) as x(book_id uuid, qty integer, unit_cost integer, purchase_rate numeric)
                where x.book_id is null or x.qty is null or x.qty <= 0 or x.unit_cost < 0
                   or x.purchase_rate < 0 or x.purchase_rate > 100) then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;

  -- 같은 키의 동시 요청은 차례로 처리한다
  perform pg_advisory_xact_lock(hashtextextended(p_idem_key::text, 0));
  select id into v_receipt from receipts where store_id = p_store and idempotency_key = p_idem_key;

  select array_agg(distinct x.book_id) into v_book_ids
    from jsonb_to_recordset(p_items) as x(book_id uuid);

  if v_receipt is null then
    perform private.require_supplier(p_store, p_supplier);

    -- 교착을 피하려고 book_id 순으로 잠근다
    perform 1 from books where store_id = p_store and id = any(v_book_ids) order by id for update;
    if (select count(*) from books where store_id = p_store and id = any(v_book_ids)) <> cardinality(v_book_ids) then
      raise exception 'NOT_FOUND';
    end if;

    insert into receipts (store_id, supplier_id, received_at, invoice_no, memo, actor_id, idempotency_key)
    values (p_store, p_supplier, coalesce(p_received_at, private.seoul_today()),
            private.clean(p_invoice_no), private.clean(p_memo), auth.uid(), p_idem_key)
    returning id into v_receipt;

    for v_item in
      select x.book_id, x.qty, x.unit_cost, round(x.purchase_rate, 1) as purchase_rate
        from jsonb_to_recordset(p_items) as x(book_id uuid, qty integer, unit_cost integer, purchase_rate numeric)
       order by x.book_id
    loop
      select * into v_book from books where id = v_item.book_id;
      v_cost := coalesce(v_item.unit_cost,
                         round(v_book.list_price * v_item.purchase_rate / 100)::integer);
      v_base := greatest(v_book.on_hand_qty, 0);

      v_lot := private.lot_for(p_store, v_book.id, v_item.purchase_rate);
      v_on_hand := private.move_lot(v_lot, v_item.qty);   -- 음수였다면 먼저 메워진다

      update books set
        -- 이동평균 = (max(보유,0)×평균 + 수량×매입가) / (max(보유,0) + 수량). 평균이 없으면 이번 매입가.
        avg_cost = case when v_cost is null then avg_cost
          else round((v_base::numeric * coalesce(avg_cost, v_cost) + v_item.qty::numeric * v_cost)
                     / (v_base + v_item.qty))::integer end,
        last_cost = coalesce(v_cost, last_cost)
      where id = v_book.id;

      insert into receipt_items (store_id, receipt_id, book_id, qty, unit_cost, list_price, purchase_rate)
      values (p_store, v_receipt, v_book.id, v_item.qty, v_cost, v_book.list_price, v_item.purchase_rate);
      insert into stock_movements (store_id, book_id, type, affects, qty_delta, on_hand_after, supplier_id,
                                   receipt_id, lot_id, actor_id)
      values (p_store, v_book.id, 'receive', 'on_hand', v_item.qty, v_on_hand, p_supplier, v_receipt, v_lot, auth.uid());
    end loop;

    perform private.audit(p_store, 'stock.receive', 'receipts', v_receipt,
                          jsonb_build_object('supplier_id', p_supplier, 'items', p_items));
  end if;

  -- 후보만 돌려준다. 예약은 6단계 함수가 한다.
  return jsonb_build_object('receipt_id', v_receipt, 'candidates', coalesce((
    select jsonb_agg(jsonb_build_object(
             'order_id', o.id, 'order_no', o.order_no, 'created_at', o.created_at, 'customer_name', c.name,
             'book_id', b.id, 'book_code', b.book_code, 'title', b.title,
             'needed', i.quantity - i.reserved_qty)
           order by o.created_at, o.order_no, b.book_code)
      from order_items i
      join orders o    on o.id = i.order_id and o.store_id = p_store and o.status = 'awaiting_stock'
      join customers c on c.id = o.customer_id
      join books b     on b.id = i.book_id and b.available_qty > 0
     where i.store_id = p_store and i.book_id = any(v_book_ids) and i.reserved_qty < i.quantity
  ), '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------------
-- 4. 재고 조정 (F-BOOK-06). p_lot: 바꿀 로트. 비우면 private.default_lot.
-- ---------------------------------------------------------------------
drop function adjust_stock(uuid, integer, adjust_reason, uuid, uuid, text);
create function adjust_stock(
  p_book uuid, p_delta integer, p_reason adjust_reason, p_idem_key uuid,
  p_supplier uuid default null, p_memo text default null, p_lot uuid default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_store    uuid;
  v_book     books%rowtype;
  v_lot      uuid;
  v_on_hand  integer;
  v_movement stock_movements%rowtype;
  v_memo     text := private.clean(p_memo);
begin
  select store_id into v_store from books where id = p_book;
  perform private.require_writer(v_store, true);

  if p_idem_key is null or p_delta is null or p_delta = 0 or p_reason is null
     or (p_reason = 'other' and v_memo is null) then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  if p_reason = 'supplier_return' then
    if p_delta > 0 then raise exception 'RETURN_MUST_DECREASE'; end if;
    if p_supplier is null then raise exception 'SUPPLIER_REQUIRED'; end if;
    perform private.require_supplier(v_store, p_supplier);
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_idem_key::text, 0));
  select * into v_movement from stock_movements where store_id = v_store and idempotency_key = p_idem_key;

  if v_movement.id is null then
    select * into v_book from books where id = p_book for update;
    if p_lot is null then
      v_lot := private.default_lot(v_store, p_book);
    else
      select id into v_lot from stock_lots where id = p_lot and store_id = v_store and book_id = p_book;
      if v_lot is null then raise exception 'NOT_FOUND'; end if;
    end if;
    v_on_hand := private.move_lot(v_lot, p_delta);

    insert into stock_movements (store_id, book_id, type, affects, qty_delta, on_hand_after, adjust_reason,
                                 supplier_id, memo, lot_id, actor_id, idempotency_key)
    values (v_store, p_book, 'adjust', 'on_hand', p_delta, v_on_hand, p_reason,
            case when p_reason = 'supplier_return' then p_supplier end, v_memo, v_lot, auth.uid(), p_idem_key)
    returning * into v_movement;

    perform private.audit(v_store, 'stock.adjust', 'books', p_book, jsonb_build_object(
      'movement_id', v_movement.id, 'reason', p_reason, 'delta', p_delta, 'memo', v_memo, 'lot_id', v_lot,
      'on_hand', jsonb_build_object('old', v_book.on_hand_qty, 'new', v_on_hand)));
  end if;

  return jsonb_build_object('movement_id', v_movement.id, 'on_hand', v_movement.on_hand_after,
                            'negative', v_movement.on_hand_after < 0);
end $$;

revoke execute on function adjust_stock(uuid, integer, adjust_reason, uuid, uuid, text, uuid) from public, anon;
grant execute on function adjust_stock(uuid, integer, adjust_reason, uuid, uuid, text, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 5. 주문 완료 (F-ORD-03). p_lots: [{book_id, lot_id, qty}] 도서별로 판매할 로트와 수량.
-- 고르지 않은 도서는 private.default_lot. 고른 도서는 로트 수량의 합이 그 도서 주문 수량과 같아야 한다.
-- 그 밖의 판정(입고 전 판매 확인, 읽기 전용)은 20261204160000과 같다.
-- ---------------------------------------------------------------------
drop function complete_order(uuid, payment_method, integer, boolean);
create function complete_order(
  p_order uuid, p_payment_method payment_method, p_paid_amount integer default null,
  p_allow_negative boolean default false, p_lots jsonb default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_order    orders%rowtype;
  v_sale     sales%rowtype;
  v_need     record;
  v_pick     record;
  v_lot      uuid;
  v_on_hand  integer;
  v_shortage jsonb;
  v_presale  boolean;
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
  if p_payment_method is null or p_paid_amount < 0
     or (p_lots is not null and (jsonb_typeof(p_lots) <> 'array' or jsonb_array_length(p_lots) > 200
         or exists (select 1 from jsonb_to_recordset(p_lots) as x(book_id uuid, lot_id uuid, qty integer)
                    where x.book_id is null or x.lot_id is null or x.qty is null or x.qty <= 0))) then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;

  perform private.lock_order_books(p_order);

  -- 이 주문이 팔 수 있는 수량 = 보유 − 다른 주문의 예약 (같은 도서의 여러 품목은 합쳐서 본다)
  select jsonb_agg(jsonb_build_object('book_id', b.id, 'book_code', b.book_code, 'title', b.title,
                                      'on_hand', b.on_hand_qty, 'after', b.on_hand_qty - n.qty,
                                      'reserved_others', b.reserved_qty - n.mine) order by b.book_code),
         coalesce(bool_or(b.on_hand_qty < n.qty), false)
    into v_shortage, v_presale
    from (select book_id, sum(quantity) as qty, sum(reserved_qty) as mine
            from order_items where order_id = p_order group by book_id) n
    join books b on b.id = n.book_id
   where b.on_hand_qty - (b.reserved_qty - n.mine) < n.qty;
  if v_shortage is not null and p_allow_negative is not true then
    raise exception 'NEEDS_PRESALE_CONFIRM' using detail = v_shortage::text;
  end if;

  -- 고른 로트는 이 주문의 도서·이 서점의 그 도서 로트여야 한다
  if p_lots is not null and exists (
    select 1 from jsonb_to_recordset(p_lots) as x(book_id uuid, lot_id uuid, qty integer)
     where not exists (select 1 from order_items i where i.order_id = p_order and i.book_id = x.book_id)
        or not exists (select 1 from stock_lots l
                        where l.id = x.lot_id and l.book_id = x.book_id and l.store_id = v_order.store_id)) then
    raise exception 'NOT_FOUND';
  end if;

  perform private.release_items(p_order);
  for v_need in
    select i.book_id, sum(i.quantity)::integer as qty, v_order.store_id as store_id
      from order_items i where i.order_id = p_order group by i.book_id order by i.book_id
  loop
    if p_lots is not null and exists (select 1 from jsonb_to_recordset(p_lots) as x(book_id uuid) where x.book_id = v_need.book_id) then
      if (select sum(x.qty) from jsonb_to_recordset(p_lots) as x(book_id uuid, qty integer) where x.book_id = v_need.book_id)
         <> v_need.qty then
        raise exception 'LOT_QTY_MISMATCH';
      end if;
      for v_pick in
        select x.lot_id, sum(x.qty)::integer as qty
          from jsonb_to_recordset(p_lots) as x(book_id uuid, lot_id uuid, qty integer)
         where x.book_id = v_need.book_id group by x.lot_id order by x.lot_id
      loop
        v_on_hand := private.move_lot(v_pick.lot_id, -v_pick.qty);
        insert into stock_movements (store_id, book_id, type, affects, qty_delta, on_hand_after, order_id, lot_id, actor_id)
        values (v_need.store_id, v_need.book_id, 'sale', 'on_hand', -v_pick.qty, v_on_hand, p_order, v_pick.lot_id, auth.uid());
      end loop;
    else
      v_lot := private.default_lot(v_need.store_id, v_need.book_id);
      v_on_hand := private.move_lot(v_lot, -v_need.qty);
      insert into stock_movements (store_id, book_id, type, affects, qty_delta, on_hand_after, order_id, lot_id, actor_id)
      values (v_need.store_id, v_need.book_id, 'sale', 'on_hand', -v_need.qty, v_on_hand, p_order, v_lot, auth.uid());
    end if;
  end loop;

  insert into sales (store_id, order_id, amount, paid_amount, payment_method, presale, actor_id)
  values (v_order.store_id, p_order, v_order.total_amount, coalesce(p_paid_amount, v_order.total_amount),
          p_payment_method, v_presale, auth.uid())
  returning * into v_sale;

  perform private.move_order(p_order, 'completed');
  update customers set total_orders = total_orders + 1, total_amount = total_amount + v_sale.amount, last_order_at = now()
   where id = v_order.customer_id;

  perform private.audit(v_order.store_id, 'order.complete', 'orders', p_order, jsonb_build_object(
    'sale_id', v_sale.id, 'amount', v_sale.amount, 'paid_amount', v_sale.paid_amount, 'presale', v_sale.presale,
    'confirmed_shortage', v_shortage, 'lots', p_lots));
  return jsonb_build_object('sale_id', v_sale.id, 'amount', v_sale.amount, 'presale', v_sale.presale, 'created', true);
end $$;

revoke execute on function complete_order(uuid, payment_method, integer, boolean, jsonb) from public, anon;
grant execute on function complete_order(uuid, payment_method, integer, boolean, jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 6. 판매 반품 (F-ORD-05). 다시 팔 수 있는 책은 그 주문에서 가장 많이 판 로트로 돌려놓는다.
-- 그 밖은 20261204150000과 같다.
-- ---------------------------------------------------------------------
create or replace function return_sale(p_sale uuid, p_items jsonb, p_refund_amount integer, p_reason text, p_idem_key uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_sale    sales%rowtype;
  v_order   orders%rowtype;
  v_reason  text := private.clean(p_reason);
  v_item    record;
  v_return  uuid;
  v_lot     uuid;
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
      select m.lot_id into v_lot from stock_movements m
       where m.order_id = v_order.id and m.book_id = v_item.book_id and m.type = 'sale' and m.lot_id is not null
       order by m.qty_delta, m.created_at limit 1;
      v_lot := coalesce(v_lot, private.lot_for(v_sale.store_id, v_item.book_id, null));
      v_on_hand := private.move_lot(v_lot, v_item.restock_qty);
      insert into stock_movements (store_id, book_id, type, affects, qty_delta, on_hand_after, order_id, return_id,
                                   lot_id, actor_id)
      values (v_sale.store_id, v_item.book_id, 'sale_return', 'on_hand', v_item.restock_qty, v_on_hand,
              v_order.id, v_return, v_lot, auth.uid());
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

-- 5단계: 도서·재고·입고·매입처 쓰기 함수 (설계서 8장)
-- 모든 함수는 security definer. 맨 앞에서 권한·서점 상태를 검사하고 audit_logs를 남긴다.
-- 재고 수량을 바꾸는 함수(receive_stock, adjust_stock)만 stock_movements를 남긴다.
-- create_supplier_return은 재고를 바꾸지 않는다(조정 때 이미 줄었다).

-- C-04 멱등 키: 두 번 눌러도 재고가 두 번 바뀌지 않게 한다
alter table receipts        add column idempotency_key uuid;
alter table stock_movements add column idempotency_key uuid;
create unique index receipts_idem_uq        on receipts(store_id, idempotency_key)        where idempotency_key is not null;
create unique index stock_movements_idem_uq on stock_movements(store_id, idempotency_key) where idempotency_key is not null;

-- K-01 "재고 부족" 필터용 계산 필드(PostgREST는 두 열을 비교하지 못한다). 호출자 권한으로 돈다.
create function is_low_stock(b books) returns boolean
language sql stable as $$ select b.available_qty <= b.safety_stock $$;

-- ---------------------------------------------------------------------
-- 도우미
-- ---------------------------------------------------------------------
create function private.require_writer(p_store uuid, p_owner_only boolean default false)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;
  -- 다른 서점 데이터인지 드러내지 않는다
  if p_store is null or not is_store_member(p_store) then
    raise exception 'NOT_FOUND' using errcode = '42501';
  end if;
  if p_owner_only and not is_store_member(p_store, array['owner']) then
    raise exception 'OWNER_ONLY' using errcode = '42501';
  end if;
  if not store_is_writable(p_store) then
    raise exception 'STORE_READ_ONLY' using errcode = '42501';
  end if;
end $$;

create function private.audit(p_store uuid, p_action text, p_table text, p_target uuid, p_detail jsonb)
returns void
language sql security definer set search_path = public as $$
  insert into audit_logs (store_id, actor_id, actor_is_admin, action, target_table, target_id, detail)
  values (p_store, auth.uid(), is_platform_admin(), p_action, p_table, p_target, coalesce(p_detail, '{}'));
$$;

create function private.clean(p_value text) returns text
language sql immutable as $$ select nullif(btrim(p_value), '') $$;

create function private.seoul_today() returns date
language sql stable as $$ select (now() at time zone 'Asia/Seoul')::date $$;

create function private.require_supplier(p_store uuid, p_supplier uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from suppliers where id = p_supplier and store_id = p_store) then
    raise exception 'SUPPLIER_NOT_FOUND';
  end if;
end $$;

create function private.require_book_quota(p_store uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare v_max integer;
begin
  select p.max_books into v_max from stores s join plans p on p.id = s.plan_id where s.id = p_store;
  -- 도서 수 = 활성 도서 수
  if v_max is not null and (select count(*) from books where store_id = p_store and is_active) >= v_max then
    raise exception 'BOOK_LIMIT' using detail = v_max::text;
  end if;
end $$;

create function private.json_tags(p_tags jsonb) returns text[]
language sql immutable as $$
  select coalesce(array_agg(distinct btrim(t)) filter (where btrim(t) <> ''), '{}')
  from jsonb_array_elements_text(coalesce(p_tags, '[]'::jsonb)) as t;
$$;

-- ---------------------------------------------------------------------
-- 도서 (F-BOOK-01, 02)
-- ---------------------------------------------------------------------
create function create_book(p_store uuid, p_book jsonb)
returns table (id uuid, book_code text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_prefix   text;
  v_seq      integer;
  v_code     text;
  v_id       uuid;
  v_isbn     text := private.clean(p_book->>'isbn13');
  v_variant  text := private.clean(p_book->>'variant_label');
  v_title    text := private.clean(p_book->>'title');
  v_price    integer := (p_book->>'price')::integer;
  v_supplier uuid := (p_book->>'default_supplier_id')::uuid;
begin
  perform private.require_writer(p_store);
  if v_title is null or v_price is null or v_price < 0 then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;

  -- 서점 행 잠금: 도서 코드 발급, 한도, 같은 ISBN 검사를 한 줄로 세운다
  select s.order_prefix, s.book_seq + 1 into v_prefix, v_seq from stores s where s.id = p_store for update;
  perform private.require_book_quota(p_store);

  if v_isbn is not null and v_variant is null
     and exists (select 1 from books b where b.store_id = p_store and b.isbn13 = v_isbn) then
    raise exception 'VARIANT_REQUIRED';
  end if;
  if v_supplier is not null then
    perform private.require_supplier(p_store, v_supplier);
  end if;

  update stores s set book_seq = v_seq where s.id = p_store;
  v_code := v_prefix || '-B' || case when v_seq < 1000000 then lpad(v_seq::text, 6, '0') else v_seq::text end;

  insert into books (store_id, book_code, isbn13, variant_label, yes24_goods_no, title, author, publisher,
                     list_price, price, safety_stock, default_supplier_id, tags, memo, created_by)
  values (p_store, v_code, v_isbn, v_variant, private.clean(p_book->>'yes24_goods_no'), v_title,
          private.clean(p_book->>'author'), private.clean(p_book->>'publisher'),
          (p_book->>'list_price')::integer, v_price, coalesce((p_book->>'safety_stock')::integer, 0),
          v_supplier, private.json_tags(p_book->'tags'), private.clean(p_book->>'memo'), auth.uid())
  returning books.id into v_id;

  perform private.audit(p_store, 'book.create', 'books', v_id,
                        jsonb_build_object('book_code', v_code, 'title', v_title, 'price', v_price));
  return query select v_id, v_code;
end $$;

-- 수량 열은 받지 않는다. patch에 있는 키만 바꾼다.
create function update_book(p_book uuid, p_patch jsonb)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_old     books%rowtype;
  v_new     books%rowtype;
  v_allowed constant text[] := array['price','variant_label','safety_stock','default_supplier_id','tags','memo','is_active'];
begin
  select * into v_old from books where id = p_book;
  perform private.require_writer(v_old.store_id);
  if p_patch is null or exists (select 1 from jsonb_object_keys(p_patch) k where k <> all(v_allowed)) then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;

  select * into v_old from books where id = p_book for update;
  v_new := v_old;
  if p_patch ? 'price'               then v_new.price := (p_patch->>'price')::integer; end if;
  if p_patch ? 'variant_label'       then v_new.variant_label := private.clean(p_patch->>'variant_label'); end if;
  if p_patch ? 'safety_stock'        then v_new.safety_stock := (p_patch->>'safety_stock')::integer; end if;
  if p_patch ? 'default_supplier_id' then v_new.default_supplier_id := (p_patch->>'default_supplier_id')::uuid; end if;
  if p_patch ? 'tags'                then v_new.tags := private.json_tags(p_patch->'tags'); end if;
  if p_patch ? 'memo'                then v_new.memo := private.clean(p_patch->>'memo'); end if;
  if p_patch ? 'is_active'           then v_new.is_active := (p_patch->>'is_active')::boolean; end if;

  if v_new.price is null or v_new.price < 0 or v_new.safety_stock is null or v_new.safety_stock < 0
     or v_new.is_active is null then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  if v_new.default_supplier_id is not null then
    perform private.require_supplier(v_old.store_id, v_new.default_supplier_id);
  end if;
  if v_new.is_active and not v_old.is_active then
    perform 1 from stores where id = v_old.store_id for update;
    perform private.require_book_quota(v_old.store_id);
  end if;

  update books set price = v_new.price, variant_label = v_new.variant_label, safety_stock = v_new.safety_stock,
                   default_supplier_id = v_new.default_supplier_id, tags = v_new.tags, memo = v_new.memo,
                   is_active = v_new.is_active
   where id = p_book;

  -- 바뀐 열만 이전 값 → 새 값 (C-05)
  perform private.audit(v_old.store_id, 'book.update', 'books', p_book,
    (select coalesce(jsonb_object_agg(k, jsonb_build_object('old', to_jsonb(v_old)->k, 'new', to_jsonb(v_new)->k)), '{}')
       from jsonb_object_keys(p_patch) k
      where to_jsonb(v_old)->k is distinct from to_jsonb(v_new)->k));
end $$;

-- ---------------------------------------------------------------------
-- 입고 (F-BOOK-05)
-- p_items: [{book_id, qty, unit_cost?}]
-- 반환: {receipt_id, candidates: [입고대기 주문 후보, 오래된 순]}
-- ---------------------------------------------------------------------
create function receive_stock(
  p_store uuid, p_supplier uuid, p_items jsonb, p_idem_key uuid,
  p_received_at date default null, p_invoice_no text default null, p_memo text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_receipt  uuid;
  v_item     record;
  v_book     books%rowtype;
  v_on_hand  integer;
  v_base     integer;
  v_book_ids uuid[];
begin
  perform private.require_writer(p_store);
  if p_idem_key is null or jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) not between 1 and 200
     or exists (select 1 from jsonb_to_recordset(p_items) as x(book_id uuid, qty integer, unit_cost integer)
                where x.book_id is null or x.qty is null or x.qty <= 0 or x.unit_cost < 0) then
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
      select x.book_id, x.qty, x.unit_cost
        from jsonb_to_recordset(p_items) as x(book_id uuid, qty integer, unit_cost integer)
       order by x.book_id
    loop
      select * into v_book from books where id = v_item.book_id;
      v_on_hand := v_book.on_hand_qty + v_item.qty;   -- 음수였다면 먼저 메워진다
      v_base := greatest(v_book.on_hand_qty, 0);

      update books set
        on_hand_qty = v_on_hand,
        negative_since = case when v_on_hand < 0 then coalesce(negative_since, now()) end,
        -- 이동평균 = (max(보유,0)×평균 + 수량×매입가) / (max(보유,0) + 수량). 평균이 없으면 이번 매입가.
        avg_cost = case when v_item.unit_cost is null then avg_cost
          else round((v_base::numeric * coalesce(avg_cost, v_item.unit_cost) + v_item.qty::numeric * v_item.unit_cost)
                     / (v_base + v_item.qty))::integer end,
        last_cost = coalesce(v_item.unit_cost, last_cost)
      where id = v_book.id;

      insert into receipt_items (store_id, receipt_id, book_id, qty, unit_cost)
      values (p_store, v_receipt, v_book.id, v_item.qty, v_item.unit_cost);
      insert into stock_movements (store_id, book_id, type, affects, qty_delta, on_hand_after, supplier_id, receipt_id, actor_id)
      values (p_store, v_book.id, 'receive', 'on_hand', v_item.qty, v_on_hand, p_supplier, v_receipt, auth.uid());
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
-- 재고 조정 (F-BOOK-06). 하한 없음, 결과가 음수면 negative = true
-- ---------------------------------------------------------------------
create function adjust_stock(
  p_book uuid, p_delta integer, p_reason adjust_reason, p_idem_key uuid,
  p_supplier uuid default null, p_memo text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_store    uuid;
  v_book     books%rowtype;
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
    v_on_hand := v_book.on_hand_qty + p_delta;

    update books set on_hand_qty = v_on_hand,
                     negative_since = case when v_on_hand < 0 then coalesce(negative_since, now()) end
     where id = p_book;

    insert into stock_movements (store_id, book_id, type, affects, qty_delta, on_hand_after, adjust_reason,
                                 supplier_id, memo, actor_id, idempotency_key)
    values (v_store, p_book, 'adjust', 'on_hand', p_delta, v_on_hand, p_reason,
            case when p_reason = 'supplier_return' then p_supplier end, v_memo, auth.uid(), p_idem_key)
    returning * into v_movement;

    perform private.audit(v_store, 'stock.adjust', 'books', p_book, jsonb_build_object(
      'movement_id', v_movement.id, 'reason', p_reason, 'delta', p_delta, 'memo', v_memo,
      'on_hand', jsonb_build_object('old', v_book.on_hand_qty, 'new', v_on_hand)));
  end if;

  return jsonb_build_object('movement_id', v_movement.id, 'on_hand', v_movement.on_hand_after,
                            'negative', v_movement.on_hand_after < 0);
end $$;

-- ---------------------------------------------------------------------
-- 매입처 반품 전표 (F-BOOK-07). 재고는 바꾸지 않는다.
-- p_items: [{movement_id, qty, unit_cost?}]
-- ---------------------------------------------------------------------
create function create_supplier_return(
  p_store uuid, p_supplier uuid, p_items jsonb,
  p_returned_at date default null, p_memo text default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_return uuid;
  v_item   record;
  v_move   stock_movements%rowtype;
begin
  perform private.require_writer(p_store, true);
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 200
     or exists (select 1 from jsonb_to_recordset(p_items) as x(movement_id uuid, qty integer, unit_cost integer)
                where x.movement_id is null or x.qty is null or x.unit_cost < 0) then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  perform private.require_supplier(p_store, p_supplier);

  insert into supplier_returns (store_id, supplier_id, returned_at, memo, actor_id)
  values (p_store, p_supplier, coalesce(p_returned_at, private.seoul_today()), private.clean(p_memo), auth.uid())
  returning id into v_return;

  for v_item in
    select x.movement_id, x.qty, x.unit_cost
      from jsonb_to_recordset(p_items) as x(movement_id uuid, qty integer, unit_cost integer)
     order by x.movement_id
  loop
    select * into v_move from stock_movements
     where id = v_item.movement_id and store_id = p_store and type = 'adjust' and adjust_reason = 'supplier_return';
    if not found then raise exception 'NOT_FOUND'; end if;
    if v_move.supplier_id <> p_supplier then raise exception 'SUPPLIER_MISMATCH'; end if;
    if v_item.qty <> -v_move.qty_delta then raise exception 'QTY_MISMATCH'; end if;

    -- 동시에 같은 조정을 연결해도 unique(adjust_movement_id)가 하나만 남긴다
    begin
      insert into supplier_return_items (store_id, supplier_return_id, book_id, adjust_movement_id, qty, unit_cost)
      values (p_store, v_return, v_move.book_id, v_move.id, v_item.qty, v_item.unit_cost);
    exception when unique_violation then
      raise exception 'ALREADY_LINKED';
    end;
  end loop;

  perform private.audit(p_store, 'supplier_return.create', 'supplier_returns', v_return,
                        jsonb_build_object('supplier_id', p_supplier, 'items', p_items));
  return v_return;
end $$;

-- ---------------------------------------------------------------------
-- 매입처 (F-BOOK-04). suppliers도 함수로만 쓴다(설계서 6.3).
-- ---------------------------------------------------------------------
create function save_supplier(p_store uuid, p_data jsonb, p_supplier uuid default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_name text := private.clean(p_data->>'name');
  v_id   uuid;
begin
  perform private.require_writer(p_store);
  if v_name is null then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  begin
    if p_supplier is null then
      insert into suppliers (store_id, name, kind, contact, phone, memo)
      values (p_store, v_name, private.clean(p_data->>'kind'), private.clean(p_data->>'contact'),
              private.clean(p_data->>'phone'), private.clean(p_data->>'memo'))
      returning id into v_id;
    else
      update suppliers set name = v_name, kind = private.clean(p_data->>'kind'),
                           contact = private.clean(p_data->>'contact'), phone = private.clean(p_data->>'phone'),
                           memo = private.clean(p_data->>'memo')
       where id = p_supplier and store_id = p_store
      returning id into v_id;
      if v_id is null then raise exception 'NOT_FOUND'; end if;
    end if;
  exception when unique_violation then
    raise exception 'DUPLICATE_NAME';
  end;
  perform private.audit(p_store, case when p_supplier is null then 'supplier.create' else 'supplier.update' end,
                        'suppliers', v_id, p_data);
  return v_id;
end $$;

create function set_supplier_active(p_supplier uuid, p_active boolean)
returns void
language plpgsql security definer set search_path = public as $$
declare v_store uuid;
begin
  select store_id into v_store from suppliers where id = p_supplier;
  perform private.require_writer(v_store, true);
  update suppliers set is_active = p_active where id = p_supplier;
  perform private.audit(v_store, 'supplier.set_active', 'suppliers', p_supplier, jsonb_build_object('is_active', p_active));
end $$;

-- ---------------------------------------------------------------------
-- 실행 권한: 로그인 사용자와 service_role만
-- ---------------------------------------------------------------------
revoke execute on function
  is_low_stock(books), create_book(uuid, jsonb), update_book(uuid, jsonb),
  receive_stock(uuid, uuid, jsonb, uuid, date, text, text),
  adjust_stock(uuid, integer, adjust_reason, uuid, uuid, text),
  create_supplier_return(uuid, uuid, jsonb, date, text),
  save_supplier(uuid, jsonb, uuid), set_supplier_active(uuid, boolean)
from public, anon;
grant execute on function
  is_low_stock(books), create_book(uuid, jsonb), update_book(uuid, jsonb),
  receive_stock(uuid, uuid, jsonb, uuid, date, text, text),
  adjust_stock(uuid, integer, adjust_reason, uuid, uuid, text),
  create_supplier_return(uuid, uuid, jsonb, date, text),
  save_supplier(uuid, jsonb, uuid), set_supplier_active(uuid, boolean)
to authenticated, service_role;

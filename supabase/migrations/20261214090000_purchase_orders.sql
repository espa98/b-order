-- 발주 1단계: 매입처 거래처 정보, 서점 팩스, 발주서 작성·확정·취소와 발주서 발신 정보.
-- 발주는 재고를 바꾸지 않는다(BR-17). 입고 연결(2단계)과 발주 대기(3단계)는 여기에 없다.

alter table suppliers
  add column fax          text,
  add column email        text,
  add column business_no  text check (business_no is null or private.valid_business_no(business_no)),
  add column partner_code text,
  add column address      text;

alter table stores
  add column fax         text,
  add column po_seq_date date,
  add column po_seq      integer not null default 0;

create type po_status as enum ('draft', 'ordered', 'partial', 'completed', 'canceled');

create table purchase_orders (
  id              uuid primary key default gen_random_uuid(),
  store_id        uuid not null references stores(id) on delete cascade,
  po_no           text not null,
  supplier_id     uuid not null,
  status          po_status not null default 'draft',
  ordered_at      date,
  expected_at     date,
  memo            text check (char_length(memo) <= 500),
  canceled_at     timestamptz,
  cancel_reason   text,
  created_by      uuid not null references profiles(id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  idempotency_key uuid not null,
  unique (store_id, id),
  unique (store_id, po_no),
  unique (store_id, idempotency_key),
  foreign key (store_id, supplier_id) references suppliers(store_id, id)
);
create index purchase_orders_status_idx on purchase_orders(store_id, status, created_at desc);

create table purchase_order_items (
  id         uuid primary key default gen_random_uuid(),
  store_id   uuid not null,
  po_id      uuid not null,
  book_id    uuid not null,
  line_no    integer not null,
  qty        integer not null check (qty between 1 and 100000),
  -- 저장·확정할 때의 정가. 뒤에 도서 정가를 바꿔도 보낸 발주서는 그대로다
  list_price integer check (list_price >= 0),
  memo       text check (char_length(memo) <= 200),
  unique (store_id, id),
  unique (po_id, book_id),
  foreign key (store_id, po_id) references purchase_orders(store_id, id) on delete cascade,
  foreign key (store_id, book_id) references books(store_id, id)
);
create index purchase_order_items_po_idx on purchase_order_items(store_id, po_id);
create index purchase_order_items_book_idx on purchase_order_items(store_id, book_id);

alter table purchase_orders enable row level security;
alter table purchase_order_items enable row level security;
revoke all on purchase_orders, purchase_order_items from anon, authenticated;
grant select on purchase_orders, purchase_order_items to authenticated;
grant all on purchase_orders, purchase_order_items to service_role;
create policy purchase_orders_select on purchase_orders for select using (can_read_store(store_id));
create policy purchase_order_items_select on purchase_order_items for select using (can_read_store(store_id));

create or replace function save_supplier(p_store uuid, p_data jsonb, p_supplier uuid default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_old suppliers%rowtype;
  v_new suppliers%rowtype;
begin
  perform private.require_writer(p_store);
  if p_supplier is not null then
    select * into v_old from suppliers where id = p_supplier and store_id = p_store for update;
    if not found then raise exception 'NOT_FOUND'; end if;
  end if;
  v_new := v_old;
  v_new.name := private.clean(p_data->>'name');
  v_new.kind := private.clean(p_data->>'kind');
  v_new.contact := private.clean(p_data->>'contact');
  v_new.phone := private.clean(p_data->>'phone');
  v_new.memo := private.clean(p_data->>'memo');
  -- 거래처 정보는 보낸 것만 바꾼다
  if p_data ? 'fax' then v_new.fax := private.clean(p_data->>'fax'); end if;
  if p_data ? 'email' then v_new.email := private.clean(p_data->>'email'); end if;
  if p_data ? 'partner_code' then v_new.partner_code := private.clean(p_data->>'partner_code'); end if;
  if p_data ? 'address' then v_new.address := private.clean(p_data->>'address'); end if;
  if p_data ? 'business_no' then
    v_new.business_no := nullif(regexp_replace(coalesce(p_data->>'business_no', ''), '[\s-]', '', 'g'), '');
    if v_new.business_no is not null and not private.valid_business_no(v_new.business_no) then
      raise exception 'INVALID_BUSINESS_NO';
    end if;
  end if;
  if v_new.name is null
     or char_length(coalesce(v_new.fax, '')) > 20 or char_length(coalesce(v_new.email, '')) > 100
     or char_length(coalesce(v_new.partner_code, '')) > 30 or char_length(coalesce(v_new.address, '')) > 200 then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  begin
    if p_supplier is null then
      insert into suppliers (store_id, name, kind, contact, phone, memo, fax, email, business_no, partner_code, address)
      values (p_store, v_new.name, v_new.kind, v_new.contact, v_new.phone, v_new.memo,
              v_new.fax, v_new.email, v_new.business_no, v_new.partner_code, v_new.address)
      returning id into v_new.id;
    else
      update suppliers set name = v_new.name, kind = v_new.kind, contact = v_new.contact, phone = v_new.phone,
                           memo = v_new.memo, fax = v_new.fax, email = v_new.email, business_no = v_new.business_no,
                           partner_code = v_new.partner_code, address = v_new.address
       where id = p_supplier;
    end if;
  exception when unique_violation then
    raise exception 'DUPLICATE_NAME';
  end;
  perform private.audit(p_store, case when p_supplier is null then 'supplier.create' else 'supplier.update' end,
                        'suppliers', v_new.id, p_data);
  return v_new.id;
end $$;

-- 작성 중 발주서를 만들거나 고친다. 새로 만들 때 같은 멱등 키를 다시 보내면 처음 만든 발주서를 돌려준다.
create function save_purchase_order(
  p_store uuid, p_supplier uuid, p_items jsonb, p_idem_key uuid,
  p_expected_at date default null, p_memo text default null, p_po uuid default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_po     purchase_orders%rowtype;
  v_memo   text := private.clean(p_memo);
  v_prefix text;
  v_date   date;
  v_seq    integer;
  v_today  date := private.seoul_today();
  v_count  integer;
begin
  perform private.require_writer(p_store);
  if p_idem_key is null or jsonb_typeof(p_items) is distinct from 'array' or char_length(coalesce(v_memo, '')) > 500 then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) = 0 then
    raise exception 'NO_PO_ITEMS';
  end if;
  if jsonb_array_length(p_items) > 200
     or exists (select 1 from jsonb_to_recordset(p_items) as x(book_id uuid, qty integer, memo text)
                 where x.book_id is null or x.qty is null or x.qty not between 1 and 100000
                    or char_length(coalesce(x.memo, '')) > 200)
     or (select count(distinct x.book_id) from jsonb_to_recordset(p_items) as x(book_id uuid)) <> jsonb_array_length(p_items) then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  perform private.require_supplier(p_store, p_supplier);
  select count(*) into v_count from books b
    join jsonb_to_recordset(p_items) as x(book_id uuid) on x.book_id = b.id
   where b.store_id = p_store;
  if v_count <> jsonb_array_length(p_items) then
    raise exception 'NOT_FOUND';
  end if;

  if p_po is null then
    -- 서점 행 잠금: 번호 발급과 같은 키의 동시 요청을 한 줄로 세운다
    select order_prefix, po_seq_date, po_seq into v_prefix, v_date, v_seq from stores where id = p_store for update;
    select * into v_po from purchase_orders where store_id = p_store and idempotency_key = p_idem_key;
    if found then return v_po.id; end if;
    v_seq := case when v_date = v_today then v_seq + 1 else 1 end;
    update stores set po_seq_date = v_today, po_seq = v_seq where id = p_store;
    insert into purchase_orders (store_id, po_no, supplier_id, expected_at, memo, created_by, idempotency_key)
    values (p_store, v_prefix || '-PO-' || to_char(v_today, 'YYMMDD') || '-'
                     || case when v_seq < 1000 then lpad(v_seq::text, 3, '0') else v_seq::text end,
            p_supplier, p_expected_at, v_memo, auth.uid(), p_idem_key)
    returning * into v_po;
  else
    select * into v_po from purchase_orders where id = p_po and store_id = p_store for update;
    if not found then raise exception 'NOT_FOUND'; end if;
    if v_po.status <> 'draft' then raise exception 'PO_NOT_DRAFT'; end if;
    update purchase_orders set supplier_id = p_supplier, expected_at = p_expected_at, memo = v_memo, updated_at = now()
     where id = v_po.id;
    delete from purchase_order_items where po_id = v_po.id;
  end if;

  insert into purchase_order_items (store_id, po_id, book_id, line_no, qty, list_price, memo)
  select p_store, v_po.id, b.id, x.ord, (x.item->>'qty')::integer, b.list_price, private.clean(x.item->>'memo')
    from jsonb_array_elements(p_items) with ordinality as x(item, ord)
    join books b on b.store_id = p_store and b.id = (x.item->>'book_id')::uuid;

  perform private.audit(p_store, case when p_po is null then 'purchase_order.create' else 'purchase_order.update' end,
                        'purchase_orders', v_po.id, jsonb_build_object('po_no', v_po.po_no, 'items', jsonb_array_length(p_items)));
  return v_po.id;
end $$;

create function confirm_purchase_order(p_po uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare v_po purchase_orders%rowtype;
begin
  select * into v_po from purchase_orders where id = p_po;
  perform private.require_writer(v_po.store_id);
  select * into v_po from purchase_orders where id = p_po for update;
  if v_po.status <> 'draft' then raise exception 'PO_NOT_DRAFT'; end if;
  update purchase_order_items i set list_price = b.list_price
    from books b where i.po_id = p_po and b.store_id = i.store_id and b.id = i.book_id;
  update purchase_orders set status = 'ordered', ordered_at = private.seoul_today(), updated_at = now() where id = p_po;
  perform private.audit(v_po.store_id, 'purchase_order.confirm', 'purchase_orders', p_po,
                        jsonb_build_object('po_no', v_po.po_no));
end $$;

-- 입고 연결(2단계)이 생기기 전이라 발주 상태는 언제나 입고가 없다
create function cancel_purchase_order(p_po uuid, p_reason text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_po     purchase_orders%rowtype;
  v_reason text := private.clean(p_reason);
begin
  select * into v_po from purchase_orders where id = p_po;
  perform private.require_writer(v_po.store_id);
  if v_reason is null then raise exception 'REASON_REQUIRED'; end if;
  if char_length(v_reason) > 200 then raise exception 'INVALID_INPUT' using errcode = '22023'; end if;
  select * into v_po from purchase_orders where id = p_po for update;
  if v_po.status not in ('draft', 'ordered') then raise exception 'INVALID_TRANSITION'; end if;
  update purchase_orders set status = 'canceled', canceled_at = now(), cancel_reason = v_reason, updated_at = now()
   where id = p_po;
  perform private.audit(v_po.store_id, 'purchase_order.cancel', 'purchase_orders', p_po,
                        jsonb_build_object('po_no', v_po.po_no, 'reason', v_reason));
end $$;

-- 발주서 '보내는 곳'. 사업자 정보 표는 대표만 읽지만, 발주서에 넣는 상호·사업자등록번호는 멤버에게 준다.
create function purchase_order_issuer(p_store uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_store_member(p_store) then
    raise exception 'NOT_FOUND' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object('name', s.name, 'address', s.address, 'phone', s.phone, 'fax', s.fax,
                              'business_no', i.business_no, 'business_name', i.business_name)
      from stores s left join store_business_info i on i.store_id = s.id
     where s.id = p_store);
end $$;

revoke execute on function
  save_purchase_order(uuid, uuid, jsonb, uuid, date, text, uuid), confirm_purchase_order(uuid),
  cancel_purchase_order(uuid, text), purchase_order_issuer(uuid)
  from public, anon;
grant execute on function
  save_purchase_order(uuid, uuid, jsonb, uuid, date, text, uuid), confirm_purchase_order(uuid),
  cancel_purchase_order(uuid, text), purchase_order_issuer(uuid)
  to authenticated, service_role;

-- 아래 세 함수는 앞 정의에 발주·팩스만 더한 것이다(create or replace라 실행 권한은 유지).
create or replace function update_store_settings(p_store uuid, p_patch jsonb)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_old     stores%rowtype;
  v_new     stores%rowtype;
  v_diff    jsonb;
  v_allowed constant text[] := array['name','logo_url','address','phone','business_hours','order_prefix',
                                     'pickup_hold_days','pickup_message_template','genres','fax'];
begin
  perform private.lock_store_as_owner(p_store);
  if p_patch is null or jsonb_typeof(p_patch) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_patch) k where k <> all(v_allowed))
     or (p_patch ? 'pickup_hold_days' and coalesce(p_patch->>'pickup_hold_days', '') !~ '^\d{1,2}$')
     or (p_patch ? 'genres' and jsonb_typeof(p_patch->'genres') <> 'array') then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;

  select * into v_old from stores where id = p_store;
  v_new := v_old;
  if p_patch ? 'name' then v_new.name := private.clean(p_patch->>'name'); end if;
  if p_patch ? 'logo_url' then v_new.logo_url := private.clean(p_patch->>'logo_url'); end if;
  if p_patch ? 'address' then v_new.address := private.clean(p_patch->>'address'); end if;
  if p_patch ? 'phone' then v_new.phone := private.clean(p_patch->>'phone'); end if;
  if p_patch ? 'business_hours' then v_new.business_hours := private.clean(p_patch->>'business_hours'); end if;
  if p_patch ? 'order_prefix' then v_new.order_prefix := p_patch->>'order_prefix'; end if;
  if p_patch ? 'pickup_hold_days' then v_new.pickup_hold_days := (p_patch->>'pickup_hold_days')::integer; end if;
  if p_patch ? 'pickup_message_template' then
    v_new.pickup_message_template := private.clean(p_patch->>'pickup_message_template');
  end if;
  if p_patch ? 'fax' then v_new.fax := private.clean(p_patch->>'fax'); end if;
  if p_patch ? 'genres' then v_new.genres := private.json_tags(p_patch->'genres'); end if;

  if v_new.name is null or char_length(v_new.name) > 50
     or char_length(coalesce(v_new.address, '')) > 200
     or char_length(coalesce(v_new.phone, '')) > 20
     or char_length(coalesce(v_new.fax, '')) > 20
     or char_length(coalesce(v_new.business_hours, '')) > 200
     or v_new.pickup_hold_days not between 1 and 60
     or v_new.pickup_message_template is null or char_length(v_new.pickup_message_template) > 500
     or cardinality(v_new.genres) > 30
     or exists (select 1 from unnest(v_new.genres) g where char_length(g) > 30)
     -- 접두어는 바꿀 때만 2~4자를 요구한다(초기 스키마는 1자도 허용)
     or (v_new.order_prefix is distinct from v_old.order_prefix
         and coalesce(v_new.order_prefix, '') !~ '^[A-Z]{2,4}$')
     -- 로고는 이 서점 폴더의 Storage 경로만
     or (v_new.logo_url is distinct from v_old.logo_url and v_new.logo_url is not null
         and v_new.logo_url !~ ('^' || p_store::text || '/[A-Za-z0-9._-]+$')) then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;

  select jsonb_object_agg(k, jsonb_build_object('old', to_jsonb(v_old)->k, 'new', to_jsonb(v_new)->k))
    into v_diff
    from unnest(v_allowed) k
   where (to_jsonb(v_old)->k) is distinct from (to_jsonb(v_new)->k);
  if v_diff is null then
    return;
  end if;

  update stores set
    name = v_new.name, logo_url = v_new.logo_url, address = v_new.address, phone = v_new.phone,
    business_hours = v_new.business_hours, order_prefix = v_new.order_prefix,
    pickup_hold_days = v_new.pickup_hold_days, pickup_message_template = v_new.pickup_message_template,
    genres = v_new.genres, fax = v_new.fax
  where id = p_store;
  perform private.audit(p_store, 'store.update', 'stores', p_store, v_diff);
end $$;

create or replace function export_store_dataset(p_store uuid, p_kind text)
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
        'book_code', b.book_code, 'title', b.title, 'qty', i.qty, 'list_price', i.list_price,
        'purchase_rate', i.purchase_rate, 'unit_cost', i.unit_cost, 'canceled_at', r.canceled_at,
        'cancel_reason', r.cancel_reason)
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
  elsif p_kind = 'purchase_orders' then
    return query
      select jsonb_build_object(
        'po_no', p.po_no, 'status', p.status, 'supplier', sp.name, 'ordered_at', p.ordered_at,
        'expected_at', p.expected_at, 'memo', p.memo, 'canceled_at', p.canceled_at, 'cancel_reason', p.cancel_reason,
        'book_code', b.book_code, 'isbn13', b.isbn13, 'title', b.title, 'list_price', i.list_price,
        'qty', i.qty, 'item_memo', i.memo)
        from purchase_orders p
        join suppliers sp on sp.store_id = p.store_id and sp.id = p.supplier_id
        left join purchase_order_items i on i.store_id = p.store_id and i.po_id = p.id
        left join books b on b.store_id = i.store_id and b.id = i.book_id
       where p.store_id = p_store order by p.created_at, p.po_no, i.line_no;
  else
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
end $$;

create or replace function purge_closed_store(p_store uuid)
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
  delete from purchase_order_items  where store_id = p_store;
  delete from purchase_orders       where store_id = p_store;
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

  update stores set address = null, phone = null, fax = null, business_hours = null, logo_url = null, purged_at = now()
   where id = p_store;
  update subscriptions set billing_customer_key = null, payment_method_label = null where store_id = p_store;
  insert into audit_logs (store_id, action, target_table, target_id) values (p_store, 'store.purge', 'stores', p_store);
end $$;

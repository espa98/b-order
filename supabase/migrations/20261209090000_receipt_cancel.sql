-- 입고 전표 취소 (F-BOOK-05). 저장한 전표는 고치지 않고 취소한 뒤 다시 등록한다.
-- · 취소는 대표만. 전표로 늘어난 매입율별 재고(로트)와 보유를 되돌리고, 재고 이력에 "조정(입고 오류)"으로 남긴다.
-- · 되돌린 결과는 음수가 될 수 있다(BR-13, 화면에서 W-NEG 경고). 예약은 건드리지 않는다.
-- · 최근 매입가(last_cost)는 취소되지 않은 마지막 입고로 다시 정한다. 이동평균 매입가는 되돌리지 않는다.
-- · 취소한 전표는 남겨 두고(취소 표시) 매입처별 입고 집계에서 뺀다.

alter table receipts
  add column canceled_at   timestamptz,
  add column canceled_by   uuid references profiles(id),
  add column cancel_reason text,
  add constraint receipts_cancel_check check ((canceled_at is null) = (cancel_reason is null));

create function cancel_receipt(p_receipt uuid, p_reason text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_receipt receipts%rowtype;
  v_reason  text := private.clean(p_reason);
  v_move    record;
  v_lot     uuid;
  v_on_hand integer;
begin
  select * into v_receipt from receipts where id = p_receipt;
  perform private.require_writer(v_receipt.store_id, true);
  if v_reason is null or length(v_reason) > 200 then
    raise exception 'REASON_REQUIRED' using errcode = '22023';
  end if;

  select * into v_receipt from receipts where id = p_receipt for update;
  if v_receipt.canceled_at is not null then
    raise exception 'RECEIPT_CANCELED';
  end if;

  -- 교착을 피하려고 book_id 순으로 잠근다
  perform 1 from books b
   where b.store_id = v_receipt.store_id
     and b.id in (select book_id from receipt_items where receipt_id = p_receipt)
   order by b.id for update;

  for v_move in
    select m.book_id, m.lot_id, m.qty_delta
      from stock_movements m
     where m.store_id = v_receipt.store_id and m.receipt_id = p_receipt and m.type = 'receive'
     order by m.book_id, m.created_at, m.id
  loop
    -- 로트 도입 전 입고는 그 재고가 옮겨 간 '매입율 미정' 로트에서 뺀다
    v_lot := coalesce(v_move.lot_id, private.lot_for(v_receipt.store_id, v_move.book_id, null));
    v_on_hand := private.move_lot(v_lot, -v_move.qty_delta);
    insert into stock_movements (store_id, book_id, type, affects, qty_delta, on_hand_after, adjust_reason,
                                 receipt_id, lot_id, memo, actor_id)
    values (v_receipt.store_id, v_move.book_id, 'adjust', 'on_hand', -v_move.qty_delta, v_on_hand, 'receipt_error',
            p_receipt, v_lot, '입고 전표 취소: ' || v_reason, auth.uid());
  end loop;

  update receipts set canceled_at = now(), canceled_by = auth.uid(), cancel_reason = v_reason where id = p_receipt;

  update books b set last_cost = (
      select i.unit_cost from receipt_items i join receipts r on r.id = i.receipt_id
       where i.book_id = b.id and i.unit_cost is not null and r.canceled_at is null
       order by r.received_at desc, r.created_at desc limit 1)
   where b.store_id = v_receipt.store_id
     and b.id in (select book_id from receipt_items where receipt_id = p_receipt);

  perform private.audit(v_receipt.store_id, 'stock.receipt_cancel', 'receipts', p_receipt,
                        jsonb_build_object('reason', v_reason));
  return jsonb_build_object('receipt_id', p_receipt, 'canceled', true);
end $$;

revoke execute on function cancel_receipt(uuid, text) from public, anon;
grant execute on function cancel_receipt(uuid, text) to authenticated, service_role;

-- 매입처별 입고 집계에서 취소한 전표를 뺀다 (20261205100000과 나머지는 같다)
create or replace function sales_by_supplier(p_store uuid, p_from date, p_to date)
returns jsonb
language sql stable set search_path = public as $$
  with i as (
    select r.supplier_id, sum(x.qty) as qty, sum(x.qty * coalesce(x.unit_cost, 0)) as amount
      from receipts r join receipt_items x on x.receipt_id = r.id
     where r.store_id = p_store and r.received_at between p_from and p_to and r.canceled_at is null
     group by r.supplier_id
  ), o as (
    select r.supplier_id, sum(x.qty) as qty, sum(x.qty * coalesce(x.unit_cost, 0)) as amount
      from supplier_returns r join supplier_return_items x on x.supplier_return_id = r.id
     where r.store_id = p_store and r.returned_at between p_from and p_to
     group by r.supplier_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'name', s.name,
           'received_qty', coalesce(i.qty, 0), 'received_amount', coalesce(i.amount, 0),
           'returned_qty', coalesce(o.qty, 0), 'returned_amount', coalesce(o.amount, 0)) order by s.name), '[]')
    from i full join o using (supplier_id)
    join suppliers s on s.id = coalesce(i.supplier_id, o.supplier_id);
$$;

-- 입고 내보내기에 정가·매입율·취소 표시를 더한다 (20261206090000과 나머지는 같다)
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
  else
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
end $$;

-- 완료할 때의 부족 판정을 "보유"에서 "보유 − 다른 주문의 예약"으로 바꾼다.
-- 다른 손님에게 예약된 책은 확인(p_allow_negative) 없이 팔지 않는다.
-- NEEDS_PRESALE_CONFIRM의 detail에 reserved_others를 더한다. sales.presale은 지금처럼 보유가 음수가 되는 판매만.
-- create or replace라 앞 마이그레이션에서 준 실행 권한은 유지된다.
create or replace function complete_order(
  p_order uuid, p_payment_method payment_method, p_paid_amount integer default null, p_allow_negative boolean default false)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_order    orders%rowtype;
  v_sale     sales%rowtype;
  v_item     order_items%rowtype;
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
  if p_payment_method is null or p_paid_amount < 0 then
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
          p_payment_method, v_presale, auth.uid())
  returning * into v_sale;

  perform private.move_order(p_order, 'completed');
  update customers set total_orders = total_orders + 1, total_amount = total_amount + v_sale.amount, last_order_at = now()
   where id = v_order.customer_id;

  perform private.audit(v_order.store_id, 'order.complete', 'orders', p_order, jsonb_build_object(
    'sale_id', v_sale.id, 'amount', v_sale.amount, 'paid_amount', v_sale.paid_amount, 'presale', v_sale.presale,
    'confirmed_shortage', v_shortage));
  return jsonb_build_object('sale_id', v_sale.id, 'amount', v_sale.amount, 'presale', v_sale.presale, 'created', true);
end $$;

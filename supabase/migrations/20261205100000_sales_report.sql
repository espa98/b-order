-- 9단계: 판매 통계 (F-SALE-01, R-01, B-01 순매출)
-- security invoker: 호출자의 RLS가 그대로 적용된다(다른 서점은 0, 매입처 반품은 대표만 보인다).
-- jsonb 한 값으로 돌려줘 PostgREST의 1,000행 제한에 잘리지 않게 한다. 날짜는 서울 기준, 양끝 포함.
-- 순매출 = 판매 금액 합계(판매일 기준) − 환불 합계(환불일 기준)

create function sales_summary(p_store uuid, p_from date, p_to date)
returns jsonb
language sql stable set search_path = public as $$
  with s as (
    select id, order_id, amount from sales
     where store_id = p_store
       and sold_at >= p_from::timestamp at time zone 'Asia/Seoul'
       and sold_at <  (p_to + 1)::timestamp at time zone 'Asia/Seoul'
  ), t as (
    select
      (select count(*) from s) as sale_count,
      (select coalesce(sum(i.quantity), 0) from s join order_items i on i.order_id = s.order_id) as qty,
      (select coalesce(sum(amount), 0) from s) as sales_amount,
      (select coalesce(sum(refund_amount), 0) from returns
        where store_id = p_store
          and created_at >= p_from::timestamp at time zone 'Asia/Seoul'
          and created_at <  (p_to + 1)::timestamp at time zone 'Asia/Seoul') as refund_amount
  )
  select jsonb_build_object('sale_count', sale_count, 'qty', qty, 'sales_amount', sales_amount,
                            'refund_amount', refund_amount, 'net_amount', sales_amount - refund_amount)
    from t;
$$;

-- 일(p_unit = 'day') 또는 월('month') 막대. 기간 안의 빈 날·달도 0으로 채운다.
create function sales_by_period(p_store uuid, p_from date, p_to date, p_unit text)
returns jsonb
language sql stable set search_path = public as $$
  with buckets as (
    select g::date as bucket
      from generate_series(
             date_trunc(case when p_unit = 'month' then 'month' else 'day' end, p_from::timestamp),
             p_to::timestamp,
             case when p_unit = 'month' then interval '1 month' else interval '1 day' end) g
     where p_to - p_from <= 3660
  ), s as (
    select date_trunc(case when p_unit = 'month' then 'month' else 'day' end, sold_at at time zone 'Asia/Seoul')::date as bucket,
           count(*) as sale_count, sum(amount) as sales_amount,
           sum((select sum(i.quantity) from order_items i where i.order_id = sales.order_id)) as qty
      from sales
     where store_id = p_store
       and sold_at >= p_from::timestamp at time zone 'Asia/Seoul'
       and sold_at <  (p_to + 1)::timestamp at time zone 'Asia/Seoul'
     group by 1
  ), r as (
    select date_trunc(case when p_unit = 'month' then 'month' else 'day' end, created_at at time zone 'Asia/Seoul')::date as bucket,
           sum(refund_amount) as refund_amount
      from returns
     where store_id = p_store
       and created_at >= p_from::timestamp at time zone 'Asia/Seoul'
       and created_at <  (p_to + 1)::timestamp at time zone 'Asia/Seoul'
     group by 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'bucket', b.bucket,
           'sale_count', coalesce(s.sale_count, 0), 'qty', coalesce(s.qty, 0),
           'sales_amount', coalesce(s.sales_amount, 0), 'refund_amount', coalesce(r.refund_amount, 0),
           'net_amount', coalesce(s.sales_amount, 0) - coalesce(r.refund_amount, 0)) order by b.bucket), '[]')
    from buckets b left join s using (bucket) left join r using (bucket);
$$;

-- 도서별: 판매 권수·매출·마진(이동평균 매입가가 있는 도서만, 없으면 null). 반품 권수는 환불일 기준.
-- 환불액은 도서별로 나뉘어 저장되지 않아 매출·마진은 환불 전 금액이다.
create function sales_by_book(p_store uuid, p_from date, p_to date)
returns jsonb
language sql stable set search_path = public as $$
  with s as (
    select i.book_id, sum(i.quantity) as qty, sum(i.quantity * i.unit_price) as amount
      from sales x join order_items i on i.order_id = x.order_id
     where x.store_id = p_store
       and x.sold_at >= p_from::timestamp at time zone 'Asia/Seoul'
       and x.sold_at <  (p_to + 1)::timestamp at time zone 'Asia/Seoul'
     group by i.book_id
  ), r as (
    select book_id, sum(quantity) as returned_qty
      from returns
     where store_id = p_store
       and created_at >= p_from::timestamp at time zone 'Asia/Seoul'
       and created_at <  (p_to + 1)::timestamp at time zone 'Asia/Seoul'
     group by book_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'book_code', b.book_code, 'title', b.title, 'variant_label', b.variant_label,
           'qty', coalesce(s.qty, 0), 'returned_qty', coalesce(r.returned_qty, 0), 'amount', coalesce(s.amount, 0),
           'margin', s.amount - s.qty * b.avg_cost)
         order by coalesce(s.qty, 0) desc, coalesce(s.amount, 0) desc, b.book_code), '[]')
    from s full join r using (book_id)
    join books b on b.id = coalesce(s.book_id, r.book_id);
$$;

create function sales_by_channel(p_store uuid, p_from date, p_to date)
returns jsonb
language sql stable set search_path = public as $$
  with s as (
    select o.channel, count(*) as sale_count, sum(x.amount) as amount,
           sum((select sum(i.quantity) from order_items i where i.order_id = x.order_id)) as qty
      from sales x join orders o on o.id = x.order_id
     where x.store_id = p_store
       and x.sold_at >= p_from::timestamp at time zone 'Asia/Seoul'
       and x.sold_at <  (p_to + 1)::timestamp at time zone 'Asia/Seoul'
     group by o.channel
  )
  select coalesce(jsonb_agg(jsonb_build_object('channel', channel, 'sale_count', sale_count, 'qty', qty, 'amount', amount)
                            order by sale_count desc, channel), '[]')
    from s;
$$;

-- 매입처별: 입고(입고일)·반품(반품 전표의 반품일) 수량과 금액
create function sales_by_supplier(p_store uuid, p_from date, p_to date)
returns jsonb
language sql stable set search_path = public as $$
  with i as (
    select r.supplier_id, sum(x.qty) as qty, sum(x.qty * coalesce(x.unit_cost, 0)) as amount
      from receipts r join receipt_items x on x.receipt_id = r.id
     where r.store_id = p_store and r.received_at between p_from and p_to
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

revoke execute on function
  sales_summary(uuid, date, date), sales_by_period(uuid, date, date, text), sales_by_book(uuid, date, date),
  sales_by_channel(uuid, date, date), sales_by_supplier(uuid, date, date)
  from public, anon;
grant execute on function
  sales_summary(uuid, date, date), sales_by_period(uuid, date, date, text), sales_by_book(uuid, date, date),
  sales_by_channel(uuid, date, date), sales_by_supplier(uuid, date, date)
  to authenticated, service_role;

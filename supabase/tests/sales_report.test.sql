-- 판매 통계 (F-SALE-01). 다른 데이터와 겹치지 않게 2001년 날짜로 넣는다.
begin;
set local search_path = public, extensions;
select plan(10);

\set store_a '''a0000000-0000-4000-8000-00000000000a'''
\set owner_a '''10000000-0000-4000-8000-000000000002'''

insert into books (id, store_id, book_code, title, price, avg_cost, created_by)
values ('e0000000-0000-4000-8000-000000000011', :store_a, 'T9-S1', '원가 있는 책', 10000, 6000, :owner_a),
       ('e0000000-0000-4000-8000-000000000012', :store_a, 'T9-S2', '원가 없는 책', 5000, null, :owner_a);
insert into orders (id, store_id, order_no, customer_id, channel, status, idempotency_key, created_by)
select v.id::uuid, :store_a, v.no, (select id from customers where store_id = :store_a order by phone_normalized limit 1),
       v.channel::order_channel, 'completed', gen_random_uuid(), :owner_a
  from (values ('c0000000-0000-4000-8000-000000000011', 'T9-S-1', 'visit'),
               ('c0000000-0000-4000-8000-000000000012', 'T9-S-2', 'phone')) v(id, no, channel);
insert into order_items (store_id, order_id, book_id, quantity, unit_price) values
  (:store_a, 'c0000000-0000-4000-8000-000000000011', 'e0000000-0000-4000-8000-000000000011', 2, 10000),
  (:store_a, 'c0000000-0000-4000-8000-000000000012', 'e0000000-0000-4000-8000-000000000012', 1, 5000);
-- 서울 2001-03-01 00:30 (UTC로는 2월 28일), 2001-03-31 23:30
insert into sales (id, store_id, order_id, amount, payment_method, sold_at, actor_id) values
  ('f0000000-0000-4000-8000-000000000011', :store_a, 'c0000000-0000-4000-8000-000000000011', 20000, 'card',
   '2001-02-28 15:30+00', :owner_a),
  ('f0000000-0000-4000-8000-000000000012', :store_a, 'c0000000-0000-4000-8000-000000000012', 5000, 'cash',
   '2001-03-31 23:30+09', :owner_a);
insert into returns (store_id, sale_id, book_id, quantity, refund_amount, reason, actor_id, created_at)
values (:store_a, 'f0000000-0000-4000-8000-000000000011', 'e0000000-0000-4000-8000-000000000011', 1, 10000, '파본',
        :owner_a, '2001-03-02 12:00+09');

select tests.login_as('staff-a@b-order.test');
select is(sales_summary(:store_a, '2001-03-01', '2001-03-31'),
  '{"sale_count":2,"qty":3,"sales_amount":25000,"refund_amount":10000,"net_amount":15000}'::jsonb,
  '서울 날짜 양끝 포함, 순매출 = 판매 − 환불');
select is(jsonb_array_length(sales_by_period(:store_a, '2001-03-01', '2001-03-31', 'day')), 31, '빈 날도 채운다');
select is(sales_by_period(:store_a, '2001-03-01', '2001-03-31', 'day')->1->>'net_amount', '-10000', '환불만 있는 날은 음수');
select is(sales_by_period(:store_a, '2001-01-15', '2001-03-31', 'month')->2,
  '{"bucket":"2001-03-01","sale_count":2,"qty":3,"sales_amount":25000,"refund_amount":10000,"net_amount":15000}'::jsonb,
  '월 막대');
select is(sales_by_book(:store_a, '2001-03-01', '2001-03-31')->0,
  '{"book_code":"T9-S1","title":"원가 있는 책","variant_label":null,"qty":2,"returned_qty":1,"amount":20000,"margin":8000}'::jsonb,
  '도서별 마진 = 매출 − 권수 × 평균 매입가');
select is(sales_by_book(:store_a, '2001-03-01', '2001-03-31')->1->'margin', 'null'::jsonb, '매입가 없으면 마진 없음');
select is(jsonb_array_length(sales_by_channel(:store_a, '2001-03-01', '2001-03-31')), 2, '경로별');
select tests.logout();

-- 서점 간 격리
select tests.login_as('owner-b@b-order.test');
select is(sales_summary(:store_a, '2001-03-01', '2001-03-31')->>'sales_amount', '0', '다른 서점 합계는 0');
select is(sales_by_book(:store_a, '2001-03-01', '2001-03-31'), '[]'::jsonb, '다른 서점 도서별 0건');
select tests.logout();

select ok(not has_function_privilege('anon', 'sales_summary(uuid,date,date)', 'execute'), 'anon 실행 불가');

select * from finish();
rollback;

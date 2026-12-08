-- 6단계 주문·판매 DB 함수 (F-ORD, BR-08·11). 이 파일이 만든 도서·고객으로만 검사한다.
-- 동시 등록(두 세션)은 e2e/order-concurrency.spec.ts가 실제로 겹쳐 호출해 검사한다.
-- 여기서는 같은 순서를 두 직원으로 이어서 실행한다(도서 행 잠금 때문에 동시 실행도 이 순서가 된다).
begin;
set local search_path = public, extensions;
select plan(61);

create temporary table ids (key text primary key, id uuid);
grant all on ids to authenticated;
insert into ids values
  ('store', 'a0000000-0000-4000-8000-00000000000a'),
  ('store_b', 'b0000000-0000-4000-8000-00000000000b');
insert into ids select 'sup', id from suppliers where store_id = (select id from ids where key = 'store') and name = '한빛총판';
insert into ids select 'owner', id from auth.users where email = 'owner-a@b-order.test';

create function pg_temp.v(p_key text) returns uuid language sql as 'select id from ids where key = p_key';
insert into customers (id, store_id, name, phone_normalized)
select gen_random_uuid(), pg_temp.v('store'), n, p from (values ('주문시험1', '01099990001'), ('주문시험2', '01099990002')) v(n, p);
insert into ids select 'c1', id from customers where phone_normalized = '01099990001' and store_id = pg_temp.v('store');
insert into ids select 'c2', id from customers where phone_normalized = '01099990002' and store_id = pg_temp.v('store');

create function pg_temp.book(p_key text) returns text language sql as
  $$ select on_hand_qty || '/' || reserved_qty from books where id = pg_temp.v(p_key) $$;
create function pg_temp.items(p_key text, p_qty int) returns jsonb language sql as
  $$ select jsonb_build_array(jsonb_build_object('book_id', pg_temp.v(p_key), 'quantity', p_qty)) $$;
create function pg_temp.order(p_key text, p_qty int, p_idem uuid default gen_random_uuid(), p_customer text default 'c1')
returns jsonb language sql as
  $$ select create_order(pg_temp.v('store'), pg_temp.v(p_customer), pg_temp.items(p_key, p_qty), 'phone', p_idem) $$;
create function pg_temp.keep(p_key text, p_order jsonb) returns text language sql as
  $$ insert into ids values (p_key, (p_order->>'order_id')::uuid) returning (p_order->>'status') $$;
create function pg_temp.receive(p_key text, p_qty int) returns jsonb language sql as
  $$ select receive_stock(pg_temp.v('store'), pg_temp.v('sup'),
       jsonb_build_array(jsonb_build_object('book_id', pg_temp.v(p_key), 'qty', p_qty)), gen_random_uuid()) $$;
create function pg_temp.status(p_key text) returns text language sql as
  $$ select status::text from orders where id = pg_temp.v(p_key) $$;

select ok(not has_function_privilege('anon', 'create_order(uuid,uuid,jsonb,order_channel,uuid,text,uuid)', 'execute')
          and not has_function_privilege('anon', 'complete_order(uuid,payment_method,integer,boolean,jsonb)', 'execute'),
  'anon은 주문 함수를 실행할 수 없다');

select tests.login_as('staff-a@b-order.test');
insert into ids select k, (select id from create_book(pg_temp.v('store'), jsonb_build_object('title', '주문시험 ' || k, 'price', 10000)))
from unnest(array['a', 'p', 'r']) k;
select pg_temp.receive('a', 1);

-- ------------------------------------------------------- 등록과 예약
create temporary table t (k uuid, usage int);
insert into t select gen_random_uuid(), coalesce((select order_count from usage_counters where store_id = pg_temp.v('store')
  and month = to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM')), 0);

select is(pg_temp.keep('o1', pg_temp.order('a', 1, (select k from t))), 'confirmed', '가용 1권: 첫 주문은 확인');
select tests.logout();
select tests.login_as('owner-a@b-order.test');
select is(pg_temp.keep('o2', pg_temp.order('a', 1)), 'awaiting_stock', '같은 도서 두 번째 주문은 입고대기');
select is(pg_temp.book('a'), '1/1', '등록만으로는 보유가 줄거나 음수가 되지 않는다');
select tests.logout();
select tests.login_as('staff-a@b-order.test');

select is((pg_temp.order('a', 1, (select k from t)))->>'order_id', pg_temp.v('o1')::text, '같은 멱등 키는 기존 주문을 돌려준다');
select is((select order_count from usage_counters where store_id = pg_temp.v('store')
           and month = to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM')),
  (select usage + 2 from t), '사용량(주문 수)은 새 주문만 센다');
select matches((select order_no from orders where id = pg_temp.v('o1')),
  '^OB-' || to_char(now() at time zone 'Asia/Seoul', 'YYMMDD') || '-\d{3,}$', '주문번호 형식');
select is(
  (select substring(order_no from '\d+$')::int from orders where id = pg_temp.v('o2')),
  (select substring(order_no from '\d+$')::int + 1 from orders where id = pg_temp.v('o1')), '일련번호는 1씩 늘어난다');
select results_eq(
  $$ select to_status::text from order_events where order_id = pg_temp.v('o1') order by (to_status = 'received') desc $$,
  array['received', 'confirmed'], '처리 이력: 접수 → 확인');
select throws_ok($$ select create_order(pg_temp.v('store'), pg_temp.v('c1'), '[]', 'phone', gen_random_uuid()) $$,
  'P0001', 'NO_ITEMS', '품목이 없으면 거절');
select throws_ok($$ select pg_temp.order('a', 100) $$, '22023', 'INVALID_INPUT', '수량은 1~99');

-- ------------------------------------------------------- 상태 전이
select throws_ok($$ select set_order_status(pg_temp.v('o2'), 'ready') $$, 'P0001', 'NOT_FULLY_RESERVED', '전량 예약이 아니면 수령가능 불가');
select throws_ok($$ select set_order_status(pg_temp.v('o1'), 'awaiting_stock') $$, 'P0001', 'INVALID_TRANSITION', '확인 → 입고대기는 없는 전이');
select throws_ok($$ select set_order_status(pg_temp.v('o1'), 'completed') $$, 'P0001', 'INVALID_TRANSITION', '완료는 complete_order로만');
select throws_ok($$ select set_order_status(pg_temp.v('o1'), 'canceled') $$, 'P0001', 'INVALID_TRANSITION', '취소는 cancel_order로만');
select lives_ok($$ select set_order_status(pg_temp.v('o1'), 'ready') $$, '확인 → 수령가능');
select ok((select ready_at is not null from orders where id = pg_temp.v('o1')), 'ready_at 기록');
select throws_ok($$ select reserve_for_order(pg_temp.v('o1')) $$, 'P0001', 'INVALID_TRANSITION', '수령가능 주문은 예약 시도 대상이 아니다');

-- ------------------------------------------------------- 취소: 예약 해제
select is((cancel_order(pg_temp.v('o1'), '고객 요청'))->>'released', '1', '취소하면 예약을 푼다');
select is(pg_temp.book('a'), '1/0', '취소 후 예약 0');
select throws_ok($$ select cancel_order(pg_temp.v('o1'), '또') $$, 'P0001', 'INVALID_TRANSITION', '취소한 주문은 다시 취소할 수 없다');
select is(reserve_for_order(pg_temp.v('o2')), '{"reserved": 1, "shortage": 0, "status": "confirmed"}'::jsonb,
  '풀린 재고를 입고대기 주문에 예약하면 확인');

-- ------------------------------------------------------- 입고 전 판매
select is(pg_temp.keep('op', pg_temp.order('p', 1)), 'awaiting_stock', '보유 0 도서는 입고대기');
select throws_ok($$ select complete_order(pg_temp.v('op'), 'cash') $$, 'P0001', 'NEEDS_PRESALE_CONFIRM', '확인 없이는 입고 전 판매 불가');
select is(pg_temp.book('p'), '0/0', '거절하면 아무것도 바뀌지 않는다');
select is((complete_order(pg_temp.v('op'), 'cash', 9000, true))->>'presale', 'true', '확인하면 입고 전 판매로 완료');
select is(pg_temp.book('p'), '-1/0', '보유 -1');
select ok((select negative_since is not null from books where id = pg_temp.v('p')), 'negative_since 기록');
select is((complete_order(pg_temp.v('op'), 'card', null, true))->>'created', 'false', '다시 완료해도 같은 판매를 돌려준다');
select results_eq($$ select count(*)::int, min(paid_amount), min(payment_method::text), bool_and(presale) from sales where order_id = pg_temp.v('op') $$,
  $$ values (1, 9000, 'cash'::text, true) $$, '판매 1건, 처음 값 유지');
select is(pg_temp.book('p'), '-1/0', '차감은 한 번');
select pg_temp.receive('p', 3);
select is(pg_temp.book('p'), '2/0', '-1에서 3권 입고 → 2');
select results_eq($$ select total_orders, total_amount from customers where id = pg_temp.v('c1') $$,
  $$ values (1, 10000) $$, '고객 누적 갱신');
select throws_ok($$ select cancel_order(pg_temp.v('op'), '취소') $$, 'P0001', 'ORDER_COMPLETED', '완료 주문은 취소 대신 반품');

-- ------------------------------------------------------- 반품
select pg_temp.receive('r', 3);
select is(pg_temp.keep('or', pg_temp.order('r', 3, gen_random_uuid(), 'c2')), 'confirmed', '3권 예약');
insert into ids select 'sale', (complete_order(pg_temp.v('or'), 'transfer')->>'sale_id')::uuid;
select is(pg_temp.book('r'), '0/0', '완료: 보유와 예약이 함께 줄어든다');

create function pg_temp.ret(p_qty int, p_restock int, p_refund int, p_idem uuid default gen_random_uuid()) returns jsonb language sql as
  $$ select return_sale(pg_temp.v('sale'),
       jsonb_build_array(jsonb_build_object('book_id', pg_temp.v('r'), 'quantity', p_qty, 'restock_qty', p_restock)),
       p_refund, '파손', p_idem) $$;

select throws_ok($$ select pg_temp.ret(1, 1, 100) $$, '42501', 'FORBIDDEN', '직원은 return_sale 불가');
select throws_ok($$ select merge_customers(pg_temp.v('c2'), pg_temp.v('c1')) $$, '42501', 'FORBIDDEN', '직원은 병합 불가');
select tests.logout();
select tests.login_as('owner-a@b-order.test');
select throws_ok($$ select pg_temp.ret(4, 0, 0) $$, 'P0001', 'RETURN_QTY_EXCEEDED', '판매 수량보다 많이 반품할 수 없다');
select throws_ok($$ select pg_temp.ret(1, 0, 99999) $$, 'P0001', 'REFUND_EXCEEDED', '판매 금액보다 많이 환불할 수 없다');
create temporary table once (k uuid);
insert into once values (gen_random_uuid());
select is((pg_temp.ret(2, 1, 15000, (select k from once)))->>'status', 'completed', '부분 반품은 완료 유지');
select pg_temp.ret(2, 1, 15000, (select k from once));
select is(pg_temp.book('r'), '1/0', '재입고분(1권)만, 같은 요청은 한 번만 늘어난다');
select throws_ok($$ select pg_temp.ret(2, 0, 0) $$, 'P0001', 'RETURN_QTY_EXCEEDED', '누적 반품 수량도 넘을 수 없다');
select is((pg_temp.ret(1, 0, 10000))->>'status', 'returned', '전량 반품이면 반품 상태');
select is_empty(
  $$ select b.id from books b left join stock_movements m on m.book_id = b.id and m.affects = 'on_hand'
     where b.id in (pg_temp.v('a'), pg_temp.v('p'), pg_temp.v('r'))
     group by b.id, b.on_hand_qty having b.on_hand_qty <> coalesce(sum(m.qty_delta), 0) $$,
  '반품 후 보유 = 이력 합계');
select is_empty(
  $$ select b.id from books b
     where b.id in (pg_temp.v('a'), pg_temp.v('p'), pg_temp.v('r'))
       and b.reserved_qty <> coalesce((select sum(i.reserved_qty) from order_items i where i.book_id = b.id), 0) $$,
  '예약 = 품목 예약 합계');
select results_eq($$ select total_orders, total_amount from customers where id = pg_temp.v('c2') $$,
  $$ values (0, 5000) $$, '반품은 고객 누적에서 뺀다');

-- ------------------------------------------------------- 병합
select lives_ok($$ select merge_customers(pg_temp.v('c2'), pg_temp.v('c1')) $$, '대표는 고객을 병합한다');
select results_eq(
  $$ select (select merged_into from customers where id = pg_temp.v('c2')),
            (select count(*)::int from orders where customer_id = pg_temp.v('c2')),
            (select total_amount from customers where id = pg_temp.v('c1')) $$,
  $$ values (pg_temp.v('c1'), 0, 15000) $$, '주문과 누적이 남긴 고객으로 옮겨진다');
select throws_ok($$ select merge_customers(pg_temp.v('c2'), pg_temp.v('c1')) $$, 'P0001', 'ALREADY_MERGED', '병합한 고객은 다시 병합할 수 없다');

-- ------------------------------------------------------- 읽기 전용 서점 (BR-08)
select pg_temp.receive('a', 2);
select pg_temp.keep('ro_ready', pg_temp.order('a', 1));
select set_order_status(pg_temp.v('ro_ready'), 'ready');
select pg_temp.keep('ro_confirmed', pg_temp.order('a', 1));
select tests.logout();
update stores set status = 'read_only' where id = pg_temp.v('store');
select tests.login_as('staff-a@b-order.test');
select throws_ok($$ select pg_temp.order('a', 1) $$, '42501', 'STORE_READ_ONLY', '읽기 전용: create_order 거절');
select throws_ok($$ select complete_order(pg_temp.v('ro_confirmed'), 'cash') $$, '42501', 'STORE_READ_ONLY', '읽기 전용: 확인 주문은 완료 불가');
select is((complete_order(pg_temp.v('ro_ready'), 'cash'))->>'created', 'true', '읽기 전용: 수령가능 주문 완료 허용');
select tests.logout();
update stores set status = 'active' where id = pg_temp.v('store');

-- ------------------------------------------------------- 다른 주문의 예약
select tests.login_as('staff-a@b-order.test');
insert into ids select 'h', (select id from create_book(pg_temp.v('store'), '{"title":"주문시험 h","price":10000}'));
select pg_temp.receive('h', 1);
select pg_temp.keep('mine', pg_temp.order('h', 1));
select pg_temp.keep('other', pg_temp.order('h', 1));
select throws_ok($$ select complete_order(pg_temp.v('other'), 'cash') $$, 'P0001', 'NEEDS_PRESALE_CONFIRM',
  '보유가 있어도 다른 주문에 예약된 책은 확인이 필요하다');
select is(pg_temp.book('h') || ' ' || pg_temp.status('mine') || ' ' || pg_temp.status('other'),
  '1/1 confirmed awaiting_stock', '거절하면 아무것도 바뀌지 않는다');
select is((complete_order(pg_temp.v('other'), 'cash', null, true))->>'presale', 'false',
  '확인하면 판매한다. 보유가 음수가 아니면 입고 전 판매가 아니다');
select is(pg_temp.book('h'), '0/1', '다른 주문의 예약은 남는다');
select throws_ok($$ select complete_order(pg_temp.v('mine'), 'cash') $$, 'P0001', 'NEEDS_PRESALE_CONFIRM',
  '책이 먼저 팔린 주문은 보유가 모자라 확인이 필요하다');
select is((complete_order(pg_temp.v('mine'), 'cash', null, true))->>'presale', 'true', '보유가 음수가 되면 입고 전 판매');
select is(pg_temp.book('h'), '-1/0', '예약이 모두 풀리고 보유 -1');
select tests.logout();

-- ------------------------------------------------------- 다른 서점
select tests.login_as('owner-b@b-order.test');
select throws_ok($$ select cancel_order(pg_temp.v('ro_confirmed'), '남의 주문') $$, '42501', 'NOT_FOUND', '다른 서점 주문은 없는 것처럼');
select tests.logout();

select * from finish();
rollback;

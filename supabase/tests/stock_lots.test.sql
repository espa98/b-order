-- 매입율별 재고(로트): 입고·조정·판매·반품. 이 파일이 만든 도서·고객으로만 검사한다.
-- 서점 간 격리는 isolation.test.sql이 store_id 열이 있는 모든 테이블(stock_lots 포함)로 검사한다.
begin;
set local search_path = public, extensions;
select plan(27);

create temporary table ids (key text primary key, id uuid);
grant all on ids to authenticated;
insert into ids values
  ('store', 'a0000000-0000-4000-8000-00000000000a'),
  ('store_b', 'b0000000-0000-4000-8000-00000000000b');
insert into ids select 'sup', id from suppliers where store_id = (select id from ids where key = 'store') and name = '한빛총판';

create function pg_temp.v(p_key text) returns uuid language sql as 'select id from ids where key = p_key';
insert into customers (store_id, name, phone_normalized) values (pg_temp.v('store'), '로트시험', '01099990101');
insert into ids select 'c', id from customers where phone_normalized = '01099990101' and store_id = pg_temp.v('store');

-- 'rate:qty' 목록 (미정은 -)
create function pg_temp.lots(p_key text) returns text language sql as
  $$ select coalesce(string_agg(coalesce(purchase_rate::text, '-') || ':' || qty, ' ' order by purchase_rate nulls first), '')
       from stock_lots where book_id = pg_temp.v(p_key) $$;
create function pg_temp.lot(p_key text, p_rate numeric) returns uuid language sql as
  $$ select id from stock_lots where book_id = pg_temp.v(p_key) and purchase_rate is not distinct from p_rate $$;
create function pg_temp.on_hand(p_key text) returns int language sql as
  $$ select on_hand_qty from books where id = pg_temp.v(p_key) $$;
create function pg_temp.receive(p_items jsonb) returns jsonb language sql as
  $$ select receive_stock(pg_temp.v('store'), pg_temp.v('sup'), p_items, gen_random_uuid()) $$;
create function pg_temp.item(p_key text, p_qty int, p_rate numeric, p_cost int default null) returns jsonb language sql as
  $$ select jsonb_build_object('book_id', pg_temp.v(p_key), 'qty', p_qty, 'purchase_rate', p_rate, 'unit_cost', p_cost) $$;

select tests.login_as('staff-a@b-order.test');
insert into ids select 'x', id from create_book(pg_temp.v('store'), '{"title":"로트 시험","price":15000,"list_price":15000}');

-- ---------------------------------------------------------------- 입고
select pg_temp.receive(jsonb_build_array(pg_temp.item('x', 3, 65), pg_temp.item('x', 2, 70, 10400)));
select is(pg_temp.lots('x'), '65.0:3 70.0:2', '한 전표에 같은 도서를 매입율별로 나눠 입고하면 로트가 따로 생긴다');
select is(pg_temp.on_hand('x'), 5, '도서 보유는 로트 합계');
select results_eq(
  $$ select purchase_rate, list_price, unit_cost from receipt_items where book_id = pg_temp.v('x') order by purchase_rate $$,
  $$ values (65.0::numeric, 15000, 9750), (70.0::numeric, 15000, 10400) $$,
  '입고 품목에 정가·매입율이 남고, 단가를 비우면 정가 × 매입율');
select is((select count(*)::int from stock_movements where book_id = pg_temp.v('x') and type = 'receive' and lot_id is not null), 2,
  '입고 이력에 로트가 남는다');
select throws_ok($$ select pg_temp.receive(jsonb_build_array(pg_temp.item('x', 1, 101))) $$, '22023', 'INVALID_INPUT',
  '매입율은 0~100');
select pg_temp.receive(jsonb_build_array(pg_temp.item('x', 1, 65)));
select is(pg_temp.lots('x'), '65.0:4 70.0:2', '같은 매입율 입고는 그 로트에 더한다');

-- ---------------------------------------------------------------- 직접 수정 불가·조회
select throws_ok($$ update stock_lots set qty = 100 $$, '42501', null, '로트 수량은 테이블로 직접 바꿀 수 없다');
select is((select count(*)::int from stock_lots where book_id = pg_temp.v('x')), 2, '직원은 자기 서점 로트를 본다');

-- ---------------------------------------------------------------- 조정 (대표)
select tests.logout();
select tests.login_as('owner-a@b-order.test');
select throws_ok($$ select adjust_stock(pg_temp.v('x'), -1, 'damage_loss', gen_random_uuid()) $$, 'P0001', 'LOT_REQUIRED',
  '로트가 2개 이상이면 조정할 매입율을 골라야 한다');
select is((adjust_stock(pg_temp.v('x'), -3, 'damage_loss', gen_random_uuid(), p_lot => pg_temp.lot('x', 70)))->>'on_hand', '3',
  '고른 로트를 조정하고 도서 보유도 바뀐다');
select is(pg_temp.lots('x'), '65.0:4 70.0:-1', '고른 매입율 로트는 음수가 될 수 있다');
select throws_ok($$ select adjust_stock(pg_temp.v('x'), -1, 'damage_loss', gen_random_uuid(), p_lot => gen_random_uuid()) $$,
  'P0001', 'NOT_FOUND', '그 도서의 로트가 아니면 거절');
select pg_temp.receive(jsonb_build_array(pg_temp.item('x', 2, 70)));
select is(pg_temp.lots('x'), '65.0:4 70.0:1', '같은 매입율 입고가 음수를 먼저 메운다');
select is(pg_temp.on_hand('x'), 5, '보유 = 로트 합계');

-- ---------------------------------------------------------------- 판매
insert into ids select 'o1', (create_order(pg_temp.v('store'), pg_temp.v('c'),
  jsonb_build_array(jsonb_build_object('book_id', pg_temp.v('x'), 'quantity', 3)), 'visit', gen_random_uuid())->>'order_id')::uuid;
select throws_ok($$ select complete_order(pg_temp.v('o1'), 'cash') $$, 'P0001', 'LOT_REQUIRED',
  '매입율이 다른 재고가 있으면 판매할 매입율을 골라야 한다');
select throws_ok($$ select complete_order(pg_temp.v('o1'), 'cash', p_lots => jsonb_build_array(
    jsonb_build_object('book_id', pg_temp.v('x'), 'lot_id', pg_temp.lot('x', 65), 'qty', 2))) $$,
  'P0001', 'LOT_QTY_MISMATCH', '고른 수량의 합이 주문 수량과 다르면 거절');
select throws_ok($$ select complete_order(pg_temp.v('o1'), 'cash', p_lots => jsonb_build_array(
    jsonb_build_object('book_id', pg_temp.v('x'), 'lot_id', pg_temp.lot('x', 65), 'qty', 2),
    jsonb_build_object('book_id', pg_temp.v('x'), 'lot_id', gen_random_uuid(), 'qty', 1))) $$,
  'P0001', 'NOT_FOUND', '그 도서의 로트가 아니면 고를 수 없다');
select is((complete_order(pg_temp.v('o1'), 'cash', p_lots => jsonb_build_array(
    jsonb_build_object('book_id', pg_temp.v('x'), 'lot_id', pg_temp.lot('x', 65), 'qty', 1),
    jsonb_build_object('book_id', pg_temp.v('x'), 'lot_id', pg_temp.lot('x', 70), 'qty', 2))))->>'created', 'true',
  '매입율별로 나눠 판매');
select is(pg_temp.lots('x'), '65.0:3 70.0:-1', '고른 로트에서 빠지고, 고른 로트는 음수가 될 수 있다');
select is(pg_temp.on_hand('x'), 2, '도서 보유도 판매 수량만큼 준다');
select is((select count(*)::int from stock_movements where order_id = pg_temp.v('o1') and type = 'sale' and lot_id is not null), 2,
  '판매 이력은 로트별로 남는다');

-- ---------------------------------------------------------------- 반품
insert into ids select 'sale', id from sales where order_id = pg_temp.v('o1');
select return_sale(pg_temp.v('sale'), jsonb_build_array(jsonb_build_object('book_id', pg_temp.v('x'), 'quantity', 1, 'restock_qty', 1)),
                   0, '테스트', gen_random_uuid());
select is(pg_temp.lots('x'), '65.0:3 70.0:0', '다시 팔 수 있는 반품은 그 주문에서 가장 많이 판 로트로 돌아간다');

-- ---------------------------------------------------------------- 로트가 하나뿐이면 고르지 않아도 된다
insert into ids select 'y', id from create_book(pg_temp.v('store'), '{"title":"로트 시험 2","price":10000}');
select pg_temp.receive(jsonb_build_array(pg_temp.item('y', 2, null, 7000)));
select is(pg_temp.lots('y'), '-:2', '매입율 없이 입고하면 매입율 미정 로트');
insert into ids select 'o2', (create_order(pg_temp.v('store'), pg_temp.v('c'),
  jsonb_build_array(jsonb_build_object('book_id', pg_temp.v('y'), 'quantity', 3)), 'visit', gen_random_uuid())->>'order_id')::uuid;
select is((complete_order(pg_temp.v('o2'), 'cash', null, true))->>'created', 'true', '로트가 하나면 고르지 않고 판매');
select is(pg_temp.lots('y'), '-:-1', '그 로트에서 빠지고 음수가 될 수 있다');
select is((adjust_stock(pg_temp.v('y'), 1, 'stock_count', gen_random_uuid()))->>'on_hand', '0', '로트가 하나면 조정도 고르지 않는다');

-- ---------------------------------------------------------------- 권한
select ok(not has_function_privilege('anon', 'adjust_stock(uuid,integer,adjust_reason,uuid,uuid,text,uuid)', 'execute')
          and not has_function_privilege('anon', 'complete_order(uuid,payment_method,integer,boolean,jsonb)', 'execute'),
  'anon은 로트를 바꾸는 함수를 실행할 수 없다');

select tests.logout();
select * from finish();
rollback;

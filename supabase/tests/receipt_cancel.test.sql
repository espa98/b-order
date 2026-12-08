-- 입고 전표 취소 (F-BOOK-05). 이 파일이 만든 도서로만 검사한다.
begin;
set local search_path = public, extensions;
select plan(16);

create temporary table ids (key text primary key, id uuid);
grant all on ids to authenticated;
insert into ids values ('store', 'a0000000-0000-4000-8000-00000000000a');
insert into ids select 'sup', id from suppliers where store_id = (select id from ids where key = 'store') and name = '한빛총판';
insert into ids select 'sup2', id from suppliers where store_id = (select id from ids where key = 'store') and name = '마음출판사';

create function pg_temp.v(p_key text) returns uuid language sql as 'select id from ids where key = p_key';
create function pg_temp.lots(p_key text) returns text language sql as
  $$ select coalesce(string_agg(coalesce(purchase_rate::text, '-') || ':' || qty, ' ' order by purchase_rate nulls first), '')
       from stock_lots where book_id = pg_temp.v(p_key) $$;
create function pg_temp.receive(p_supplier text, p_items jsonb) returns uuid language sql as
  $$ select (receive_stock(pg_temp.v('store'), pg_temp.v(p_supplier), p_items, gen_random_uuid())->>'receipt_id')::uuid $$;
create function pg_temp.item(p_key text, p_qty int, p_rate numeric) returns jsonb language sql as
  $$ select jsonb_build_object('book_id', pg_temp.v(p_key), 'qty', p_qty, 'purchase_rate', p_rate) $$;

select ok(not has_function_privilege('anon', 'cancel_receipt(uuid,text)', 'execute'), 'anon은 전표를 취소할 수 없다');

select tests.login_as('staff-a@b-order.test');
insert into ids select 'x', id from create_book(pg_temp.v('store'), '{"title":"취소 시험","price":15000,"list_price":10000}');
insert into ids select 'r1', pg_temp.receive('sup', jsonb_build_array(pg_temp.item('x', 3, 65)));
insert into ids select 'r2', pg_temp.receive('sup2', jsonb_build_array(pg_temp.item('x', 2, 70), pg_temp.item('x', 1, 65)));
select is(pg_temp.lots('x'), '65.0:4 70.0:2', '준비: 두 전표로 입고');
select is((select last_cost from books where id = pg_temp.v('x')), 6500, '준비: 최근 매입가는 마지막 전표');

select throws_ok($$ select cancel_receipt(pg_temp.v('r2'), '잘못 입고') $$, '42501', null, '직원은 전표를 취소할 수 없다');

select tests.logout();
select tests.login_as('owner-a@b-order.test');
select throws_ok($$ select cancel_receipt(pg_temp.v('r2'), '  ') $$, '22023', 'REASON_REQUIRED', '취소 사유는 필수');
select is((cancel_receipt(pg_temp.v('r2'), '매입율 잘못 입력'))->>'canceled', 'true', '대표는 전표를 취소한다');
select is(pg_temp.lots('x'), '65.0:3 70.0:0', '그 전표로 늘어난 매입율별 재고를 되돌린다');
select is((select on_hand_qty from books where id = pg_temp.v('x')), 3, '도서 보유도 되돌린다');
select results_eq(
  $$ select type::text, adjust_reason::text, qty_delta, memo from stock_movements
      where receipt_id = pg_temp.v('r2') and type = 'adjust' order by qty_delta $$,
  $$ values ('adjust', 'receipt_error', -2, '입고 전표 취소: 매입율 잘못 입력'),
            ('adjust', 'receipt_error', -1, '입고 전표 취소: 매입율 잘못 입력') $$,
  '재고 이력에 입고 오류 조정으로 남는다');
select results_eq($$ select cancel_reason, canceled_at is not null from receipts where id = pg_temp.v('r2') $$,
  $$ values ('매입율 잘못 입력'::text, true) $$, '전표에 취소 표시와 사유가 남는다');
select is((select count(*)::int from receipt_items where receipt_id = pg_temp.v('r2')), 2, '취소한 전표의 품목은 지우지 않는다');
select is((select last_cost from books where id = pg_temp.v('x')), 6500, '최근 매입가는 취소되지 않은 마지막 입고(65% → 6,500원)');
select throws_ok($$ select cancel_receipt(pg_temp.v('r2'), '또') $$, 'P0001', 'RECEIPT_CANCELED', '이미 취소한 전표는 다시 취소할 수 없다');

-- 판매로 이미 나간 재고를 되돌리면 음수가 될 수 있다
select adjust_stock(pg_temp.v('x'), -2, 'damage_loss', gen_random_uuid());
select lives_ok($$ select cancel_receipt(pg_temp.v('r1'), '전표 중복') $$, '되돌린 결과가 음수여도 취소한다');
select is(pg_temp.lots('x'), '65.0:-2 70.0:0', '로트는 음수가 된다');

select is(
  (select (e->>'received_qty')::int from jsonb_array_elements(sales_by_supplier(pg_temp.v('store'), current_date - 1, current_date + 1)) e
    where e->>'name' = '마음출판사'),
  null, '매입처별 입고 집계에서 취소한 전표를 뺀다');

select tests.logout();
select * from finish();
rollback;

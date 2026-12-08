-- 5단계 도서·재고 DB 함수 (F-BOOK, BR-12·13). 이 파일이 만든 도서로만 검사한다(로컬 DB 상태와 무관).
begin;
set local search_path = public, extensions;
select plan(49);

-- 테스트에서 쓰는 값
create temporary table ids (key text primary key, id uuid);
grant all on ids to authenticated;
insert into ids values
  ('store', 'a0000000-0000-4000-8000-00000000000a'),
  ('store_b', 'b0000000-0000-4000-8000-00000000000b');
insert into ids select 'sup1', id from suppliers where store_id = (select id from ids where key = 'store') and name = '한빛총판';
insert into ids select 'sup2', id from suppliers where store_id = (select id from ids where key = 'store') and name = '마음출판사';
insert into ids select 'sup_b', id from suppliers where store_id = (select id from ids where key = 'store_b') and name = '한빛총판';

create function pg_temp.v(p_key text) returns uuid language sql as 'select id from ids where key = p_key';
create function pg_temp.stock(p_key text) returns text language sql as
  $$ select on_hand_qty || '/' || coalesce(avg_cost::text, '-') || '/' || coalesce(last_cost::text, '-')
       from books where id = pg_temp.v(p_key) $$;
create function pg_temp.receive(p_key text, p_qty int, p_cost int, p_idem uuid default gen_random_uuid()) returns jsonb language sql as
  $$ select receive_stock(pg_temp.v('store'), pg_temp.v('sup1'),
       jsonb_build_array(jsonb_build_object('book_id', pg_temp.v(p_key), 'qty', p_qty, 'unit_cost', p_cost)), p_idem) $$;

select ok(not has_function_privilege('anon', 'create_book(uuid,jsonb)', 'execute')
          and not has_function_privilege('anon', 'receive_stock(uuid,uuid,jsonb,uuid,date,text,text)', 'execute')
          and not has_function_privilege('anon', 'adjust_stock(uuid,integer,adjust_reason,uuid,uuid,text,uuid)', 'execute'),
  'anon은 재고 함수를 실행할 수 없다');

-- ---------------------------------------------------------------- 도서 등록
select tests.login_as('staff-a@b-order.test');
create temporary table expected_code as
  select 'OB-B' || lpad((book_seq + 1)::text, 6, '0') as code from stores where id = pg_temp.v('store');

insert into ids select 'x', id from create_book(pg_temp.v('store'),
  '{"isbn13":"9790000000501","title":"입고 시험 도서","price":9000,"list_price":10000,"tags":["a"," a ",""]}');
select is((select book_code from books where id = pg_temp.v('x')), (select code from expected_code), '직원이 등록하면 다음 도서 코드가 붙는다');
select is((select tags from books where id = pg_temp.v('x')), array['a'], '태그는 공백·중복을 정리한다');
select throws_ok($$ select * from create_book(pg_temp.v('store'), '{"isbn13":"9790000000501","title":"또","price":1}') $$,
  'P0001', 'VARIANT_REQUIRED', '같은 ISBN은 구분명이 필요하다');
select lives_ok($$ insert into ids select 'x2', id from create_book(pg_temp.v('store'),
  '{"isbn13":"9790000000501","title":"입고 시험 도서","variant_label":"사인본","price":12000}') $$,
  '구분명이 있으면 같은 ISBN 도서를 더 등록한다');
select throws_ok($$ select * from create_book(pg_temp.v('store'), '{"title":"값없음"}') $$, '22023', 'INVALID_INPUT', '판매가는 필수');
select throws_ok($$ select * from create_book(pg_temp.v('store_b'), '{"title":"남의 서점","price":1}') $$,
  '42501', 'NOT_FOUND', '다른 서점에는 등록할 수 없다');

-- ---------------------------------------------------------------- 수정
select lives_ok($$ select update_book(pg_temp.v('x'), '{"price":9500,"safety_stock":2,"memo":"메모"}') $$, '비수량 열 수정');
select results_eq($$ select price, safety_stock, memo from books where id = pg_temp.v('x') $$,
  $$ values (9500, 2, '메모'::text) $$, '수정 값이 저장된다');
select throws_ok($$ select update_book(pg_temp.v('x'), '{"on_hand_qty":100}') $$, '22023', 'INVALID_INPUT', '수량 열은 수정할 수 없다');
select lives_ok($$ select update_book(pg_temp.v('x'), '{"title":" 고친 제목 ","author":"고친 저자"}') $$, '제목·저자 수정');
select results_eq($$ select title, author from books where id = pg_temp.v('x') $$,
  $$ values ('고친 제목'::text, '고친 저자'::text) $$, '앞뒤 공백을 정리해 저장한다');
select throws_ok($$ select update_book(pg_temp.v('x'), '{"title":"  "}') $$, '22023', 'INVALID_INPUT', '제목은 비울 수 없다');
select throws_ok($$ update books set on_hand_qty = 100 $$, '42501', null, '테이블 직접 수정은 불가');

-- ---------------------------------------------------------------- 입고
select pg_temp.receive('x', 3, 1000);
select is(pg_temp.stock('x'), '3/1000/1000', '보유 0에서 3권 입고 → 3');
select pg_temp.receive('x', 1, 2000);
select is(pg_temp.stock('x'), '4/1250/2000', '이동평균 (3×1000 + 1×2000) / 4 = 1250, 최근 매입가 2000');
select pg_temp.receive('x', 2, null);
select is(pg_temp.stock('x'), '6/1250/2000', '매입가가 없으면 평균·최근 매입가는 그대로');

create temporary table once (k uuid);
insert into once values (gen_random_uuid());
select pg_temp.receive('x', 5, 1250, (select k from once));
select pg_temp.receive('x', 5, 1250, (select k from once));
select is(pg_temp.stock('x'), '11/1250/1250', '같은 멱등 키는 한 번만 입고한다');

select throws_ok($$ select pg_temp.receive('x', 0, 100) $$, '22023', 'INVALID_INPUT', '수량 0은 거절');
select throws_ok(
  $$ select receive_stock(pg_temp.v('store'), pg_temp.v('sup_b'),
       jsonb_build_array(jsonb_build_object('book_id', pg_temp.v('x'), 'qty', 1)), gen_random_uuid()) $$,
  'P0001', 'SUPPLIER_NOT_FOUND', '다른 서점 매입처로는 입고할 수 없다');

-- ---------------------------------------------------------------- 조정 권한
select throws_ok($$ select adjust_stock(pg_temp.v('x'), -1, 'stock_count', gen_random_uuid()) $$,
  '42501', 'OWNER_ONLY', '직원은 adjust_stock 불가');
select throws_ok($$ select create_supplier_return(pg_temp.v('store'), pg_temp.v('sup1'), '[]') $$,
  '42501', 'OWNER_ONLY', '직원은 반품 전표 불가');
select tests.logout();

-- ---------------------------------------------------------------- 음수와 상쇄
select tests.login_as('owner-a@b-order.test');
select is((adjust_stock(pg_temp.v('x2'), -1, 'stock_count', gen_random_uuid()))->>'negative', 'true',
  '결과가 음수면 경고 플래그');
select ok((select negative_since is not null from books where id = pg_temp.v('x2')), '음수가 되면 negative_since를 남긴다');
select pg_temp.receive('x2', 3, 700);
select is(pg_temp.stock('x2'), '2/700/700', '보유 -1에서 3권 입고 → 2 (음수는 평균에 넣지 않는다)');
select ok((select negative_since is null from books where id = pg_temp.v('x2')), '0 이상이면 negative_since를 지운다');

select throws_ok($$ select adjust_stock(pg_temp.v('x'), 0, 'stock_count', gen_random_uuid()) $$, '22023', 'INVALID_INPUT', '0 조정 불가');
select throws_ok($$ select adjust_stock(pg_temp.v('x'), 1, 'other', gen_random_uuid()) $$, '22023', 'INVALID_INPUT', '기타는 메모 필수');
select throws_ok($$ select adjust_stock(pg_temp.v('x'), 1, 'supplier_return', gen_random_uuid(), pg_temp.v('sup1')) $$,
  'P0001', 'RETURN_MUST_DECREASE', '매입처 반품은 감소만');
select throws_ok($$ select adjust_stock(pg_temp.v('x'), -1, 'supplier_return', gen_random_uuid()) $$,
  'P0001', 'SUPPLIER_REQUIRED', '매입처 반품은 매입처 필수');

-- ---------------------------------------------------------------- 매입처 반품
insert into ids select 'move', (adjust_stock(pg_temp.v('x'), -2, 'supplier_return', gen_random_uuid(), pg_temp.v('sup1'))->>'movement_id')::uuid;
select is(pg_temp.stock('x'), '9/1250/1250', '반품 조정 때 재고가 준다');
select results_eq($$ select qty from v_pending_supplier_returns where movement_id = pg_temp.v('move') $$,
  array[2], '대기 뷰에 나타난다');

create function pg_temp.slip(p_supplier text, p_qty int) returns uuid language sql as
  $$ select create_supplier_return(pg_temp.v('store'), pg_temp.v(p_supplier),
       jsonb_build_array(jsonb_build_object('movement_id', pg_temp.v('move'), 'qty', p_qty, 'unit_cost', 1000))) $$;

select throws_ok($$ select pg_temp.slip('sup2', 2) $$, 'P0001', 'SUPPLIER_MISMATCH', '다른 매입처 전표에는 넣을 수 없다');
select throws_ok($$ select pg_temp.slip('sup1', 1) $$, 'P0001', 'QTY_MISMATCH', '수량은 조정 수량과 같아야 한다');
select is_empty($$ select 1 from supplier_returns where actor_id = auth.uid() and created_at = now() $$,
  '실패한 전표는 남지 않는다');
select lives_ok($$ select pg_temp.slip('sup1', 2) $$, '전표 생성');
select is_empty($$ select 1 from v_pending_supplier_returns where movement_id = pg_temp.v('move') $$, '대기에서 사라진다');
select is(pg_temp.stock('x'), '9/1250/1250', '전표는 재고를 다시 줄이지 않는다');
select throws_ok($$ select pg_temp.slip('sup1', 2) $$, 'P0001', 'ALREADY_LINKED', '같은 조정은 두 번 연결할 수 없다');

-- ---------------------------------------------------------------- 이력·감사
select is_empty(
  $$ select b.id from books b
     left join stock_movements m on m.book_id = b.id and m.affects = 'on_hand'
     where b.id in (pg_temp.v('x'), pg_temp.v('x2'))
     group by b.id, b.on_hand_qty
     having b.on_hand_qty <> coalesce(sum(m.qty_delta), 0) $$,
  '보유 = 이력 합계');
select set_has(
  $$ select action from audit_logs where store_id = pg_temp.v('store') $$,
  $$ values ('book.create'), ('book.update'), ('stock.receive'), ('stock.adjust'), ('supplier_return.create') $$,
  '모든 함수가 감사 이력을 남긴다');

-- ---------------------------------------------------------------- 매입처
select lives_ok($$ insert into ids select 'sup3', save_supplier(pg_temp.v('store'), '{"name":"시험 매입처","kind":"기타"}') $$, '매입처 등록');
select throws_ok($$ select save_supplier(pg_temp.v('store'), '{"name":"한빛총판"}') $$, 'P0001', 'DUPLICATE_NAME', '이름 중복 거절');
select tests.logout();
select tests.login_as('staff-a@b-order.test');
select throws_ok($$ select set_supplier_active(pg_temp.v('sup3'), false) $$, '42501', 'OWNER_ONLY', '비활성화는 대표만');
select tests.logout();

-- ---------------------------------------------------------------- 입고대기 후보
insert into orders (store_id, order_no, customer_id, channel, status, idempotency_key, created_by, created_at)
select pg_temp.v('store'), v.no, c.id, 'visit', 'awaiting_stock', gen_random_uuid(), m.user_id, now() - v.age
from (values ('T-NEW', interval '1 hour'), ('T-OLD', interval '2 days')) v(no, age)
cross join (select id from customers where store_id = pg_temp.v('store') limit 1) c
cross join (select user_id from memberships where store_id = pg_temp.v('store') and role = 'owner') m;
insert into order_items (store_id, order_id, book_id, quantity, unit_price)
select o.store_id, o.id, pg_temp.v('x'), 1, 9000 from orders o where o.order_no in ('T-NEW', 'T-OLD') and o.store_id = pg_temp.v('store');

select tests.login_as('staff-a@b-order.test');
select is(
  (select jsonb_path_query_array(pg_temp.receive('x', 1, null), '$.candidates[*].order_no')),
  '["T-OLD", "T-NEW"]'::jsonb, '입고 후 기다리는 주문 후보를 오래된 순으로 돌려준다');
select is((select reserved_qty from books where id = pg_temp.v('x')), 0, '예약은 하지 않는다(6단계)');
select tests.logout();

-- ---------------------------------------------------------------- 한도·읽기 전용
insert into plans (id, name, max_members, max_books, max_ai_per_month, is_public) values ('tiny', '시험', 3, 1, 0, false);
update stores set plan_id = 'tiny' where id = pg_temp.v('store');
select tests.login_as('staff-a@b-order.test');
select throws_ok($$ select * from create_book(pg_temp.v('store'), '{"title":"한도 초과","price":1}') $$,
  'P0001', 'BOOK_LIMIT', '도서 수 한도를 넘으면 등록할 수 없다');
select tests.logout();

update stores set status = 'read_only', plan_id = 'pro' where id = pg_temp.v('store');
select tests.login_as('owner-a@b-order.test');
select throws_ok($$ select adjust_stock(pg_temp.v('x'), 1, 'stock_count', gen_random_uuid()) $$,
  '42501', 'STORE_READ_ONLY', '읽기 전용 서점은 쓸 수 없다');
select tests.logout();

select tests.login_as('owner-b@b-order.test');
select throws_ok($$ select adjust_stock(pg_temp.v('x'), 1, 'stock_count', gen_random_uuid()) $$,
  '42501', 'NOT_FOUND', '다른 서점 대표는 조정할 수 없다');
select tests.logout();

select * from finish();
rollback;

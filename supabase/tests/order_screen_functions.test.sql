-- 7단계 함수: 고객 저장, 발주 정보, 담당자, 입고 안내 대상, 주문 검색
begin;
set local search_path = public, extensions;
select plan(23);

create temporary table ids (key text primary key, id uuid);
grant all on ids to authenticated;
insert into ids values ('store', 'a0000000-0000-4000-8000-00000000000a');
insert into ids select 'owner', id from auth.users where email = 'owner-a@b-order.test';
insert into ids select 'owner_b', id from auth.users where email = 'owner-b@b-order.test';
create function pg_temp.v(p_key text) returns uuid language sql as 'select id from ids where key = p_key';

select ok(not has_function_privilege('anon', 'save_customer(uuid,jsonb,uuid)', 'execute')
          and not has_function_privilege('anon', 'search_orders(uuid,text)', 'execute'),
  'anon은 실행할 수 없다');

select is_empty($$ select 1 from stores where pickup_message_template like '%{보관기한}%'
                    or pickup_message_template not like '%{보관마감일}%' $$, '안내 문구 치환자는 {보관마감일}');

select tests.login_as('staff-a@b-order.test');

-- 고객
insert into ids select 'c', save_customer(pg_temp.v('store'), '{"name":" 화면시험 ","phone":"010-5555-7788","marketing_opt_in":true}');
select results_eq($$ select name, phone_normalized, marketing_opt_in_at is not null from customers where id = pg_temp.v('c') $$,
  $$ values ('화면시험'::text, '01055557788'::text, true) $$, '연락처는 숫자만 저장하고 동의 시각을 남긴다');
select throws_ok($$ select save_customer(pg_temp.v('store'), '{"name":"또","phone":"01055557788"}') $$,
  'P0001', 'DUPLICATE_PHONE', '같은 연락처는 거절');
select lives_ok($$ select save_customer(pg_temp.v('store'), '{"name":"화면시험2","phone":"010-5555-7788"}', pg_temp.v('c')) $$,
  '자기 연락처로 수정');
select ok((select marketing_opt_in_at is null from customers where id = pg_temp.v('c')), '동의를 끄면 시각을 지운다');
select throws_ok($$ select save_customer(pg_temp.v('store'), '{"name":"x","phone":"12"}') $$, '22023', 'INVALID_INPUT', '연락처 형식');

-- 주문 준비
insert into ids select 'b', id from create_book(pg_temp.v('store'), '{"title":"화면시험 도서","price":1000}');
insert into ids select 'o', (create_order(pg_temp.v('store'), pg_temp.v('c'),
  jsonb_build_array(jsonb_build_object('book_id', pg_temp.v('b'), 'quantity', 1)), 'phone', gen_random_uuid())->>'order_id')::uuid;
insert into ids select 'item', id from order_items where order_id = pg_temp.v('o');

-- 발주 정보
select lives_ok($$ select set_order_item_purchase(pg_temp.v('item'), null, '2026-12-04', '2026-12-07', '전화 발주') $$, '입고대기 품목의 발주 정보');
select results_eq($$ select purchase_ordered_at, expected_at, purchase_memo from order_items where id = pg_temp.v('item') $$,
  $$ values ('2026-12-04'::date, '2026-12-07'::date, '전화 발주'::text) $$, '저장된다');
select is((select count(*)::int from order_events where order_id = pg_temp.v('o') and note like '발주 정보 입력%'), 1, '처리 이력에 남는다');

-- 담당자
select lives_ok($$ select set_order_assignee(pg_temp.v('o'), pg_temp.v('owner')) $$, '담당자 변경');
select is((select assignee_id from orders where id = pg_temp.v('o')), pg_temp.v('owner'), '바뀐다');
select throws_ok($$ select set_order_assignee(pg_temp.v('o'), pg_temp.v('owner_b')) $$, 'P0001', 'ASSIGNEE_NOT_FOUND', '다른 서점 사람은 불가');

-- 입고 안내 대상
insert into ids select 'w', add_restock_watch(pg_temp.v('b'), pg_temp.v('c'));
select throws_ok($$ select add_restock_watch(pg_temp.v('b'), pg_temp.v('c')) $$, 'P0001', 'ALREADY_WATCHING', '대기 중 중복 불가');
select lives_ok($$ select mark_watch_notified(pg_temp.v('w')) $$, '안내함');
select ok((select notified_at is not null from restock_watches where id = pg_temp.v('w')), '안내 시각 기록');

-- 검색과 보관 초과
select is((select count(*)::int from search_orders(pg_temp.v('store'), '화면시험2') where id = pg_temp.v('o')), 1, '고객 이름');
select is((select count(*)::int from search_orders(pg_temp.v('store'), '7788') where id = pg_temp.v('o')), 1, '연락처 뒤 4자리');
select is((select count(*)::int from search_orders(pg_temp.v('store'), '화면시험 도서') where id = pg_temp.v('o')), 1, '도서명');
select is_empty($$ select 1 from search_orders(pg_temp.v('store'), '%없는%') $$, '% 는 글자로 검색한다');
select tests.logout();

update orders set status = 'ready', ready_at = now() - interval '30 days' where id = pg_temp.v('o');
select tests.login_as('staff-a@b-order.test');
select is((select is_overdue(o) from orders o where id = pg_temp.v('o')), true, '보관 일수가 지난 수령가능 주문');
select throws_ok($$ select set_order_item_purchase(pg_temp.v('item')) $$, 'P0001', 'INVALID_TRANSITION', '입고대기가 아니면 발주 정보 불가');
select tests.logout();

select tests.login_as('owner-b@b-order.test');
select is_empty($$ select 1 from search_orders(pg_temp.v('store'), '') $$, '다른 서점 주문은 검색되지 않는다');
select tests.logout();

select * from finish();
rollback;

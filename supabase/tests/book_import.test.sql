-- CSV 도서 일괄 등록(import_books): 등록·건너뛰기·멱등·권한·격리. 재고는 바뀌지 않는다.
begin;
set local search_path = public, extensions;
select plan(10);

create temporary table ids (key text primary key, id uuid);
grant all on ids to authenticated;
insert into ids values
  ('store', 'a0000000-0000-4000-8000-00000000000a'),
  ('store_b', 'b0000000-0000-4000-8000-00000000000b'),
  ('batch', gen_random_uuid()),
  ('batch2', gen_random_uuid());
create function pg_temp.v(p_key text) returns uuid language sql as 'select id from ids where key = p_key';

select ok(not has_function_privilege('anon', 'import_books(uuid,uuid,jsonb)', 'execute'), 'anon은 일괄 등록을 실행할 수 없다');

select tests.login_as('staff-a@b-order.test');
create temporary table result as
  select import_books(pg_temp.v('store'), pg_temp.v('batch'), '[
    {"isbn13":"9790000009001","yes24_goods_no":"1","title":"일괄 등록 A","author":"저자","publisher":"출판사","list_price":12000,"qty":5},
    {"isbn13":"9790000009002","title":"일괄 등록 B","list_price":8000,"qty":0}
  ]') as r;
grant all on result to authenticated;

select is((select (r->>'created')::int from result), 2, '두 권을 등록한다');
select is((select price::text || '/' || list_price::text || '/' || on_hand_qty::text from books
            where store_id = pg_temp.v('store') and isbn13 = '9790000009001'), '12000/12000/0', '판매가는 정가이고 재고는 0이다');
select is((select import_qty from books where store_id = pg_temp.v('store') and isbn13 = '9790000009001'), 5, '파일의 재고수량은 정리 화면 기본값으로만 남는다');
select is((select import_qty from books where store_id = pg_temp.v('store') and isbn13 = '9790000009002'), null, '0은 비워 둔다');
select is((select count(*)::int from books where store_id = pg_temp.v('store') and import_batch = pg_temp.v('batch')), 2, '같은 파일로 등록한 도서는 묶음으로 찾을 수 있다');

select is((select (import_books(pg_temp.v('store'), pg_temp.v('batch'), '[{"isbn13":"9790000009003","title":"또","list_price":1}]')->>'repeated')::boolean),
  true, '같은 묶음을 다시 보내면 새로 만들지 않는다');
select is((select (import_books(pg_temp.v('store'), pg_temp.v('batch2'), '[{"isbn13":"9790000009001","title":"중복","list_price":1}]')->'skipped'->>0)),
  '9790000009001', '이미 있는 ISBN은 건너뛴다');
select throws_ok($$ select import_books(pg_temp.v('store'), gen_random_uuid(), '[]') $$, '22023', 'INVALID_INPUT', '빈 목록은 거절한다');

select tests.logout();
select tests.login_as('staff-b@b-order.test');
select throws_ok($$ select import_books(pg_temp.v('store'), gen_random_uuid(), '[{"isbn13":"9790000009009","title":"x","list_price":1}]') $$,
  '42501', 'NOT_FOUND', '다른 서점에는 등록할 수 없다');

select * from finish();
rollback;

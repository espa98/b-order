-- 발주서: 작성·확정·취소, 멱등, 권한·격리, 발신 정보, 재고 불변.
begin;
set local search_path = public, extensions;
select plan(24);

create temporary table ids (key text primary key, id uuid);
grant all on ids to authenticated;
insert into ids values
  ('store', 'a0000000-0000-4000-8000-00000000000a'),
  ('idem', gen_random_uuid());
create function pg_temp.v(p_key text) returns uuid language sql as 'select id from ids where key = p_key';

select ok(not has_function_privilege('anon', 'save_purchase_order(uuid,uuid,jsonb,uuid,date,text,uuid)', 'execute')
          and not has_function_privilege('anon', 'purchase_order_issuer(uuid)', 'execute'), 'anon은 발주 함수를 실행할 수 없다');

insert into store_business_info (store_id, business_no, business_name, representative_name, business_type, business_item)
values (pg_temp.v('store'), '1234567891', '서점 A 상호', '대표자', '소매업', '서적')
on conflict (store_id) do update set business_no = excluded.business_no, business_name = excluded.business_name,
  representative_name = excluded.representative_name, business_type = excluded.business_type,
  business_item = excluded.business_item;

select tests.login_as('staff-a@b-order.test');
insert into ids select 'supplier', save_supplier(pg_temp.v('store'),
  '{"name":"발주 시험 총판","contact":"김담당","fax":"02-000-0000","business_no":"123-45-67891"}');
select is((select business_no || '/' || fax from suppliers where id = pg_temp.v('supplier')), '1234567891/02-000-0000',
  '직원이 거래처 정보를 저장한다(사업자번호는 숫자만)');
select throws_ok($$ select save_supplier(pg_temp.v('store'), '{"name":"틀린 번호","business_no":"1234567890"}') $$,
  'P0001', 'INVALID_BUSINESS_NO', '체크 숫자가 틀린 사업자번호는 거절');

insert into ids select 'book', id from create_book(pg_temp.v('store'),
  '{"title":"발주 시험 도서","price":9000,"list_price":10000,"isbn13":"9790000008001"}');

insert into ids select 'po', save_purchase_order(pg_temp.v('store'), pg_temp.v('supplier'),
  jsonb_build_array(jsonb_build_object('book_id', pg_temp.v('book'), 'qty', 3, 'memo', ' 급함 ')),
  pg_temp.v('idem'), '2026-12-20', '전화 먼저');
select matches((select po_no from purchase_orders where id = pg_temp.v('po')), '^[A-Z]+-PO-\d{6}-\d{3}$', '발주번호를 발급한다');
select is((select status::text from purchase_orders where id = pg_temp.v('po')), 'draft', '작성 중으로 만든다');
select is((select qty || '/' || list_price || '/' || memo from purchase_order_items where po_id = pg_temp.v('po')),
  '3/10000/급함', '수량·정가·항목 메모를 저장한다');
select is(save_purchase_order(pg_temp.v('store'), pg_temp.v('supplier'),
  jsonb_build_array(jsonb_build_object('book_id', pg_temp.v('book'), 'qty', 3)), pg_temp.v('idem')),
  pg_temp.v('po'), '같은 키를 다시 보내면 같은 발주서');
select throws_ok($$ select save_purchase_order(pg_temp.v('store'), pg_temp.v('supplier'), '[]', gen_random_uuid()) $$,
  'P0001', 'NO_PO_ITEMS', '품목 없이 저장할 수 없다');
select throws_ok($$ select save_purchase_order(pg_temp.v('store'), pg_temp.v('supplier'),
  jsonb_build_array(jsonb_build_object('book_id', pg_temp.v('book'), 'qty', 1), jsonb_build_object('book_id', pg_temp.v('book'), 'qty', 1)),
  gen_random_uuid()) $$, '22023', 'INVALID_INPUT', '같은 도서를 두 줄로 담을 수 없다');

select lives_ok($$ select save_purchase_order(pg_temp.v('store'), pg_temp.v('supplier'),
  jsonb_build_array(jsonb_build_object('book_id', pg_temp.v('book'), 'qty', 5)), gen_random_uuid(), null, null, pg_temp.v('po')) $$,
  '작성 중 발주서는 고칠 수 있다');
select lives_ok($$ select confirm_purchase_order(pg_temp.v('po')) $$, '직원이 발주를 확정한다');
select is((select status::text || '/' || (ordered_at = (now() at time zone 'Asia/Seoul')::date)::text
             from purchase_orders where id = pg_temp.v('po')), 'ordered/true', '발주 상태와 발주일');
select throws_ok($$ select save_purchase_order(pg_temp.v('store'), pg_temp.v('supplier'),
  jsonb_build_array(jsonb_build_object('book_id', pg_temp.v('book'), 'qty', 9)), gen_random_uuid(), null, null, pg_temp.v('po')) $$,
  'P0001', 'PO_NOT_DRAFT', '확정한 발주서는 고칠 수 없다');
select throws_ok($$ update purchase_order_items set qty = 9 where po_id = pg_temp.v('po') $$, '42501', null, '표를 직접 고칠 수 없다');
select is((select on_hand_qty from books where id = pg_temp.v('book')), 0, '발주는 재고를 바꾸지 않는다');
select is(purchase_order_issuer(pg_temp.v('store'))->>'business_no', '1234567891', '직원도 발주서의 사업자번호를 받는다');
select is((select concat_ws('/', j->>'representative_name', j->>'business_type', j->>'business_item')
             from purchase_order_issuer(pg_temp.v('store')) j), '대표자/소매업/서적', '발주서의 대표자명·업태·종목');
select is((select count(*)::int from store_business_info), 0, '직원이 사업자 정보 표를 직접 읽지는 못한다');
select throws_ok($$ select cancel_purchase_order(pg_temp.v('po'), ' ') $$, 'P0001', 'REASON_REQUIRED', '취소에는 사유가 필요하다');

select tests.logout();
select tests.login_as('staff-b@b-order.test');
select is((select count(*)::int from purchase_orders where id = pg_temp.v('po'))
        + (select count(*)::int from purchase_order_items where po_id = pg_temp.v('po')), 0, '다른 서점은 발주서를 볼 수 없다');
select throws_ok($$ select confirm_purchase_order(pg_temp.v('po')) $$, '42501', 'NOT_FOUND', '다른 서점은 확정할 수 없다');
select throws_ok($$ select purchase_order_issuer(pg_temp.v('store')) $$, '42501', 'NOT_FOUND', '다른 서점의 발신 정보를 받을 수 없다');

select tests.logout();
select tests.login_as('owner-a@b-order.test');
select lives_ok($$ select cancel_purchase_order(pg_temp.v('po'), '품절') $$, '발주를 취소한다');
select is((select count(*)::int from export_store_dataset(pg_temp.v('store'), 'purchase_orders')
            where export_store_dataset->>'title' = '발주 시험 도서'), 1, '내보내기에 발주가 들어간다');

select * from finish();
rollback;

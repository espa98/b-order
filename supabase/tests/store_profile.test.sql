-- 매장 정보 한 번에 저장(save_store_profile): 업태·종목, 원자성, 권한.
begin;
set local search_path = public, extensions;
select plan(6);

create temporary table ids (key text primary key, id uuid);
grant all on ids to authenticated;
insert into ids values ('store', 'a0000000-0000-4000-8000-00000000000a');
create function pg_temp.v(p_key text) returns uuid language sql as 'select id from ids where key = p_key';

select ok(not has_function_privilege('anon', 'save_store_profile(uuid,jsonb,jsonb)', 'execute'), 'anon은 저장할 수 없다');

select tests.login_as('owner-a@b-order.test');
select lives_ok($$ select save_store_profile(pg_temp.v('store'), '{"name":"새 이름","fax":"02-1"}',
  '{"business_no":"123-45-67891","business_name":"상호","representative_name":"대표","business_type":"소매업","business_item":"서적"}') $$,
  '서점 설정과 사업자 정보를 함께 저장한다');
select is((select business_type || '/' || business_item from store_business_info where store_id = pg_temp.v('store')), '소매업/서적', '업태·종목');
select throws_ok($$ select save_store_profile(pg_temp.v('store'), '{"name":"바뀌면 안 됨"}',
  '{"business_no":"123-45-67890","business_name":"상호","representative_name":"대표"}') $$,
  '22023', 'INVALID_INPUT', '틀린 번호는 거절');
select is((select name from stores where id = pg_temp.v('store')), '새 이름', '거절되면 서점 설정도 바뀌지 않는다');

select tests.logout();
select tests.login_as('staff-a@b-order.test');
select throws_ok($$ select save_store_profile(pg_temp.v('store'), '{"name":"직원"}') $$, '42501', 'OWNER_ONLY', '직원은 저장할 수 없다');

select * from finish();
rollback;

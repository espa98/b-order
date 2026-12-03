-- 슬러그는 소문자만 저장하고, 조회는 대소문자를 가리지 않는다.
begin;
set local search_path = public, extensions;
select plan(4);

select throws_ok(
  $$ insert into stores (name, slug, plan_id) values ('대문자', 'Upper-Store', 'basic') $$,
  '23514', null, '대문자가 섞인 슬러그는 만들 수 없다');
select throws_ok(
  $$ update stores set slug = 'STORE-A' where slug = 'store-a' $$,
  '23514', null, '기존 슬러그를 대문자로 바꿀 수 없다');

set local role anon;
select results_eq($$ select name from public_store_profile('store-a') $$, $$ values ('서점 A'::text) $$,
  '방문자: 소문자 주소로 조회');
select results_eq($$ select name from public_store_profile('STORE-A') $$, $$ values ('서점 A'::text) $$,
  '방문자: 대문자로 쳐도 같은 서점');
reset role;

select * from finish();
rollback;

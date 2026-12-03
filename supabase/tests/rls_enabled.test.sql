begin;
set local search_path = public, extensions;
select plan(2);

-- 설계서 6.4
select is_empty(
  $$ select c.relname from pg_class c
     join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
     join pg_attribute a on a.attrelid = c.oid and a.attname = 'store_id'
     where c.relkind = 'r' and not c.relrowsecurity $$,
  'store_id가 있는 모든 public 테이블에 RLS가 켜져 있다');

-- 위 검사가 빈 목록을 훑고 통과하지 않는지 확인
select cmp_ok((select count(*) from tests.store_relations()), '>=', 23::bigint,
  'store_id를 가진 테이블·뷰가 조회된다');

select * from finish();
rollback;

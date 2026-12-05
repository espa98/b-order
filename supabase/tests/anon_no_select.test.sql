begin;
set local search_path = public, extensions;
select plan(3);

-- 설계서 D-10, 6.4: 테이블·뷰 전체 권한은 물론 열 단위 권한도 없어야 한다
select is_empty(
  $$ select c.relname from pg_class c
     join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
     where c.relkind in ('r','p','v','m','f')
       and (has_table_privilege('anon', c.oid, 'select')
            or has_any_column_privilege('anon', c.oid, 'select')) $$,
  'anon에게 select 권한이 있는 테이블·뷰가 0개다');

-- 설계서 6.1: anon은 public_store_profile·public_plans 실행만 (확장 함수 제외)
select is(
  (select array_agg(p.proname::text order by p.proname) from pg_proc p
   join pg_namespace n on n.oid = p.pronamespace and n.nspname = 'public'
   where has_function_privilege('anon', p.oid, 'execute')
     and not exists (select 1 from pg_depend d
                     where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')),
  array['public_plans','public_store_profile'],
  'anon이 실행할 수 있는 public 함수는 public_store_profile과 public_plans뿐이다');

set local role anon;
select results_eq(
  $$ select name from public_store_profile('store-a') $$,
  $$ values ('서점 A'::text) $$,
  '방문자는 슬러그로 공개 정보를 읽는다');
reset role;

select * from finish();
rollback;

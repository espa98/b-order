begin;
set local search_path = public, extensions;
select plan(2);

-- 소속 없는 계정을 서점 A의 두 번째 대표로 (BR-03)
select throws_ok(
  $$ insert into memberships (store_id, user_id, role)
     values ('a0000000-0000-4000-8000-00000000000a', '10000000-0000-4000-8000-000000000006', 'owner') $$,
  '23505',
  'duplicate key value violates unique constraint "memberships_one_owner_per_store"',
  '서점당 대표 2명은 막힌다');

-- 서점 A 직원을 서점 B에도 소속시키기 (BR-05, BR-06)
select throws_ok(
  $$ insert into memberships (store_id, user_id, role)
     values ('b0000000-0000-4000-8000-00000000000b', '10000000-0000-4000-8000-000000000003', 'staff') $$,
  '23505',
  'duplicate key value violates unique constraint "memberships_one_store_per_user"',
  '한 계정이 두 서점에 소속될 수 없다');

select * from finish();
rollback;

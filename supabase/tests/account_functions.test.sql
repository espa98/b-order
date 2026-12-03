-- my_membership, update_my_profile (F-AUTH-04, 05)
begin;
set local search_path = public, extensions;
select plan(8);

select ok(not has_function_privilege('anon', 'my_membership()', 'execute')
          and not has_function_privilege('anon', 'update_my_profile(text,text)', 'execute'),
  'anon은 실행할 수 없다');

select tests.login_as('staff-a@b-order.test');
select results_eq($$ select slug, role::text, status::text from my_membership() $$,
  $$ values ('store-a', 'staff', 'active') $$, '본인 소속만 돌려준다');
select lives_ok($$ select update_my_profile('  새이름 ', '010-1111-2222') $$, '내 정보 수정');
select throws_ok($$ select update_my_profile('   ', null) $$, '22023', 'INVALID_INPUT', '빈 이름 거절');
select throws_ok($$ update profiles set display_name = 'x' $$, '42501', null, '테이블 직접 수정은 불가');
select tests.logout();

select results_eq(
  $$ select display_name from profiles where email in ('staff-a@b-order.test','owner-a@b-order.test') order by email $$,
  $$ values ('대표A'), ('새이름') $$, '본인 행만 바뀐다');

update stores set status = 'suspended' where id = 'a0000000-0000-4000-8000-00000000000a';
select tests.login_as('staff-a@b-order.test');
select results_eq($$ select slug, status::text from my_membership() $$, $$ values ('store-a', 'suspended') $$,
  '정지 서점 멤버도 자기 소속 상태는 알 수 있다');
select is_empty($$ select 1 from stores $$, '정지 서점의 데이터는 여전히 읽을 수 없다');
select tests.logout();

select * from finish();
rollback;

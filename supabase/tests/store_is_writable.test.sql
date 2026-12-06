-- store_is_writable: 그 서점의 멤버만 상태를 본다 (다른 서점·소속 없음·방문자는 상태를 알 수 없다)
begin;
set local search_path = public, extensions;
select plan(12);

select ok(not has_function_privilege('anon', 'store_is_writable(uuid)', 'execute'), 'anon은 실행할 수 없다');

-- 서점 A는 정상(active)
update stores set status = 'active' where id = 'a0000000-0000-4000-8000-00000000000a';
select tests.login_as('staff-a@b-order.test');
select is(store_is_writable('a0000000-0000-4000-8000-00000000000a'), true, '직원A: 자기 서점(정상)은 쓸 수 있다');
select is(store_is_writable('b0000000-0000-4000-8000-00000000000b'), false, '직원A: 다른 서점 B는 상태를 알 수 없다(false)');
select is(store_is_writable('00000000-0000-4000-8000-000000000000'), false, '없는 서점도 false(null이 아니다)');
select is(store_is_writable(null), false, 'null도 false');
select tests.logout();

select tests.login_as('nobody@b-order.test');
select is(store_is_writable('a0000000-0000-4000-8000-00000000000a'), false, '소속 없는 계정: 정상 서점도 false');
select tests.logout();

select tests.login_as('super@b-order.test');
select is(store_is_writable('a0000000-0000-4000-8000-00000000000a'), false, '슈퍼유저: 멤버가 아니면 false');
select tests.logout();

-- 상태별(멤버일 때): 체험·유예는 true, 읽기 전용·정지·해지는 false
create function pg_temp.set_status(p_status store_status) returns void language sql as
  $$ update stores set status = p_status where id = 'a0000000-0000-4000-8000-00000000000a' $$;
select pg_temp.set_status('trial');
select tests.login_as('owner-a@b-order.test');
select is(store_is_writable('a0000000-0000-4000-8000-00000000000a'), true, '체험은 true');
select tests.logout();
select pg_temp.set_status('past_due');
select tests.login_as('owner-a@b-order.test');
select is(store_is_writable('a0000000-0000-4000-8000-00000000000a'), true, '결제 실패 유예는 true');
select tests.logout();
select pg_temp.set_status('read_only');
select tests.login_as('owner-a@b-order.test');
select is(store_is_writable('a0000000-0000-4000-8000-00000000000a'), false, '읽기 전용은 false');
select tests.logout();
select pg_temp.set_status('suspended');
select tests.login_as('owner-a@b-order.test');
select is(store_is_writable('a0000000-0000-4000-8000-00000000000a'), false, '정지는 false');
select tests.logout();
select pg_temp.set_status('closed');
select tests.login_as('owner-a@b-order.test');
select is(store_is_writable('a0000000-0000-4000-8000-00000000000a'), false, '해지는 false');
select tests.logout();

select * from finish();
rollback;

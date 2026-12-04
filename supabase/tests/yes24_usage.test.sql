-- record_yes24_call: service role만 실행, 서점·서울 기준 월별 누적
begin;
set local search_path = public, extensions;
select plan(5);

select ok(not has_function_privilege('anon', 'record_yes24_call(text)', 'execute')
          and not has_function_privilege('authenticated', 'record_yes24_call(text)', 'execute'),
  'anon·로그인 사용자는 실행할 수 없다');
select ok(has_function_privilege('service_role', 'record_yes24_call(text)', 'execute'), 'service_role은 실행한다');

delete from usage_counters;
set local role service_role;
select record_yes24_call('store-a');
select record_yes24_call('STORE-A');
select record_yes24_call('no-such-store');
reset role;

select results_eq(
  $$ select s.slug::text, u.month, u.yes24_count from usage_counters u join stores s on s.id = u.store_id $$,
  $$ values ('store-a', to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM'), 2) $$,
  '해당 서점의 이번 달 호출 수만 늘고, 없는 서점은 무시한다');

select tests.login_as('staff-a@b-order.test');
select is((select yes24_count from usage_counters), 2, '멤버는 자기 서점 사용량을 읽는다');
select tests.logout();
select tests.login_as('staff-b@b-order.test');
select is_empty($$ select 1 from usage_counters $$, '다른 서점 사용량은 보이지 않는다');
select tests.logout();

select * from finish();
rollback;

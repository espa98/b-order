-- 공용 API 키의 하루 호출 수(take_external_call): 한도 안이면 세고 true, 넘으면 false. 서버(service_role) 전용.
begin;
set local search_path = public, extensions;
select plan(7);

select ok(not has_function_privilege('anon', 'take_external_call(text,integer)', 'execute')
          and not has_function_privilege('authenticated', 'take_external_call(text,integer)', 'execute'),
  '방문자·로그인 사용자는 실행할 수 없다');
select ok((select relrowsecurity from pg_class where oid = 'public.external_daily_calls'::regclass)
          and not has_table_privilege('anon', 'external_daily_calls', 'select')
          and not has_table_privilege('authenticated', 'external_daily_calls', 'select'),
  '호출 수 테이블은 RLS가 켜져 있고 방문자·로그인 사용자가 읽지 못한다');

delete from external_daily_calls;
set local role service_role;
select is(take_external_call('yes24', 2), true, '첫 번째');
select is(take_external_call('yes24', 2), true, '두 번째');
select is(take_external_call('yes24', 2), false, '한도를 넘으면 거절');
select is(take_external_call('yes24', 3), true, '더 높은 한도(서점 직원 몫)로는 통과');
select is(take_external_call('library', 2), true, '서비스마다 따로 센다');
reset role;

select * from finish();
rollback;

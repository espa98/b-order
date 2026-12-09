-- 정보나루 호출 수 기록(record_library_call): service_role 전용, 서점·월별로 센다.
begin;
set local search_path = public, extensions;
select plan(5);

select ok(not has_function_privilege('anon', 'record_library_call(text)', 'execute')
          and not has_function_privilege('authenticated', 'record_library_call(text)', 'execute'),
  '로그인 사용자와 방문자는 호출 수를 기록할 수 없다');
select ok(has_function_privilege('service_role', 'record_library_call(text)', 'execute'), 'service_role은 기록할 수 있다');

select is((select coalesce(sum(library_count), 0)::int from usage_counters
            where store_id = 'a0000000-0000-4000-8000-00000000000a'
              and month = to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM')), 0, '처음에는 0이다');
select record_library_call((select slug::text from stores where id = 'a0000000-0000-4000-8000-00000000000a'));
select record_library_call((select slug::text from stores where id = 'a0000000-0000-4000-8000-00000000000a'));
select is((select library_count from usage_counters
            where store_id = 'a0000000-0000-4000-8000-00000000000a'
              and month = to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM')), 2, '호출마다 1씩 늘어난다');
select lives_ok($$ insert into external_errors (service, detail) values ('library', 'authErr') $$, '정보나루 오류도 기록할 수 있다');

select * from finish();
rollback;

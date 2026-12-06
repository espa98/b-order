-- 서점 간 격리. 대상 테이블은 store_id 열로 조회해 반복한다.
begin;
set local search_path = public, extensions;
select no_plan();

select tests.fill_store('a0000000-0000-4000-8000-00000000000a');
select tests.fill_store('b0000000-0000-4000-8000-00000000000b');

-- 0행 검사가 의미 있으려면 두 서점 모두 데이터가 있어야 한다
select ok(
  tests.count_rows(r, 'a0000000-0000-4000-8000-00000000000a') > 0
  and tests.count_rows(r, 'b0000000-0000-4000-8000-00000000000b') > 0,
  format('준비: %s에 두 서점의 행이 있다', r))
from tests.store_relations() r;

-- 직원A
select tests.login_as('staff-a@b-order.test');

select is(tests.count_rows(r, 'b0000000-0000-4000-8000-00000000000b'), 0::bigint,
          format('직원A: 서점 B의 %s는 0행', r))
from tests.store_relations() r;

-- 설계서 6.3에서 직원에게 열지 않는 테이블(대표 전용·슈퍼유저 전용)은 자기 서점도 0행.
-- ownership_transfers는 받는 사람에게 보인다(테스트 데이터의 받는 사람이 직원A).
select case
  when r = any (array['invitations','subscriptions','invoices','billing_secrets','store_business_info',
                      'supplier_returns','supplier_return_items','ai_usage','audit_logs'])
  then is(tests.count_rows(r, 'a0000000-0000-4000-8000-00000000000a'), 0::bigint,
          format('직원A: 대표·관리자 전용 %s는 자기 서점도 0행', r))
  else cmp_ok(tests.count_rows(r, 'a0000000-0000-4000-8000-00000000000a'), '>', 0::bigint,
          format('직원A: 서점 A의 %s는 보인다', r))
  end
from tests.store_relations() r;

select results_eq($$ select slug::text from stores $$, $$ values ('store-a'::text) $$,
  '직원A: stores는 자기 서점만');
select is_empty(
  $$ select 1 from profiles where email in ('owner-b@b-order.test','staff-b@b-order.test') $$,
  '직원A: 서점 B 멤버의 profiles는 안 보인다');

-- 대표A: 대표 전용까지 자기 서점만
select tests.logout();
select tests.login_as('owner-a@b-order.test');

select is(tests.count_rows(r, 'b0000000-0000-4000-8000-00000000000b'), 0::bigint,
          format('대표A: 서점 B의 %s는 0행', r))
from tests.store_relations() r;

select cmp_ok(tests.count_rows(r, 'a0000000-0000-4000-8000-00000000000a'), '>', 0::bigint,
              format('대표A: 서점 A의 %s는 보인다', r))
from tests.store_relations() r
where r <> all (array['ai_usage','billing_secrets']);   -- ai_usage는 슈퍼유저만, billing_secrets는 서버(service_role)만

-- 소속 없는 계정
select tests.logout();
select tests.login_as('nobody@b-order.test');
select is(
  tests.count_rows(r, 'a0000000-0000-4000-8000-00000000000a')
  + tests.count_rows(r, 'b0000000-0000-4000-8000-00000000000b'), 0::bigint,
  format('소속 없음: %s는 0행', r))
from tests.store_relations() r;

select tests.logout();
select * from finish();
rollback;

-- 지원 접근(BR-08): 대표가 허용한 동안에만 슈퍼유저가 서점 데이터를 읽는다.
begin;
set local search_path = public, extensions;
select no_plan();

select tests.fill_store('a0000000-0000-4000-8000-00000000000a');

-- 대상: store_id 테이블 중, 설계서 6.3에서 슈퍼유저에게 항상 열리는 운영 테이블을 뺀 것
create temporary view support_targets as
select r from tests.store_relations() r
where r <> all (array['memberships','invitations','ownership_transfers','subscriptions','invoices',
                      'usage_counters','ai_usage','audit_logs','billing_secrets','store_business_info']);
grant select on support_targets to authenticated;

select cmp_ok((select count(*) from support_targets), '>=', 15::bigint, '검사 대상이 조회된다');

-- 허용 전
select tests.login_as('super@b-order.test');
select is(tests.count_rows(r, 'a0000000-0000-4000-8000-00000000000a'), 0::bigint, format('허용 전: %s 0행', r))
from support_targets;

-- 허용 중
select tests.logout();
update stores set support_access_until = now() + interval '72 hours'
where id = 'a0000000-0000-4000-8000-00000000000a';
select tests.login_as('super@b-order.test');
select cmp_ok(tests.count_rows(r, 'a0000000-0000-4000-8000-00000000000a'), '>', 0::bigint, format('허용 중: %s 읽기 가능', r))
from support_targets;
select is(tests.count_rows('books', 'b0000000-0000-4000-8000-00000000000b'), 0::bigint,
  '허용하지 않은 서점 B는 계속 0행');
select throws_ok(
  $$ insert into contents (store_id, book_id, channel, body)
     select store_id, id, 'pop', '지원 접근 쓰기' from books
     where store_id = 'a0000000-0000-4000-8000-00000000000a' limit 1 $$,
  '42501', null, '허용 중에도 읽기 전용: 콘텐츠 작성 불가');
select throws_ok($$ update books set memo = 'x' $$, '42501', null,
  '허용 중에도 읽기 전용: 도서 수정 불가');

-- 만료 후
select tests.logout();
update stores set support_access_until = now() - interval '1 second'
where id = 'a0000000-0000-4000-8000-00000000000a';
select tests.login_as('super@b-order.test');
select is(tests.count_rows(r, 'a0000000-0000-4000-8000-00000000000a'), 0::bigint, format('만료 후: %s 0행', r))
from support_targets;

select tests.logout();
select * from finish();
rollback;

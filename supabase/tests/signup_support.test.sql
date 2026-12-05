-- 11단계: 셀프 가입, 지원 접근(S-15), 공개 요금제, 요금제 한도
begin;
set local search_path = public, extensions;
select no_plan();

\set store_a '''a0000000-0000-4000-8000-00000000000a'''
\set store_b '''b0000000-0000-4000-8000-00000000000b'''
\set nobody  '''10000000-0000-4000-8000-000000000006'''

delete from invitations where store_id in (:store_a, :store_b);
delete from memberships where user_id = :nobody;
update stores set support_access_until = null where id in (:store_a, :store_b);
update platform_settings set default_plan_id = 'basic', reserved_slugs = array['admin','signup'];

create temporary table t (name text primary key, value text);
grant all on t to authenticated;

-- =====================================================================
-- 공개 요금제
-- =====================================================================
set local role anon;
select ok(not exists (select 1 from public_plans() where id = 'pilot'), '파일럿은 공개하지 않는다');
select ok((select count(*) >= 2 from public_plans()), '방문자는 공개 요금제를 읽는다');
select throws_ok('select * from plans', '42501', null, 'plans 표는 계속 닫혀 있다');
select throws_ok($$select check_store_slug('abc')$$, '42501', null, '방문자는 슬러그 검사 불가');
select throws_ok($$select create_store('x', 'abc-shop', 'AB')$$, '42501', null, '방문자는 서점을 만들 수 없다');
reset role;

-- =====================================================================
-- 셀프 가입 (F-JOIN-01, FR-G02)
-- =====================================================================
select tests.login_as('owner-a@b-order.test');
select throws_ok($$select create_store('두 번째', 'second-shop', 'AB')$$, 'P0001', 'ALREADY_HAS_STORE',
  '소속 있는 계정은 가입 불가(대표)');
select tests.logout();
select tests.login_as('staff-b@b-order.test');
select throws_ok($$select create_store('두 번째', 'second-shop', 'AB')$$, 'P0001', 'ALREADY_HAS_STORE',
  '소속 있는 계정은 가입 불가(직원)');
select tests.logout();

update auth.users set email_confirmed_at = null where id = :nobody;
select tests.login_as('nobody@b-order.test');
select throws_ok($$select create_store('x', 'new-shop', 'NE')$$, '42501', 'EMAIL_NOT_CONFIRMED', '이메일 인증이 먼저');
select tests.logout();
update auth.users set email_confirmed_at = now() where id = :nobody;

select tests.login_as('nobody@b-order.test');
select is(check_store_slug('Store-A')->>'reason', 'TAKEN', '중복 슬러그(대소문자 무시)');
select is(check_store_slug('admin')->>'reason', 'RESERVED', '예약어');
select is(check_store_slug('a')->>'reason', 'INVALID', '형식');
select is(jsonb_array_length(check_store_slug('store-a')->'suggestions'), 2, '추천 2개');
select is((check_store_slug('new-shop')->>'available')::boolean, true, '사용 가능');
select throws_ok($$select create_store('x', 'admin', 'AB')$$, 'P0001', 'SLUG_RESERVED', '예약어로는 못 만든다');
select throws_ok($$select create_store('x', 'store-a', 'AB')$$, 'P0001', 'SLUG_TAKEN', '중복으로는 못 만든다');
insert into t select 'mine', create_store('새 책방', 'New-Shop', 'NE')::text;
select results_eq(
  $$select slug, role::text, status::text from my_membership()$$,
  $$values ('new-shop'::text, 'owner'::text, 'trial'::text)$$, '가입자가 대표, 상태는 체험');
select results_eq(
  $$select plan_id, trial_ends_at between now() + interval '29 days' and now() + interval '31 days'
      from stores where slug = 'new-shop'$$,
  $$values ('basic'::text, true)$$, '기본 요금제 한도로 30일 체험');
select is((select status::text from subscriptions where store_id = (select value::uuid from t where name = 'mine')),
  'trialing', '체험 구독');
select ok(exists (select 1 from audit_logs where action = 'store.create' and detail ? 'terms_agreed_at'),
  '동의 시각이 감사에 남는다');
select throws_ok($$select create_store('또', 'third-shop', 'AB')$$, 'P0001', 'ALREADY_HAS_STORE', '두 번은 못 만든다');
select tests.logout();

-- =====================================================================
-- 지원 접근: 허용 전 0행 → 허용 중 읽기(기록) → 72시간 후 0행 (S-15)
-- =====================================================================
select tests.fill_store(:store_a);

select tests.login_as('staff-a@b-order.test');
select throws_ok(format('select set_support_access(%L, true)', :store_a), '42501', 'OWNER_ONLY', '직원은 켤 수 없다');
select throws_ok(format('select log_support_view(%L, %L)', :store_a, '고객'), '42501', 'ADMIN_ONLY', '멤버는 기록 함수 불가');
select tests.logout();
select tests.login_as('owner-b@b-order.test');
select throws_ok(format('select set_support_access(%L, true)', :store_a), '42501', 'NOT_FOUND', '다른 서점 대표 불가');
select tests.logout();

select tests.login_as('super@b-order.test');
select is(tests.count_rows('customers', :store_a), 0::bigint, '허용 전: 고객 0행');
select throws_ok(format('select log_support_view(%L, %L)', :store_a, '고객'), '42501', 'SUPPORT_NOT_ALLOWED',
  '허용 전에는 열람 기록도 안 된다');
select throws_ok(format('select set_support_access(%L, true)', :store_a), '42501', 'NOT_FOUND',
  '슈퍼유저가 스스로 켤 수 없다');
select tests.logout();

select tests.login_as('owner-a@b-order.test');
select ok(set_support_access(:store_a, true) between now() + interval '71 hours' and now() + interval '73 hours',
  '켜면 72시간');
select tests.logout();

select tests.login_as('super@b-order.test');
select cmp_ok(tests.count_rows('customers', :store_a), '>', 0::bigint, '허용 중: 고객 읽기');
select lives_ok(format('select log_support_view(%L, %L)', :store_a, '고객'), '열람 기록');
select is(tests.count_rows('customers', :store_b), 0::bigint, '허용하지 않은 서점은 0행');
select throws_ok(format($$select save_customer(%L, '{"name":"x","phone":"01099998888"}')$$, :store_a), '42501', null,
  '허용 중에도 쓰기 불가');
select tests.logout();

select tests.login_as('owner-a@b-order.test');
select results_eq(
  format($$select detail->>'screen', actor_is_admin from audit_logs where store_id = %L and action = 'support_view'$$, :store_a),
  $$values ('고객'::text, true)$$, '대표가 누가 무엇을 봤는지 읽는다');
select tests.logout();

update stores set support_access_until = now() - interval '1 second' where id = :store_a;
select tests.login_as('super@b-order.test');
select is(tests.count_rows('customers', :store_a), 0::bigint, '72시간 후: 0행');
select throws_ok(format('select log_support_view(%L, %L)', :store_a, '고객'), '42501', 'SUPPORT_NOT_ALLOWED', '만료 후 거절');
select tests.logout();
select private.expire_requests();
select is((select support_access_until from stores where id = :store_a), null, '예약 작업이 지난 허용을 비운다');

select tests.login_as('owner-a@b-order.test');
select set_support_access(:store_a, true);
select is(set_support_access(:store_a, false), null, '먼저 끌 수 있다');
select tests.logout();
select tests.login_as('super@b-order.test');
select is(tests.count_rows('customers', :store_a), 0::bigint, '끄면 바로 0행');
select tests.logout();

update stores set status = 'read_only' where id = :store_a;
select tests.login_as('owner-a@b-order.test');
select lives_ok(format('select set_support_access(%L, true)', :store_a), '읽기 전용 서점도 지원 접근은 켠다');
select tests.logout();
update stores set status = 'active', support_access_until = null where id = :store_a;

-- =====================================================================
-- 요금제 한도: 그 기능만 막고 주문 등록·인도는 된다 (C-07, AC-P02)
-- =====================================================================
update plans set max_books = 1, max_members = 1, max_ai_per_month = 0 where id = 'basic';
select tests.login_as('nobody@b-order.test');
insert into t select 'book', (create_book((select value::uuid from t where name = 'mine'), '{"title":"첫 책","price":10000}')).id::text;
select throws_ok(
  format($$select create_book(%L, '{"title":"둘째 책","price":10000}')$$, (select value from t where name = 'mine')),
  'P0001', 'BOOK_LIMIT', '도서 수 한도');
select throws_ok(
  format('select invite_member(%L, %L)', (select value from t where name = 'mine'), 'helper@b-order.test'),
  'P0001', 'MEMBER_LIMIT', '계정 수 한도');
insert into t select 'customer', save_customer((select value::uuid from t where name = 'mine'), '{"name":"손님","phone":"01012340000"}')::text;
insert into t select 'order', (create_order(
  (select value::uuid from t where name = 'mine'), (select value::uuid from t where name = 'customer'),
  jsonb_build_array(jsonb_build_object('book_id', (select value from t where name = 'book'), 'quantity', 1)),
  'visit', gen_random_uuid())->>'order_id');
select ok((select value is not null from t where name = 'order'), '한도에 닿아도 주문 등록');
select lives_ok(format('select complete_order(%L, %L, null, true)', (select value from t where name = 'order'), 'card'),
  '한도에 닿아도 인도');
select tests.logout();
select is(
  check_ai_quota('new-shop', 'search', :nobody)->>'reason', 'LIMIT_STORE', 'AI 월 한도');

select * from finish();
rollback;

-- 12단계: 구독 결제 상태 흐름(F-PLAN-03~05), 웹훅 재전송, S-16(한도 → 결제 실패 → 유예 → 읽기 전용), S-17(해지 후 내보내기)
-- 결제사와 무관하다: 결제 결과는 billing_record_payment가 고객 키·결제 ID·금액·성공 여부로만 받는다.
begin;
set local search_path = public, extensions;
select no_plan();

select tests.fill_store('a0000000-0000-4000-8000-00000000000a');
select tests.fill_store('b0000000-0000-4000-8000-00000000000b');

create temporary table ids (key text primary key, id uuid);
grant all on ids to authenticated;
insert into ids values ('a', 'a0000000-0000-4000-8000-00000000000a'), ('b', 'b0000000-0000-4000-8000-00000000000b');
create function pg_temp.v(p_key text) returns uuid language sql as 'select id from ids where key = p_key';

-- 두 서점의 구독을 결제 가능한 상태로 맞춘다 (파일럿 서점이 아니라 기본 요금제)
update plans set monthly_price = 9900 where id in ('basic', 'pro');
update stores set plan_id = 'basic', status = 'active' where id in (pg_temp.v('a'), pg_temp.v('b'));
update subscriptions set plan_id = 'basic', status = 'active', billing_customer_key = 'bo_test_' || store_id,
  current_period_end = now() + interval '10 days', payment_provider = 'mock', payment_method_label = '테스트 카드'
where store_id in (pg_temp.v('a'), pg_temp.v('b'));

create function pg_temp.rec(p_who text, p_pay text, p_status text, p_code text default null) returns jsonb language sql as
  $$ select billing_record_payment('bo_test_' || pg_temp.v(p_who), p_pay, 9900, p_status, p_code) $$;
create function pg_temp.st(p_who text) returns text language sql as
  $$ select status::text from stores where id = pg_temp.v(p_who) $$;

-- ------------------------------------------------------- 권한
select ok(not has_function_privilege('authenticated', 'billing_record_payment(text,text,integer,text,text,timestamptz)', 'execute')
          and not has_function_privilege('authenticated', 'billing_context(uuid)', 'execute')
          and not has_function_privilege('authenticated', 'purge_closed_store(uuid)', 'execute')
          and not has_function_privilege('anon', 'change_plan(uuid,text)', 'execute')
          and not has_function_privilege('anon', 'export_store_dataset(uuid,text)', 'execute')
          and has_function_privilege('service_role', 'billing_record_payment(text,text,integer,text,text,timestamptz)', 'execute'),
  '결제 기록·빌링키·삭제 함수는 service_role만, 대표 함수는 로그인한 사용자만');
select tests.login_as('owner-a@b-order.test');
select is((select count(*) from billing_secrets), 0::bigint, '대표도 빌링키 테이블은 0행');
select throws_ok($$ select billing_context('a0000000-0000-4000-8000-00000000000a') $$, '42501', null, '대표는 billing_context를 부를 수 없다');
select tests.logout();

-- ------------------------------------------------------- 웹훅 재전송 (같은 결제는 청구 1건)
select is((select pg_temp.rec('a', 'pay_1', 'failed', 'CARD_DECLINED')->>'result'), 'applied', '결제 실패가 반영된다');
select is((select pg_temp.rec('a', 'pay_1', 'failed', 'CARD_DECLINED')->>'result'), 'duplicate', '같은 결제 ID의 재전송은 중복으로 처리된다');
select is((select count(*) from invoices where provider_payment_id = 'pay_1'), 1::bigint, '재전송해도 청구는 1건');
select is(pg_temp.st('a'), 'past_due', '결제 실패 → 서점 past_due');
select is((select status::text from subscriptions where store_id = pg_temp.v('a')), 'past_due', '구독도 past_due');
select ok((select grace_until between now() + interval '13 days 23 hours' and now() + interval '14 days 1 hour'
             from subscriptions where store_id = pg_temp.v('a')), '유예는 14일');
create temporary table g as select grace_until from subscriptions where store_id = pg_temp.v('a');
select is((select pg_temp.rec('a', 'pay_2', 'failed', 'CARD_DECLINED')->>'result'), 'applied', '다음 실패도 기록된다');
select is((select grace_until from subscriptions where store_id = pg_temp.v('a')), (select grace_until from g),
  '이미 유예 중이면 끝나는 날을 늘리지 않는다');
select is((select count(*) from invoices where store_id = pg_temp.v('a')), 3::bigint, '실패 2건 + 시드 1건');
select is((select pg_temp.rec('b', 'pay_1', 'paid')->>'result'), 'duplicate', '다른 서점이 같은 결제 ID를 보내도 반영하지 않는다');
select is(pg_temp.st('b'), 'active', '서점 B는 그대로');
select is(billing_record_payment('bo_unknown', 'pay_x', 9900, 'paid')->>'result', 'unknown_customer', '모르는 고객 키는 무시한다');
select throws_ok($$ select billing_record_payment('bo_unknown', 'pay_y', 9900, 'refunded') $$, '22023', null, '모르는 상태는 입력 오류');

select is((select pg_temp.rec('a', 'pay_3', 'paid')->>'result'), 'applied', '결제 성공이 반영된다');
select is(pg_temp.st('a'), 'active', '결제 성공 → active 복귀');
select is((select grace_until from subscriptions where store_id = pg_temp.v('a')), null, '유예가 지워진다');
create temporary table pe as select current_period_end from subscriptions where store_id = pg_temp.v('a');
select ok((select current_period_end > now() + interval '38 days' from pe), '결제 기간이 한 달 늘어난다(남은 기간 뒤로)');
select pg_temp.rec('a', 'pay_3', 'paid');
select is((select current_period_end from subscriptions where store_id = pg_temp.v('a')), (select current_period_end from pe),
  '성공 재전송은 기간을 또 늘리지 않는다');
select is((select count(*) from invoices where provider_payment_id = 'pay_3' and status = 'paid'), 1::bigint, '성공도 청구 1건');

-- 실패로 기록된 건이 같은 결제 ID로 나중에 성공하면 청구서가 paid로 바뀐다(새 행은 없다)
select pg_temp.rec('a', 'pay_4', 'failed', 'TIMEOUT');
select pg_temp.rec('a', 'pay_4', 'paid');
select is((select status::text from invoices where provider_payment_id = 'pay_4'), 'paid', '같은 ID의 실패가 성공으로 바뀐다');
select is(pg_temp.st('a'), 'active', '복귀한다');

-- 정기 결제 대상: 유예 중이거나 기간이 끝난 구독만, 청구 시작 스위치가 켜져 있을 때
insert into billing_secrets (store_id, billing_key) values (pg_temp.v('a'), 'key-a')
on conflict (store_id) do update set billing_key = 'key-a';
select is((select count(*) from billing_charge_candidates() where store_id = pg_temp.v('a')), 0::bigint, '스위치가 꺼져 있으면 대상이 없다');
update platform_settings set billing_enabled = true;
select is((select count(*) from billing_charge_candidates() where store_id = pg_temp.v('a')), 0::bigint, '기간이 남았으면 대상이 아니다');
update subscriptions set current_period_end = now() - interval '1 minute' where store_id = pg_temp.v('a');
select is((select count(*) from billing_charge_candidates() where store_id = pg_temp.v('a')), 1::bigint, '기간이 끝나면 대상이다');
select billing_mark_attempt(pg_temp.v('a'));
select is((select count(*) from billing_charge_candidates() where store_id = pg_temp.v('a')), 0::bigint, '하루에 한 번만 시도한다');
update subscriptions set canceled_at = now(), last_attempt_at = null where store_id = pg_temp.v('a');
select is((select count(*) from billing_charge_candidates() where store_id = pg_temp.v('a')), 0::bigint, '해지 예약은 결제하지 않는다');
update subscriptions set canceled_at = null, current_period_end = now() + interval '10 days' where store_id = pg_temp.v('a');
update platform_settings set billing_enabled = false;

-- ------------------------------------------------------- 체험 종료 → past_due (스위치가 켜져 있을 때만)
delete from billing_secrets where store_id = pg_temp.v('b');
update stores set status = 'trial', trial_ends_at = now() - interval '1 hour' where id = pg_temp.v('b');
select private.advance_billing();
select is(pg_temp.st('b'), 'trial', '청구 시작 스위치가 꺼져 있으면 체험이 끝나도 그대로');
update platform_settings set billing_enabled = true;
select private.advance_billing();
select is(pg_temp.st('b'), 'past_due', '체험 종료 + 결제 수단 없음 → past_due');
select ok((select grace_until > now() + interval '13 days' from subscriptions where store_id = pg_temp.v('b')), '14일 유예가 시작된다');
update platform_settings set billing_enabled = false;
update stores set status = 'active', trial_ends_at = null where id = pg_temp.v('b');
update subscriptions set status = 'active', grace_until = null where store_id = pg_temp.v('b');

-- =====================================================================
-- S-16: 도서 한도 → 결제 실패 → 유예 → 읽기 전용 → 재결제
-- =====================================================================
select tests.login_as('staff-a@b-order.test');
insert into ids select 'book', (select id from create_book(pg_temp.v('a'), '{"title":"결제시험","price":10000}'));
insert into ids select 'sup', id from suppliers where store_id = pg_temp.v('a') and name = '한빛총판';
select receive_stock(pg_temp.v('a'), pg_temp.v('sup'),
  jsonb_build_array(jsonb_build_object('book_id', pg_temp.v('book'), 'qty', 5)), gen_random_uuid());
select tests.logout();
insert into customers (store_id, name, phone_normalized) values (pg_temp.v('a'), '결제고객', '01077770001');
insert into ids select 'cust', id from customers where store_id = pg_temp.v('a') and phone_normalized = '01077770001';
create function pg_temp.order(p_idem uuid default gen_random_uuid()) returns jsonb language sql as
  $$ select create_order(pg_temp.v('a'), pg_temp.v('cust'),
       jsonb_build_array(jsonb_build_object('book_id', pg_temp.v('book'), 'quantity', 1)), 'phone', p_idem) $$;

select tests.login_as('staff-a@b-order.test');
insert into ids select 'o_ready', ((select pg_temp.order())->>'order_id')::uuid;
select set_order_status(pg_temp.v('o_ready'), 'ready');
insert into ids select 'o_conf', ((select pg_temp.order())->>'order_id')::uuid;
select tests.logout();

-- 도서 한도에 도달
update plans set max_books = (select count(*) from books where store_id = pg_temp.v('a') and is_active) where id = 'basic';
select tests.login_as('staff-a@b-order.test');
select throws_ok($$ select create_book(pg_temp.v('a'), '{"title":"한도 초과","price":1000}') $$, 'P0001', 'BOOK_LIMIT', '한도 도달: 도서 추가만 막힌다');
select lives_ok($$ select pg_temp.order() $$, '한도 도달: 주문 등록은 된다');
select tests.logout();

-- 결제 실패 → 유예 중에는 정상 사용
select pg_temp.rec('a', 's16_fail', 'failed', 'CARD_DECLINED');
select is(pg_temp.st('a'), 'past_due', 'S-16: 결제 실패 → past_due');
select tests.login_as('staff-a@b-order.test');
select lives_ok($$ select pg_temp.order() $$, 'S-16: 유예 중에는 주문 등록이 된다');
select is((select grace_until is not null from jsonb_to_record(store_billing_state(pg_temp.v('a'))) as x(grace_until timestamptz)),
  true, 'S-16: 직원도 유예 끝나는 날을 본다(배너)');
select tests.logout();
select tests.login_as('staff-b@b-order.test');
select is(store_billing_state(pg_temp.v('a')), null, '다른 서점 멤버는 청구 상태를 못 본다');
select tests.logout();

-- 유예가 끝나기 전에는 예약 작업이 상태를 바꾸지 않는다
update platform_settings set billing_enabled = true;
select private.advance_billing();
select is(pg_temp.st('a'), 'past_due', '유예 기간 안에는 past_due 그대로');
-- 유예 종료 → 읽기 전용
update subscriptions set grace_until = now() - interval '1 second' where store_id = pg_temp.v('a');
select private.advance_billing();
select is(pg_temp.st('a'), 'read_only', 'S-16: 유예 종료 → read_only');
select tests.login_as('staff-a@b-order.test');
select throws_ok($$ select pg_temp.order() $$, '42501', 'STORE_READ_ONLY', 'S-16: 읽기 전용에서 주문 등록 불가');
select throws_ok($$ select complete_order(pg_temp.v('o_conf'), 'cash') $$, '42501', 'STORE_READ_ONLY', 'S-16: 읽기 전용에서 확인 주문 완료 불가');
select is((complete_order(pg_temp.v('o_ready'), 'cash'))->>'created', 'true', 'S-16: 읽기 전용에서도 수령가능 주문은 완료된다');
select tests.logout();
select tests.login_as('owner-a@b-order.test');
select is((select count(*) from subscriptions where store_id = pg_temp.v('a')), 1::bigint, '읽기 전용에서도 대표는 구독을 본다');
select lives_ok($$ select change_plan(pg_temp.v('a'), 'pro') $$, '읽기 전용에서도 요금제 변경은 된다');
select tests.logout();
-- 재결제 → 정상
select pg_temp.rec('a', 's16_ok', 'paid');
select is(pg_temp.st('a'), 'active', 'S-16: 재결제 → active');
select tests.login_as('staff-a@b-order.test');
select lives_ok($$ select pg_temp.order() $$, 'S-16: 정상으로 돌아와 주문 등록이 된다');
select tests.logout();
update platform_settings set billing_enabled = false;

-- ------------------------------------------------------- 요금제 변경
select tests.login_as('owner-a@b-order.test');
select throws_ok($$ select change_plan(pg_temp.v('a'), 'pro') $$, 'P0001', 'SAME_PLAN', '같은 요금제로는 바꿀 수 없다');
select throws_ok($$ select change_plan(pg_temp.v('a'), 'pilot') $$, 'P0001', 'PLAN_UNAVAILABLE', '비공개 요금제(파일럿)는 고를 수 없다');
select throws_ok($$ select change_plan(pg_temp.v('b'), 'pro') $$, '42501', 'OWNER_ONLY', '다른 서점의 요금제는 못 바꾼다');
select tests.logout();
update plans set max_members = 1 where id = 'basic';
select tests.login_as('owner-a@b-order.test');
select throws_ok($$ select change_plan(pg_temp.v('a'), 'basic') $$, 'P0001', 'OVER_LIMIT', '사용량이 새 한도보다 많으면 내릴 수 없다');
select tests.logout();
select tests.login_as('staff-a@b-order.test');
select throws_ok($$ select change_plan(pg_temp.v('a'), 'basic') $$, '42501', 'OWNER_ONLY', '직원은 요금제를 못 바꾼다');
select tests.logout();

-- =====================================================================
-- 슈퍼유저 콘솔 (A-05)
-- =====================================================================
update plans set monthly_price = 0 where id = 'pro';
select tests.login_as('super@b-order.test');
select throws_ok($$ select admin_set_billing_enabled(true) $$, 'P0001', 'PRICE_UNSET', '가격이 없으면 청구 시작을 켤 수 없다');
select tests.logout();
update plans set monthly_price = 9900 where id = 'pro';
select tests.login_as('super@b-order.test');
select lives_ok($$ select admin_set_billing_enabled(true) $$, '가격이 모두 있으면 켤 수 있다');
select lives_ok($$ select admin_set_billing_enabled(false) $$, '끌 수 있다');
select ok((select count(*) >= 2 from admin_billing_overview()), 'A-05: 서점별 결제 상태 목록');
select ok((select count(*) >= 5 from admin_invoices(100)), 'A-05: 청구 이력');
select tests.logout();
select tests.login_as('owner-a@b-order.test');
select throws_ok($$ select admin_billing_overview() $$, '42501', 'ADMIN_ONLY', '대표는 콘솔 함수를 부를 수 없다');
select throws_ok($$ select admin_set_billing_enabled(true) $$, '42501', 'ADMIN_ONLY', '대표는 청구 시작을 못 켠다');
select tests.logout();

update stores set status = 'read_only' where id = pg_temp.v('a');
update subscriptions set status = 'past_due', grace_until = now() - interval '1 day' where store_id = pg_temp.v('a');
select tests.login_as('super@b-order.test');
select throws_ok($$ select admin_extend_billing(pg_temp.v('a'), 7, ' ') $$, '22023', 'REASON_REQUIRED', '수동 연장은 사유가 필요하다');
select lives_ok($$ select admin_extend_billing(pg_temp.v('a'), 7, '입금 확인 대기') $$, '읽기 전용 서점을 수동 연장한다');
select tests.logout();
select is(pg_temp.st('a'), 'past_due', '수동 연장 → 유예로 돌아온다');
select ok((select grace_until between now() + interval '6 days' and now() + interval '8 days'
             from subscriptions where store_id = pg_temp.v('a')), '유예가 7일 남는다');
select is((select count(*) from audit_logs where store_id = pg_temp.v('a') and action = 'platform.billing_extend' and actor_is_admin), 1::bigint,
  '수동 연장이 플랫폼 감사에 남는다');
create temporary table inv as select id from invoices where provider_payment_id = 'pay_3';
grant select on inv to authenticated;
select tests.login_as('super@b-order.test');
select lives_ok($$ select admin_record_refund((select id from inv), '고객 요청') $$, '환불을 기록한다');
select throws_ok($$ select admin_record_refund((select id from inv), '다시') $$, 'P0001', 'NOT_PAID', '이미 환불로 기록한 청구서는 다시 못 한다');
select tests.logout();
select is((select status::text from invoices where id = (select id from inv)), 'refunded', '청구서가 refunded');
update stores set status = 'active' where id = pg_temp.v('a');
update subscriptions set status = 'active', grace_until = null where store_id = pg_temp.v('a');

-- =====================================================================
-- S-17: 해지 후 내보내기에 다른 서점 데이터가 없다
-- =====================================================================
-- 서점 B에만 있는 표식
insert into books (store_id, book_code, title, price) values (pg_temp.v('b'), 'OB-B-ONLY', 'B-ONLY-도서', 1000);
insert into customers (store_id, name, phone_normalized) values (pg_temp.v('b'), 'B-ONLY-고객', '01066660001');

select tests.login_as('owner-a@b-order.test');
select is((cancel_subscription(pg_temp.v('a')))->>'closed', 'false', '결제 기간이 남아 있으면 해지는 예약된다');
select is(pg_temp.st('a'), 'active', '해지 예약 중에도 서점은 쓸 수 있다');
select throws_ok($$ select cancel_subscription(pg_temp.v('a')) $$, 'P0001', 'ALREADY_CANCELED', '이미 해지 예약한 서점');
select lives_ok($$ select resume_subscription(pg_temp.v('a')) $$, '해지 예약을 철회한다');
select is((select canceled_at from subscriptions where store_id = pg_temp.v('a')), null, '철회하면 해지 예약이 지워진다');
select cancel_subscription(pg_temp.v('a'));
select tests.logout();
select tests.login_as('staff-a@b-order.test');
select throws_ok($$ select cancel_subscription(pg_temp.v('a')) $$, '42501', 'OWNER_ONLY', '직원은 해지할 수 없다');
select tests.logout();

-- 기간이 끝나면 예약 작업이 닫는다
update subscriptions set current_period_end = now() - interval '1 minute' where store_id = pg_temp.v('a');
select private.advance_billing();
select is(pg_temp.st('a'), 'closed', '기간이 끝나면 해지(closed)로 닫힌다');
select ok((select closed_at is not null from stores where id = pg_temp.v('a')), 'closed_at이 기록된다');
select is((select count(*) from billing_secrets where store_id = pg_temp.v('a')), 0::bigint, '결제 수단(빌링키)은 지워진다');
select is(pg_temp.st('b'), 'active', '서점 B는 그대로');

create temporary table expected as select
  (select count(*) from books where store_id = pg_temp.v('a')) as books,
  (select count(*) from customers where store_id = pg_temp.v('a')) as customers,
  (select count(*) from sales where store_id = pg_temp.v('a')) as sales,
  (select count(*) from orders where store_id = pg_temp.v('a')) as orders;
grant select on expected to authenticated;
select tests.login_as('owner-a@b-order.test');
select is((select count(*) from books), 0::bigint, '해지 후에는 RLS로 서점 데이터를 읽을 수 없다');
select cmp_ok((select count(*) from export_store_dataset(pg_temp.v('a'), 'books')), '=',
  (select books from expected), '그래서 내보내기는 전용 함수로 한다: 도서');
select cmp_ok((select count(*) from export_store_dataset(pg_temp.v('a'), 'customers')), '=',
  (select customers from expected), '고객');
select cmp_ok((select count(*) from export_store_dataset(pg_temp.v('a'), 'sales')), '=',
  (select sales from expected), '판매');
select cmp_ok((select count(*) from export_store_dataset(pg_temp.v('a'), 'orders')), '>=',
  (select orders from expected), '주문(품목별 행)');
select cmp_ok((select count(*) from export_store_dataset(pg_temp.v('a'), 'receipts')), '>', 0::bigint, '입고');
select cmp_ok((select count(*) from export_store_dataset(pg_temp.v('a'), 'supplier_returns')), '>', 0::bigint, '매입처 반품');
select is(
  (select count(*) from unnest(array['books','orders','customers','sales','receipts','supplier_returns']) k,
          lateral export_store_dataset(pg_temp.v('a'), k) j where j::text like '%B-ONLY%'),
  0::bigint, 'S-17: 내보내기 어느 종류에도 서점 B의 데이터가 없다');
select throws_ok($$ select export_store_dataset(pg_temp.v('a'), 'secrets') $$, '22023', null, '모르는 종류는 거절');
select throws_ok($$ select export_store_dataset(pg_temp.v('b'), 'books') $$, '42501', 'OWNER_ONLY', 'S-17: 대표A는 서점 B를 내보낼 수 없다');
select lives_ok($$ select log_store_export(pg_temp.v('a')) $$, '내보내기를 기록한다');
select tests.logout();
select tests.login_as('owner-b@b-order.test');
select throws_ok($$ select export_store_dataset(pg_temp.v('a'), 'books') $$, '42501', 'OWNER_ONLY', 'S-17: 대표B도 서점 A를 내보낼 수 없다');
select tests.logout();
select tests.login_as('staff-a@b-order.test');
select throws_ok($$ select export_store_dataset(pg_temp.v('a'), 'books') $$, '42501', 'OWNER_ONLY', '직원은 내보낼 수 없다');
select tests.logout();
select is((select count(*) from audit_logs where store_id = pg_temp.v('a') and action = 'store.export'), 1::bigint, '내보내기 기록이 남는다');

-- ------------------------------------------------------- 90일 뒤 삭제 (설계서 10.1)
update stores set closed_at = now() - interval '89 days' where id = pg_temp.v('a');
select throws_ok($$ select purge_closed_store(pg_temp.v('a')) $$, 'P0001', 'NOT_PURGEABLE', '90일 전에는 삭제하지 않는다');
select throws_ok($$ select purge_closed_store(pg_temp.v('b')) $$, 'P0001', 'NOT_PURGEABLE', '열려 있는 서점은 삭제하지 않는다');
select throws_ok($$ delete from stock_movements where store_id = 'b0000000-0000-4000-8000-00000000000b' $$, '42501', null,
  '열린 서점의 이력은 지울 수 없다');
select throws_ok($$ delete from stock_movements where store_id = 'a0000000-0000-4000-8000-00000000000a' $$, '42501', null,
  '해지 후 90일 전에는 이력도 지울 수 없다');
update stores set closed_at = now() - interval '91 days' where id = pg_temp.v('a');
select is((select count(*) from billing_purge_candidates() where store_id = pg_temp.v('a')), 1::bigint, '삭제 대상에 오른다');
select lives_ok($$ select purge_closed_store(pg_temp.v('a')) $$, '90일이 지나면 삭제된다');
select is((select count(*) from books where store_id = pg_temp.v('a')), 0::bigint, '도서가 지워진다');
select is((select count(*) from orders where store_id = pg_temp.v('a')), 0::bigint, '주문이 지워진다');
select is((select count(*) from stock_movements where store_id = pg_temp.v('a')), 0::bigint, '재고 이력이 지워진다');
select is((select count(*) from memberships where store_id = pg_temp.v('a')), 0::bigint, '대표 소속이 해제된다');
select is((select count(*) from invoices where store_id = pg_temp.v('a')) > 0, true, '청구 기록은 남는다');
select ok((select count(*) > 0 from audit_logs where store_id = pg_temp.v('a')), '감사 로그는 남는다');
select ok((select purged_at is not null and address is null and phone is null from stores where id = pg_temp.v('a')),
  '서점 행은 남고 연락처는 비워진다');
select ok((select count(*) > 0 from books where store_id = pg_temp.v('b')), '서점 B의 데이터는 그대로');
select throws_ok($$ select purge_closed_store(pg_temp.v('a')) $$, 'P0001', 'NOT_PURGEABLE', '두 번 삭제하지 않는다');

select * from finish();
rollback;

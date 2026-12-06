-- 9단계: 서점 설정, 직원 초대·해제, 대표 양도, 로고 저장소, 예약 작업
begin;
set local search_path = public, extensions;
select no_plan();

\set store_a '''a0000000-0000-4000-8000-00000000000a'''
\set store_b '''b0000000-0000-4000-8000-00000000000b'''
\set owner_a '''10000000-0000-4000-8000-000000000002'''
\set staff_a '''10000000-0000-4000-8000-000000000003'''
\set staff_b '''10000000-0000-4000-8000-000000000005'''
\set nobody  '''10000000-0000-4000-8000-000000000006'''

-- 로컬에서 앱을 쓰며 생긴 데이터에 흔들리지 않게 두 서점의 초대·양도·초과 멤버를 비운다
delete from invitations where store_id in (:store_a, :store_b);
delete from ownership_transfers where store_id in (:store_a, :store_b);
delete from memberships where store_id in (:store_a, :store_b)
  and user_id not in (select id from auth.users where email in
    ('owner-a@b-order.test','staff-a@b-order.test','owner-b@b-order.test','staff-b@b-order.test'));
update memberships set role = 'owner', status = 'active' where user_id in (:owner_a, '10000000-0000-4000-8000-000000000004');

create function pg_temp.owners(p_store uuid) returns bigint language sql security definer as
  $$ select count(*) from public.memberships where store_id = p_store and role = 'owner' and status = 'active' $$;
create function pg_temp.member_id(p_user uuid) returns uuid language sql security definer as
  $$ select id from public.memberships where user_id = p_user and status = 'active' $$;
create temporary table t_token (name text primary key, token text, id uuid);
grant all on t_token to authenticated;

-- =====================================================================
-- 직원은 대표 함수를 못 쓴다
-- =====================================================================
select tests.login_as('staff-a@b-order.test');
select throws_ok(format('select invite_member(%L, %L)', :store_a, 'new@b-order.test'), '42501', 'OWNER_ONLY',
  '직원은 invite_member 불가');
select throws_ok(format('select remove_member(%L)', pg_temp.member_id(:owner_a)), '42501', 'OWNER_ONLY',
  '직원은 remove_member 불가');
select throws_ok(format('select request_ownership_transfer(%L, %L)', :store_a, :staff_a), '42501', 'OWNER_ONLY',
  '직원은 양도를 요청할 수 없다');
select throws_ok(format('select update_store_settings(%L, %L)', :store_a, '{"name":"x"}'), '42501', 'OWNER_ONLY',
  '직원은 설정을 바꿀 수 없다');
select ok((select count(*) >= 2 from store_member_names('a0000000-0000-4000-8000-00000000000a')),
  '직원도 이력에 쓸 이름을 읽는다');
select is_empty('select * from store_member_names(''b0000000-0000-4000-8000-00000000000b'')',
  '다른 서점의 이름은 안 준다');
select throws_ok('update memberships set role = ''owner''', '42501', null, '멤버십 직접 수정 불가');
select tests.logout();

select tests.login_as('owner-b@b-order.test');
select throws_ok(format('select invite_member(%L, %L)', :store_a, 'new@b-order.test'), '42501', 'NOT_FOUND',
  '다른 서점 대표는 초대할 수 없다');
select throws_ok(format('select remove_member(%L)', pg_temp.member_id(:staff_a)), '42501', 'NOT_FOUND',
  '다른 서점 대표는 해제할 수 없다');
select throws_ok(format('select update_store_settings(%L, %L)', :store_a, '{"name":"x"}'), '42501', 'NOT_FOUND',
  '다른 서점 설정을 바꿀 수 없다');

-- =====================================================================
-- 초대: 계정 수 한도(basic 3 = 대표 + 직원 + 대기 1)
-- =====================================================================
insert into t_token (name, token, id)
select 'first', r->>'token', (r->>'invitation_id')::uuid from invite_member(:store_b, ' Nobody@B-Order.test ') r;
select is((select email::text from invitations where id = (select id from t_token where name = 'first')),
  'nobody@b-order.test', '이메일은 소문자·공백 제거');
select is((select token_hash from invitations where id = (select id from t_token where name = 'first')),
  encode(extensions.digest((select token from t_token where name = 'first'), 'sha256'), 'hex'),
  '토큰은 해시만 저장');
select ok((select expires_at between now() + interval '6 days 23 hours' and now() + interval '7 days'
             from invitations where id = (select id from t_token where name = 'first')), '7일 유효');
select throws_ok(format('select invite_member(%L, %L)', :store_b, 'second@b-order.test'), 'P0001', 'MEMBER_LIMIT',
  '활성 멤버 + 대기 초대가 한도면 거절');
select lives_ok(format('insert into t_token select %L, r->>''token'', (r->>''invitation_id'')::uuid from invite_member(%L, %L) r',
  'resend', :store_b, 'nobody@b-order.test'), '같은 이메일 재발송은 한 번만 센다');
select is((select id from t_token where name = 'resend'), (select id from t_token where name = 'first'),
  '재발송은 같은 초대의 토큰을 바꾼다');
select isnt((select token from t_token where name = 'resend'), (select token from t_token where name = 'first'),
  '이전 링크는 못 쓴다');
select throws_ok(format('select invite_member(%L, %L)', :store_b, 'STAFF-B@b-order.test'), 'P0001', 'ALREADY_MEMBER',
  '이미 이 서점 멤버');
select throws_ok(format('select invite_member(%L, %L)', :store_b, 'not-an-email'), '22023', 'INVALID_INPUT', '이메일 형식');
select lives_ok(format('select cancel_invitation(%L)', (select id from t_token where name = 'first')), '초대 취소');
select throws_ok(format('select cancel_invitation(%L)', (select id from t_token where name = 'first')),
  'P0001', 'INVITE_CLOSED', '두 번 취소할 수 없다');
select is((select invite_member(:store_b, 'staff-a@b-order.test')->>'other_store'), 'true',
  '다른 서점 소속이면 알려 주되 초대는 만든다');
select tests.logout();
delete from invitations where store_id = :store_b;

-- =====================================================================
-- S-12: 한 계정 한 서점, 해제 후 다른 서점 초대 수락
-- =====================================================================
update stores set plan_id = 'pro' where id in (:store_a, :store_b);

select tests.login_as('owner-a@b-order.test');
insert into t_token (name, token) select 'b-to-a', invite_member(:store_a, 'staff-b@b-order.test')->>'token';
select tests.logout();
select tests.login_as('owner-b@b-order.test');
insert into t_token (name, token) select 'a-to-b', invite_member(:store_b, 'staff-a@b-order.test')->>'token';
select tests.logout();

select tests.login_as('staff-b@b-order.test');
select throws_ok(format('select accept_invitation(%L)', (select token from t_token where name = 'b-to-a')),
  'P0001', 'INVITE_OTHER_STORE', 'S-12: 서점 B 직원은 서점 A 초대를 수락할 수 없다');
select tests.logout();

-- 직원A가 담당하는 진행 중 주문 1건, 완료된 주문 1건
insert into orders (id, store_id, order_no, customer_id, channel, status, assignee_id, idempotency_key, created_by)
select v.id::uuid, :store_a, v.no, (select id from customers where store_id = :store_a order by phone_normalized limit 1),
       'visit', v.status::order_status, :staff_a, gen_random_uuid(), :staff_a
  from (values ('c0000000-0000-4000-8000-000000000001', 'T9-OPEN', 'ready'),
               ('c0000000-0000-4000-8000-000000000002', 'T9-DONE', 'completed')) v(id, no, status);

select tests.login_as('owner-a@b-order.test');
select throws_ok(format('select remove_member(%L)', pg_temp.member_id(:owner_a)), 'P0001', 'CANNOT_REMOVE_OWNER',
  '대표 행은 해제할 수 없다');
select ok((remove_member(pg_temp.member_id(:staff_a))->>'orders_moved')::int >= 1, '직원A 해제');
select is((select assignee_id from orders where order_no = 'T9-OPEN'), :owner_a::uuid, '진행 중 담당 주문은 대표에게');
select is((select assignee_id from orders where order_no = 'T9-DONE'), :staff_a::uuid, '끝난 주문의 담당자는 보존');
select is((select created_by from orders where order_no = 'T9-OPEN'), :staff_a::uuid, '등록자 이력은 보존');
select ok(exists (select 1 from order_events where order_id = 'c0000000-0000-4000-8000-000000000001'
                    and note like '담당자 변경:%'), '담당자 변경 이력');
select ok(exists (select 1 from audit_logs where store_id = :store_a and action = 'member.remove'), '감사 기록');
select ok(exists (select 1 from store_member_names(:store_a) where user_id = :staff_a), '해제된 직원 이름도 보인다');
select tests.logout();

select tests.login_as('staff-a@b-order.test');
select is_empty('select 1 from orders', '해제된 직원은 서점 데이터를 못 읽는다');
select is_empty('select * from store_member_names(''a0000000-0000-4000-8000-00000000000a'')',
  '해제된 직원은 이름 목록도 못 읽는다');
select is(accept_invitation((select token from t_token where name = 'a-to-b')), 'store-b',
  'S-12: 해제 후에는 서점 B 초대를 수락할 수 있다');
select tests.logout();

-- 반대 방향: 직원B도 B에서 해제되면 A에 합류할 수 있다
select tests.login_as('owner-b@b-order.test');
select lives_ok(format('select remove_member(%L)', pg_temp.member_id(:staff_b)), '직원B 해제');
select tests.logout();
select tests.login_as('staff-b@b-order.test');
select is(accept_invitation((select token from t_token where name = 'b-to-a')), 'store-a',
  'S-12: 직원B 해제 후 다른 서점 초대 수락');
select tests.logout();
select is((select count(*) from memberships where user_id = :staff_a), 2::bigint, '이전 소속 행은 남는다');

-- =====================================================================
-- 대표 양도 (S-13). 지금 서점 A = 대표A + 직원B
-- =====================================================================
select tests.login_as('owner-a@b-order.test');
select throws_ok(format('select request_ownership_transfer(%L, %L)', :store_a, :staff_a), 'P0001', 'NOT_STAFF',
  '이 서점 직원에게만 넘길 수 있다');
select throws_ok(format('select request_ownership_transfer(%L, %L)', :store_a, :owner_a), 'P0001', 'NOT_STAFF',
  '자기 자신에게는 안 된다');
insert into t_token (name, id) select 't1', request_ownership_transfer(:store_a, :staff_b);
select throws_ok(format('select request_ownership_transfer(%L, %L)', :store_a, :staff_b), 'P0001', 'TRANSFER_PENDING',
  '진행 중 요청은 1건');
select throws_ok(format('select respond_ownership_transfer(%L, true)', (select id from t_token where name = 't1')),
  '42501', 'NOT_FOUND', '요청한 대표는 대신 수락할 수 없다');
select is(pg_temp.owners(:store_a), 1::bigint, '양도 중 대표 1명');
select tests.logout();

select tests.login_as('owner-b@b-order.test');
select throws_ok(format('select respond_ownership_transfer(%L, true)', (select id from t_token where name = 't1')),
  '42501', 'NOT_FOUND', '다른 사람은 수락할 수 없다');
select tests.logout();

-- 거절
select tests.login_as('staff-b@b-order.test');
select lives_ok(format('select respond_ownership_transfer(%L, false)', (select id from t_token where name = 't1')), '거절');
select throws_ok(format('select respond_ownership_transfer(%L, true)', (select id from t_token where name = 't1')),
  'P0001', 'TRANSFER_NOT_PENDING', '거절한 요청은 수락할 수 없다');
select is(pg_temp.owners(:store_a), 1::bigint, '거절 후 대표 1명');
select tests.logout();

-- 취소
select tests.login_as('owner-a@b-order.test');
insert into t_token (name, id) select 't2', request_ownership_transfer(:store_a, :staff_b);
select lives_ok(format('select cancel_ownership_transfer(%L)', (select id from t_token where name = 't2')), '요청 취소');
insert into t_token (name, id) select 't3', request_ownership_transfer(:store_a, :staff_b);
select tests.logout();

-- 만료
update ownership_transfers set expires_at = now() - interval '1 minute' where id = (select id from t_token where name = 't3');
select tests.login_as('staff-b@b-order.test');
select throws_ok(format('select respond_ownership_transfer(%L, true)', (select id from t_token where name = 't3')),
  'P0001', 'TRANSFER_EXPIRED', '만료된 요청은 수락할 수 없다');
select tests.logout();
select is(pg_temp.owners(:store_a), 1::bigint, '만료 후 대표 1명');

-- 수락: 만료된 pending이 남아 있어도 새 요청은 된다
select tests.login_as('owner-a@b-order.test');
insert into t_token (name, id) select 't4', request_ownership_transfer(:store_a, :staff_b);
select tests.logout();
select tests.login_as('staff-b@b-order.test');
select lives_ok(format('select respond_ownership_transfer(%L, true)', (select id from t_token where name = 't4')), '수락');
select tests.logout();
select is(pg_temp.owners(:store_a), 1::bigint, '양도 후 대표 1명');
select results_eq(
  $$ select user_id, role::text from memberships
      where store_id = 'a0000000-0000-4000-8000-00000000000a' and status = 'active' order by user_id $$,
  $$ values ('10000000-0000-4000-8000-000000000002'::uuid, 'staff'),
            ('10000000-0000-4000-8000-000000000005'::uuid, 'owner') $$,
  '받은 직원이 대표, 이전 대표는 직원');
select ok(exists (select 1 from audit_logs where store_id = :store_a and action = 'ownership.accept'), '감사 기록');
select tests.login_as('owner-a@b-order.test');
select throws_ok(format('select invite_member(%L, %L)', :store_a, 'x@b-order.test'), '42501', 'OWNER_ONLY',
  '이전 대표는 더 이상 초대할 수 없다');
select tests.logout();

-- 받는 직원을 해제하면 요청은 취소된다
select tests.login_as('staff-b@b-order.test');
insert into t_token (name, id) select 't5', request_ownership_transfer(:store_a, :owner_a);
select lives_ok(format('select remove_member(%L)', pg_temp.member_id(:owner_a)), '받는 직원 해제');
select is((select status::text from ownership_transfers where id = (select id from t_token where name = 't5')),
  'canceled', '해제하면 양도 요청 취소');
select tests.logout();

-- =====================================================================
-- 서점 설정 (지금 서점 A 대표 = 직원B 계정)
-- =====================================================================
select tests.login_as('staff-b@b-order.test');
select lives_ok(format('select update_store_settings(%L, %L)', :store_a,
  '{"name":" 새 이름 ","order_prefix":"ZZ","pickup_hold_days":30,"genres":["소설","시","소설"],"phone":""}'), '설정 저장');
select results_eq($$ select name, order_prefix, pickup_hold_days, cardinality(genres), phone from stores $$,
  $$ values ('새 이름', 'ZZ', 30, 2, null::text) $$, '저장 값');
select is((select detail->'order_prefix' from audit_logs where action = 'store.update' order by id desc limit 1),
  '{"old":"OB","new":"ZZ"}'::jsonb, '감사 기록에 이전 값 → 새 값');
select throws_ok(format('select update_store_settings(%L, %L)', :store_a, '{"slug":"other"}'), '22023', 'INVALID_INPUT',
  '슬러그는 바꿀 수 없다');
select throws_ok(format('select update_store_settings(%L, %L)', :store_a, '{"plan_id":"pro"}'), '22023', 'INVALID_INPUT',
  '요금제는 바꿀 수 없다');
select throws_ok(format('select update_store_settings(%L, %L)', :store_a, '{"order_prefix":"A"}'), '22023', 'INVALID_INPUT',
  '접두어 2~4자');
select throws_ok(format('select update_store_settings(%L, %L)', :store_a, '{"pickup_hold_days":61}'), '22023', 'INVALID_INPUT',
  '보관 일수 1~60');
select throws_ok(format('select update_store_settings(%L, %L)', :store_a, '{"logo_url":"https://evil.test/a.png"}'),
  '22023', 'INVALID_INPUT', '외부 주소 로고 거절');
select throws_ok(format('select update_store_settings(%L, %L)', :store_a,
  '{"logo_url":"b0000000-0000-4000-8000-00000000000b/a.png"}'), '22023', 'INVALID_INPUT', '다른 서점 폴더 거절');

-- 로고 저장소 격리
select lives_ok($$ insert into storage.objects (bucket_id, name)
  values ('store-logos', 'a0000000-0000-4000-8000-00000000000a/t9.png') $$, '대표는 자기 서점 폴더에 올린다');
select throws_ok($$ insert into storage.objects (bucket_id, name)
  values ('store-logos', 'b0000000-0000-4000-8000-00000000000b/t9.png') $$, '42501', null, '다른 서점 폴더는 불가');
select tests.logout();
select tests.login_as('owner-b@b-order.test');
select is_empty($$ select 1 from storage.objects where name = 'a0000000-0000-4000-8000-00000000000a/t9.png' $$,
  '다른 서점 로고 파일 목록은 안 보인다');
select tests.logout();
select tests.login_as('staff-a@b-order.test');  -- 지금 서점 B 직원
select throws_ok($$ insert into storage.objects (bucket_id, name)
  values ('store-logos', 'b0000000-0000-4000-8000-00000000000b/t9.png') $$, '42501', null, '직원은 올릴 수 없다');
select tests.logout();

-- =====================================================================
-- 예약 작업
-- =====================================================================
select results_eq($$ select jobname, schedule from cron.job where jobname like 'b-order-%' order by jobname $$,
  $$ values ('b-order-advance-billing', '0 19 * * *'), ('b-order-expire-requests', '0 18 * * *'),
            ('b-order-integrity-check', '0 20 * * *') $$,
  '예약 작업 등록(서울 03:00, 04:00, 05:00)');

insert into invitations (id, store_id, email, token_hash, expires_at)
values ('d0000000-0000-4000-8000-000000000001', :store_a, 'old@b-order.test', 't9-old', now() - interval '1 minute'),
       ('d0000000-0000-4000-8000-000000000002', :store_a, 'live@b-order.test', 't9-live', now() + interval '1 day');
insert into ownership_transfers (id, store_id, from_user_id, to_user_id, expires_at)
values ('d0000000-0000-4000-8000-000000000003', :store_a, :staff_b, :owner_a, now() - interval '1 minute');
select private.expire_requests();
select results_eq($$ select email::text, expired_at is not null from invitations where token_hash like 't9-%' order by email $$,
  $$ values ('live@b-order.test', false), ('old@b-order.test', true) $$, '지난 초대만 만료 표시');
select is((select status::text from ownership_transfers where id = 'd0000000-0000-4000-8000-000000000003'),
  'expired', '지난 양도 요청 expired');

insert into books (id, store_id, book_code, title, price, on_hand_qty, created_by)
values ('e0000000-0000-4000-8000-000000000001', :store_a, 'T9-BAD', '어긋난 책', 1000, 3, :owner_a),
       ('e0000000-0000-4000-8000-000000000002', :store_a, 'T9-OK', '맞는 책', 1000, 0, :owner_a);
select private.check_integrity();
select results_eq(
  $$ select target_id, (detail->>'on_hand')::int, (detail->>'movements')::int from audit_logs
      where action = 'integrity_alert'
        and target_id in ('e0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000002') $$,
  $$ values ('e0000000-0000-4000-8000-000000000001'::uuid, 3, 0) $$,
  '어긋난 도서만 integrity_alert');

select tests.login_as('owner-b@b-order.test');
select throws_ok('select private.check_integrity()', '42501', null, '로그인 사용자는 점검 함수를 부를 수 없다');
select tests.logout();

select * from finish();
rollback;

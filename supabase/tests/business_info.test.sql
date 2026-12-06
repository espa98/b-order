-- 사업자 정보(Q-05): 대표만 저장, 직원·다른 서점은 못 읽음, 결제 수단 등록 전에 필수
begin;
set local search_path = public, extensions;
select no_plan();

select tests.fill_store('a0000000-0000-4000-8000-00000000000a');
select tests.fill_store('b0000000-0000-4000-8000-00000000000b');
delete from store_business_info where store_id = 'a0000000-0000-4000-8000-00000000000a';

create temporary table ids (key text primary key, id uuid);
grant all on ids to authenticated;
insert into ids values ('a', 'a0000000-0000-4000-8000-00000000000a'), ('b', 'b0000000-0000-4000-8000-00000000000b');
create function pg_temp.v(p_key text) returns uuid language sql as 'select id from ids where key = p_key';
create function pg_temp.info(p_no text, p_name text default '오후책방', p_rep text default '김대표') returns jsonb language sql as
  $$ select jsonb_build_object('business_no', p_no, 'business_name', p_name, 'representative_name', p_rep) $$;

-- 체크 숫자
select is(private.valid_business_no('1234567891'), true, '체크 숫자가 맞는 번호');
select is(private.valid_business_no('2208162517'), true, '실제 형식의 다른 번호');
select is(private.valid_business_no('1234567890'), false, '체크 숫자가 틀리면 거절');
select is(private.valid_business_no('123456789'), false, '9자리는 거절');
select is(private.valid_business_no('12345678a1'), false, '숫자가 아닌 글자는 거절');
select ok(not has_function_privilege('anon', 'save_business_info(uuid,jsonb)', 'execute'), 'anon은 저장 함수를 실행할 수 없다');

-- 결제 수단은 사업자 정보 없이 저장되지 않는다 (서버 함수, service_role)
select throws_ok($$ select billing_save_payment_method(pg_temp.v('a'), 'mock', 'key', '카드', null) $$, 'P0001', 'BUSINESS_INFO_REQUIRED',
  '사업자 정보가 없으면 결제 수단을 저장할 수 없다');
select is((billing_context(pg_temp.v('a')))->>'has_business_info', 'false', 'billing_context: 사업자 정보 없음');

-- 대표 저장
select tests.login_as('owner-a@b-order.test');
select throws_ok($$ select save_business_info(pg_temp.v('a'), pg_temp.info('1234567890')) $$, '22023', null, '체크 숫자가 틀린 번호는 저장 불가');
select throws_ok($$ select save_business_info(pg_temp.v('a'), pg_temp.info('1234567891', ' ')) $$, '22023', null, '상호가 비면 저장 불가');
select throws_ok($$ select save_business_info(pg_temp.v('a'), pg_temp.info('1234567891', '상호', '')) $$, '22023', null, '대표자명이 비면 저장 불가');
select throws_ok(format($$ select save_business_info(pg_temp.v('a'), pg_temp.info('1234567891', %L)) $$, repeat('가', 101)), '22023', null, '상호는 100자까지');
select lives_ok($$ select save_business_info(pg_temp.v('a'), pg_temp.info('123-45-67891', ' 오후책방 ', '김대표')) $$, '하이픈이 있어도 저장된다');
select results_eq($$ select business_no, business_name, representative_name from store_business_info $$,
  $$ values ('1234567891'::text, '오후책방'::text, '김대표'::text) $$, '숫자만, 공백 정리해 저장된다');
select lives_ok($$ select save_business_info(pg_temp.v('a'), pg_temp.info('2208162517', '새 상호', '박대표')) $$, '다시 저장하면 바뀐다');
select is((select count(*) from store_business_info), 1::bigint, '서점당 1행');
select is((select business_name from store_business_info), '새 상호', '최신 값');
select throws_ok($$ select save_business_info(pg_temp.v('b'), pg_temp.info('1234567891')) $$, '42501', 'OWNER_ONLY', '다른 서점에는 저장할 수 없다');
select throws_ok($$ insert into store_business_info (store_id, business_no, business_name, representative_name)
                    values (pg_temp.v('a'), '1234567891', 'x', 'y') $$, '42501', null, '직접 insert는 막힌다');
select throws_ok($$ update store_business_info set business_name = 'x' $$, '42501', null, '직접 update는 막힌다');
select tests.logout();
select is((select count(*) from audit_logs where store_id = pg_temp.v('a') and action = 'billing.business_info'), 2::bigint, '저장은 감사 기록에 남는다');
select is((select count(*) from audit_logs where store_id = pg_temp.v('a') and action = 'billing.business_info' and detail::text like '%2208162517%'), 0::bigint,
  '감사 기록에 번호는 없다');

-- 이제 결제 수단을 저장할 수 있다
select is((billing_context(pg_temp.v('a')))->>'has_business_info', 'true', 'billing_context: 사업자 정보 있음');
select lives_ok($$ select billing_save_payment_method(pg_temp.v('a'), 'mock', 'key', '카드', null) $$, '사업자 정보가 있으면 결제 수단 저장');

-- 읽기: 직원·다른 서점은 못 읽고, 슈퍼유저는 읽는다
select tests.login_as('staff-a@b-order.test');
select is((select count(*) from store_business_info), 0::bigint, '직원은 못 읽는다');
select throws_ok($$ select save_business_info(pg_temp.v('a'), pg_temp.info('1234567891')) $$, '42501', 'OWNER_ONLY', '직원은 저장할 수 없다');
select tests.logout();
select tests.login_as('owner-b@b-order.test');
select is((select count(*) from store_business_info where store_id = pg_temp.v('a')), 0::bigint, '다른 서점 대표는 못 읽는다');
select is((select count(*) from store_business_info), 1::bigint, '자기 서점 것만');
select tests.logout();
select tests.login_as('super@b-order.test');
select is((select count(*) from store_business_info where store_id in (pg_temp.v('a'), pg_temp.v('b'))), 2::bigint, '슈퍼유저는 두 서점 모두 읽는다(사후 확인)');
select throws_ok($$ select save_business_info(pg_temp.v('a'), pg_temp.info('1234567891')) $$, '42501', 'OWNER_ONLY', '슈퍼유저도 대신 저장할 수 없다');
select tests.logout();

-- 읽기 전용 서점의 대표도 저장한다(결제 수단 교체와 함께)
update stores set status = 'read_only' where id = pg_temp.v('a');
select tests.login_as('owner-a@b-order.test');
select lives_ok($$ select save_business_info(pg_temp.v('a'), pg_temp.info('1234567891')) $$, '읽기 전용에서도 저장된다');
select tests.logout();

select * from finish();
rollback;

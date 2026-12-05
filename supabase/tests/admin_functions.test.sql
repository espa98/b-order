-- 10단계: 슈퍼유저 콘솔 함수, 파일럿 서점, 감사·오류 기록의 읽기 범위
begin;
set local search_path = public, extensions;
select no_plan();

\set store_a '''a0000000-0000-4000-8000-00000000000a'''
\set store_b '''b0000000-0000-4000-8000-00000000000b'''
\set owner_a '''10000000-0000-4000-8000-000000000002'''
\set staff_a '''10000000-0000-4000-8000-000000000003'''
\set owner_b '''10000000-0000-4000-8000-000000000004'''
\set nobody  '''10000000-0000-4000-8000-000000000006'''

-- 로컬에서 앱을 쓰며 생긴 데이터에 흔들리지 않게 정리한다
delete from invitations where store_id in (:store_a, :store_b);
delete from ownership_transfers where store_id in (:store_a, :store_b);
delete from memberships where user_id = :nobody;
update stores set support_access_until = null, status = 'active', plan_id = 'pro' where id = :store_a;
update stores set status = 'trial', plan_id = 'basic', trial_ends_at = now() + interval '3 days' where id = :store_b;

select tests.fill_store(:store_a);
insert into audit_logs (store_id, action) values (:store_a, 'integrity_alert');
insert into external_errors (service, detail) values ('yes24', 'HTTP 500'), ('ai', 'HTTP 429');

create temporary table t (name text primary key, value text);
grant all on t to authenticated;

-- =====================================================================
-- 슈퍼유저가 아니면 아무것도 못 한다
-- =====================================================================
select tests.login_as('owner-a@b-order.test');
select throws_ok(q, '42501', 'ADMIN_ONLY', '대표는 불가: ' || q)
from unnest(array[
  $$select admin_invite_owner('a0000000-0000-4000-8000-00000000000a', 'x@b-order.test')$$,
  $$select admin_suspend_store('b0000000-0000-4000-8000-00000000000b', '사유')$$,
  $$select admin_unsuspend_store('b0000000-0000-4000-8000-00000000000b', '사유')$$,
  $$select admin_extend_trial('b0000000-0000-4000-8000-00000000000b', 7, '사유')$$,
  $$select admin_change_plan('a0000000-0000-4000-8000-00000000000a', 'pilot', '사유')$$,
  $$select admin_replace_owner('a0000000-0000-4000-8000-00000000000a', '10000000-0000-4000-8000-000000000003', '사유')$$,
  $$select * from admin_store_list()$$,
  $$select * from admin_usage()$$,
  $$select admin_platform_usage()$$,
  $$select admin_store_detail('b0000000-0000-4000-8000-00000000000b')$$,
  $$select * from admin_error_counts()$$,
  $$select admin_create_notice('t', 'b', null, null)$$,
  $$select admin_delete_notice(gen_random_uuid())$$,
  $$select admin_update_settings(true, array['admin'], 'basic')$$,
  $$select admin_update_plan('basic', 100, null, 100000)$$
]) q;
-- create_store는 셀프 가입에도 쓰인다: 소속 있는 계정은 거절(파일럿 경로는 슈퍼유저만)
select throws_ok($$select create_store('x', 'abc-store', 'AB')$$, 'P0001', 'ALREADY_HAS_STORE', '대표는 서점을 더 만들 수 없다');
select is_empty('select * from external_errors', '대표는 외부 서비스 오류를 못 읽는다');
select throws_ok($$insert into external_errors (service, detail) values ('ai', 'x')$$, '42501', null,
  '로그인 사용자는 오류를 기록할 수 없다');
select throws_ok($$insert into notices (title, body) values ('x', 'y')$$, '42501', null, '공지 직접 쓰기 불가');
select throws_ok($$update stores set plan_id = 'pro'$$, '42501', null, '서점 직접 수정 불가');
select tests.logout();

-- =====================================================================
-- 읽기 범위: 고객·주문 0행, 감사는 플랫폼 기록만
-- =====================================================================
select tests.login_as('super@b-order.test');
select is(tests.count_rows(r, :store_a), 0::bigint, '지원 접근 없이 ' || r || ' 0행')
from unnest(array['customers','orders','order_items','sales','returns']) r;
select results_eq(
  $$select action from audit_logs where store_id = 'a0000000-0000-4000-8000-00000000000a'$$,
  $$values ('integrity_alert'::text)$$,
  '서점 감사 기록은 안 보이고 정합성 알림만 보인다');
select is((select count(*) from external_errors where detail in ('HTTP 500', 'HTTP 429')) >= 2, true,
  '슈퍼유저는 외부 서비스 오류를 읽는다');
select ok((select count(*) > 0 from admin_error_counts(14) where service = 'ai'), '일별 오류 건수');
select tests.logout();

update stores set support_access_until = now() + interval '1 hour' where id = :store_a;
select tests.login_as('super@b-order.test');
select ok(exists (select 1 from audit_logs where store_id = :store_a and action = 'test'),
  '지원 접근 허용 중에는 서점 감사 기록을 읽는다');
select tests.logout();
update stores set support_access_until = null where id = :store_a;

select tests.login_as('owner-a@b-order.test');
select ok(exists (select 1 from audit_logs where store_id = :store_a and action = 'test'),
  '대표는 자기 서점 감사 기록을 그대로 읽는다');
select tests.logout();

-- =====================================================================
-- 파일럿 서점 생성과 대표 초대 (UF-05)
-- =====================================================================
select tests.login_as('super@b-order.test');
select throws_ok($$select create_store('x', 'admin', 'AB')$$, 'P0001', 'SLUG_RESERVED', '예약어 거절');
select throws_ok($$select create_store('x', 'store-a', 'AB')$$, 'P0001', 'SLUG_TAKEN', '중복 슬러그 거절');
select throws_ok($$select create_store('x', 'No_Good', 'AB')$$, '22023', 'INVALID_INPUT', '슬러그 형식');
select throws_ok($$select create_store('x', 'good-slug', 'a')$$, '22023', 'INVALID_INPUT', '접두어 형식');
insert into t select 'pilot', create_store('  파일럿 책방 ', 'Pilot-Test-1', 'PT')::text;
select results_eq(
  $$select name, slug::text, status::text, plan_id, order_prefix from stores where slug = 'pilot-test-1'$$,
  $$values ('파일럿 책방'::text, 'pilot-test-1'::text, 'active'::text, 'pilot'::text, 'PT'::text)$$,
  '파일럿 요금제의 정상 서점이 만들어진다');
select is_empty($$select 1 from memberships where store_id = (select value::uuid from t where name = 'pilot')$$,
  '슈퍼유저는 멤버가 되지 않는다');

insert into t select 'old', admin_invite_owner((select value::uuid from t where name = 'pilot'), 'wrong@b-order.test')->>'token';
insert into t select 'token', admin_invite_owner((select value::uuid from t where name = 'pilot'), 'nobody@b-order.test')->>'token';
select is((select count(*) from invitations
            where store_id = (select value::uuid from t where name = 'pilot') and canceled_at is null), 1::bigint,
  '다른 이메일로 다시 보내면 이전 초대는 취소된다');
select is((admin_store_detail((select value::uuid from t where name = 'pilot'))->'owner_invitation'->>'email'),
  'nobody@b-order.test', '상세에 대기 중 대표 초대');
select tests.logout();

select tests.login_as('nobody@b-order.test');
select throws_ok(format('select accept_invitation(%L)', (select value from t where name = 'old')),
  'P0001', 'INVITE_NOT_FOUND', '취소된 초대는 못 쓴다');
select is(accept_invitation((select value from t where name = 'token')), 'pilot-test-1', '대표 초대 수락');
select is((select role::text from my_membership()), 'owner', '수락하면 대표');
select tests.logout();

select tests.login_as('super@b-order.test');
select throws_ok(
  format('select admin_invite_owner(%L, %L)', (select value from t where name = 'pilot'), 'x@b-order.test'),
  'P0001', 'OWNER_EXISTS', '대표가 있으면 대표 초대 불가');

-- =====================================================================
-- 정지·해제·체험 연장·요금제·대표 교체: 사유 필수, 플랫폼 감사
-- =====================================================================
select throws_ok(format('select admin_suspend_store(%L, %L)', :store_b, '  '), '22023', 'REASON_REQUIRED', '사유 필수: 정지');
select throws_ok(format('select admin_unsuspend_store(%L, null)', :store_b), '22023', 'REASON_REQUIRED', '사유 필수: 해제');
select throws_ok(format('select admin_extend_trial(%L, 7, %L)', :store_b, ''), '22023', 'REASON_REQUIRED', '사유 필수: 연장');
select throws_ok(format('select admin_change_plan(%L, %L, %L)', :store_b, 'pro', ''), '22023', 'REASON_REQUIRED', '사유 필수: 요금제');
select throws_ok(format('select admin_replace_owner(%L, %L, %L)', :store_a, :staff_a, ''), '22023', 'REASON_REQUIRED', '사유 필수: 대표 교체');

select lives_ok(format('select admin_extend_trial(%L, 7, %L)', :store_b, '검토 기간'), '체험 연장');
select ok((select trial_ends_at > now() + interval '9 days' from stores where id = :store_b), '남은 기간에 더한다');
select throws_ok(format('select admin_extend_trial(%L, 7, %L)', :store_a, '사유'), 'P0001', 'NOT_TRIAL', '체험 서점만 연장');
select throws_ok(format('select admin_extend_trial(%L, 91, %L)', :store_b, '사유'), '22023', 'INVALID_INPUT', '90일까지');

select lives_ok(format('select admin_suspend_store(%L, %L)', :store_b, '약관 위반'), '정지');
select throws_ok(format('select admin_suspend_store(%L, %L)', :store_b, '또'), 'P0001', 'ALREADY_SUSPENDED', '중복 정지');
select is((select status::text || ' ' || suspended_reason from stores where id = :store_b), 'suspended 약관 위반', '정지 사유 저장');
select tests.logout();
select tests.login_as('owner-b@b-order.test');
select ok(not is_store_member(:store_b), '정지 서점의 대표는 데이터에 접근하지 못한다');
select tests.logout();
select tests.login_as('super@b-order.test');
select lives_ok(format('select admin_unsuspend_store(%L, %L)', :store_b, '소명 확인'), '해제');
select is((select status::text from stores where id = :store_b), 'trial', '정지 전 상태로 돌아간다');
select throws_ok(format('select admin_unsuspend_store(%L, %L)', :store_b, '사유'), 'P0001', 'NOT_SUSPENDED', '정지가 아니면 해제 불가');

select lives_ok(format('select admin_change_plan(%L, %L, %L)', :store_b, 'pilot', '파일럿 참여'), '파일럿 지정');
select results_eq(
  format('select plan_id, status::text, trial_ends_at is null from stores where id = %L', :store_b),
  $$values ('pilot'::text, 'active'::text, true)$$, '파일럿은 무료: 체험 종료가 없어진다');
select throws_ok(format('select admin_change_plan(%L, %L, %L)', :store_b, 'pilot', '사유'), 'P0001', 'SAME_PLAN', '같은 요금제');

select throws_ok(format('select admin_replace_owner(%L, %L, %L)', :store_a, :owner_b, '연락 두절'), 'P0001', 'NOT_STAFF',
  '다른 서점 사람은 대표가 될 수 없다');
select lives_ok(format('select admin_replace_owner(%L, %L, %L)', :store_a, :staff_a, '연락 두절'), '대표 교체');
select results_eq(
  format('select user_id, role::text from memberships where store_id = %L and user_id in (%L, %L) order by user_id',
         :store_a, :owner_a, :staff_a),
  format('values (%L::uuid, ''staff''::text), (%L::uuid, ''owner''::text)', :owner_a, :staff_a),
  '직원이 대표가 되고 이전 대표는 직원');

select is(
  (select count(distinct action) from audit_logs
    where store_id in (:store_a, :store_b) and actor_is_admin and detail ? 'reason' and action like 'platform.%'),
  5::bigint, '다섯 조치가 사유와 함께 플랫폼 감사에 남는다');

-- =====================================================================
-- 목록·상세·사용량: 숫자만
-- =====================================================================
select ok(exists (select 1 from admin_store_list() where slug = 'store-a' and member_count >= 2 and last_activity_at is not null),
  '서점 목록에 계정 수·최근 활동');
select ok((select month_orders >= 1 and books >= 5 and max_members = 10 from admin_usage() where slug = 'store-a'),
  '사용량 숫자');
select ok(admin_store_detail(:store_a)::text !~ '홍길동|010-0000|OB-261203-001|오후의 서점',
  '상세에는 고객·주문·도서 내용이 없다');
select is((admin_store_detail(gen_random_uuid())), null, '없는 서점은 null');
select ok(admin_platform_usage() ?& array['ai_public','ai_member','ai_admin','yes24'], '플랫폼 합계');

-- =====================================================================
-- 공지·설정
-- =====================================================================
select throws_ok($$select admin_create_notice('t', 'b', now(), now() - interval '1 day')$$, '22023', 'INVALID_INPUT',
  '끝이 시작보다 앞설 수 없다');
insert into t select 'notice', admin_create_notice('점검 안내', '새벽 점검', null, null)::text;
select tests.logout();
select tests.login_as('staff-b@b-order.test');
select ok(exists (select 1 from notices where title = '점검 안내'), '멤버는 공지를 읽는다');
select is_empty('select * from platform_settings', '멤버는 플랫폼 설정을 못 읽는다');
select tests.logout();
select tests.login_as('super@b-order.test');
select lives_ok(format('select admin_delete_notice(%L)', (select value from t where name = 'notice')), '공지 삭제');

select throws_ok($$select admin_update_settings(false, array['admin'], 'pilot')$$, '22023', 'INVALID_INPUT',
  '파일럿은 기본 요금제가 될 수 없다');
select lives_ok($$select admin_update_settings(true, array['admin', ' New ', 'new', ''], 'pro')$$, '설정 저장');
select results_eq(
  'select yes24_data_to_ai, reserved_slugs, default_plan_id from platform_settings',
  $$values (true, array['admin','new'], 'pro'::text)$$, '예약어는 소문자·중복 제거');
select lives_ok($$select admin_update_plan('basic', 4, null, 500)$$, '요금제 한도 변경');
select is((select max_members || '/' || coalesce(max_books::text, '무제한') || '/' || max_ai_per_month
             from plans where id = 'basic'), '4/무제한/500', '한도가 바뀐다');
select ok((select count(*) >= 3 from audit_logs where store_id is null and actor_is_admin
            and action in ('platform.notice_create','platform.settings_update','platform.plan_limits')),
  '플랫폼 작업은 서점 없이 감사에 남는다');
select tests.logout();

select * from finish();
rollback;

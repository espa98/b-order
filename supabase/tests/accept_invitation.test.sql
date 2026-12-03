-- F-STORE-04 초대 수락
begin;
set local search_path = public, extensions;
select plan(14);

create function pg_temp.invite(p_token text, p_email text, p_expires interval default '7 days') returns void
language sql as $$
  insert into public.invitations (store_id, email, token_hash, expires_at, invited_by)
  values ('a0000000-0000-4000-8000-00000000000a', p_email,
          encode(extensions.digest(p_token, 'sha256'), 'hex'), now() + p_expires,
          '10000000-0000-4000-8000-000000000002');
$$;

delete from invitations;
select pg_temp.invite('t-other-store', 'staff-b@b-order.test');
select pg_temp.invite('t-expired', 'owner-b@b-order.test', '-1 minute');
select pg_temp.invite('t-ok', 'NOBODY@b-order.test');

select ok(not has_function_privilege('anon', 'accept_invitation(text)', 'execute'), 'anon은 실행할 수 없다');
select throws_ok($$ select accept_invitation('t-ok') $$, '42501', 'AUTH_REQUIRED', '로그인 필요');

select tests.login_as('staff-b@b-order.test');
select throws_ok($$ select accept_invitation('t-other-store') $$, 'P0001', 'INVITE_OTHER_STORE',
  '다른 서점 소속 계정은 거절');
select throws_ok($$ select accept_invitation('t-ok') $$, 'P0001', 'INVITE_EMAIL_MISMATCH',
  '초대받은 이메일이 아니면 거절');
select throws_ok($$ select accept_invitation('no-such-token') $$, 'P0001', 'INVITE_NOT_FOUND', '없는 토큰');
select tests.logout();

select tests.login_as('owner-b@b-order.test');
select throws_ok($$ select accept_invitation('t-expired') $$, 'P0001', 'INVITE_EXPIRED', '만료된 초대 거절');
select tests.logout();

select is((select count(*) from memberships where store_id = 'a0000000-0000-4000-8000-00000000000a'), 2::bigint,
  '거절된 요청은 멤버를 늘리지 않는다');

-- 정상 수락 (이메일 대소문자 무시)
select tests.login_as('nobody@b-order.test');
select is(accept_invitation('t-ok'), 'store-a', '수락하면 슬러그를 돌려준다');
select results_eq($$ select slug, role::text from my_membership() $$, $$ values ('store-a', 'staff') $$,
  '직원 멤버십이 생긴다');
select throws_ok($$ select accept_invitation('t-ok') $$, 'P0001', 'INVITE_USED', '두 번 수락할 수 없다');
select tests.logout();

select is((select count(*) from audit_logs
           where action = 'invitation_accepted' and actor_id = '10000000-0000-4000-8000-000000000006'),
  1::bigint, '수락한 계정의 감사 이력 1건');

-- 읽기 전용 서점에는 합류할 수 없다 (설계서 3장)
delete from memberships where user_id = '10000000-0000-4000-8000-000000000006';
update stores set status = 'read_only' where id = 'a0000000-0000-4000-8000-00000000000a';
delete from invitations;
select pg_temp.invite('t-readonly', 'nobody@b-order.test');
select tests.login_as('nobody@b-order.test');
select throws_ok($$ select accept_invitation('t-readonly') $$, 'P0001', 'INVITE_STORE_UNAVAILABLE',
  '읽기 전용 서점은 거절');
select tests.logout();

select is((select count(*) from invitations where accepted_at is not null), 0::bigint, '거절된 초대는 사용 처리하지 않는다');
select is((select count(*) from memberships where user_id = '10000000-0000-4000-8000-000000000006'), 0::bigint,
  '멤버십도 생기지 않는다');

select * from finish();
rollback;

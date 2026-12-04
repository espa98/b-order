-- AI 한도 (F-LAND-06, BR-06·07). 로컬 DB의 기존 기록과 무관하도록 트랜잭션 안에서 비우고 시작한다.
begin;
set local search_path = public, extensions;
select plan(20);

delete from ai_usage;
delete from usage_counters;

create temporary table ids (key text primary key, id uuid);
grant all on ids to service_role;
insert into ids select 'staff', id from auth.users where email = 'staff-a@b-order.test';
insert into ids select 'staff_b', id from auth.users where email = 'staff-b@b-order.test';
insert into ids select 'admin', id from auth.users where email = 'super@b-order.test';
create function pg_temp.v(p_key text) returns uuid language sql as 'select id from ids where key = p_key';

create function pg_temp.visit(p_ip text default 'ip1', p_session text default 's1') returns jsonb language sql as
  $$ select record_ai_usage('store-a', 'search', null, p_ip, p_session, '질문') $$;
create function pg_temp.staff() returns jsonb language sql as
  $$ select record_ai_usage('store-a', 'search', pg_temp.v('staff'), null, null, '질문') $$;
create function pg_temp.counts() returns text language sql as
  $$ select coalesce(sum(ai_public_count), 0) || '/' || coalesce(sum(ai_member_count), 0)
       from usage_counters where store_id = 'a0000000-0000-4000-8000-00000000000a' $$;

select ok(not has_function_privilege('anon', 'check_ai_quota(text,ai_kind,uuid,text,text)', 'execute')
          and not has_function_privilege('authenticated', 'record_ai_usage(text,ai_kind,uuid,text,text,text,boolean)', 'execute'),
  'anon·로그인 사용자는 실행할 수 없다');

-- ------------------------------------------------- 방문자 분당 10회
select is((select count(*)::int from generate_series(1, 10) where (pg_temp.visit()->>'allowed')::boolean), 10, '방문자 10번까지 허용');
select is(pg_temp.visit()->>'reason', 'RATE', '11번째는 분당 제한으로 거절');
select ok((pg_temp.visit()->>'retry_after')::int between 1 and 60, '다시 가능한 초를 알려 준다');
select is(pg_temp.visit('ip1', 'other')->>'reason', 'RATE', '세션을 바꿔도 같은 IP면 거절');
select is(pg_temp.visit('ip2', 's1')->>'reason', 'RATE', 'IP를 바꿔도 같은 세션이면 거절');
select is(pg_temp.visit('ip2', 's2')->>'allowed', 'true', '다른 방문자는 허용');
select is(pg_temp.counts(), '11/0', '거절한 요청은 기록하지 않는다');
select is(record_ai_usage('store-a', 'search', null, 'ip1', 's1', '질문', true)->>'allowed', 'true', '캐시 응답은 제한에 걸리지 않는다');
select is(pg_temp.counts(), '11/0', '캐시 응답은 횟수에 넣지 않는다');

-- ------------------------------------------------- 방문자 하루 100회
delete from ai_usage;
insert into ai_usage (store_id, is_public, session_key, ip_hash, kind, created_at)
select 'a0000000-0000-4000-8000-00000000000a', true, 's3', 'ip3', 'search',
       (date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul') + interval '1 millisecond' * n
  from generate_series(1, 99) n;
select is(pg_temp.visit('ip3', 's3')->>'allowed', 'true', '100번째는 허용');
update ai_usage set created_at = created_at - interval '2 minutes'
 where created_at > now() - interval '1 minute'
   and created_at - interval '2 minutes' >= date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
select is(pg_temp.visit('ip3', 's3')->>'reason', 'LIMIT_DAY', '101번째는 하루 제한으로 거절');

-- ------------------------------------------------- 방문자 몫 70%
delete from ai_usage;
delete from usage_counters;
insert into plans (id, name, max_members, max_ai_per_month, is_public) values ('ai-small', '시험', 3, 10, false);
update stores set plan_id = 'ai-small' where slug = 'store-a';
select count(*) from generate_series(1, 7) where (pg_temp.visit()->>'allowed')::boolean;
select is(pg_temp.visit()->>'reason', 'LIMIT_PUBLIC', '방문자 몫(7/10)을 다 쓰면 방문자는 거절');
select is(pg_temp.staff()->>'allowed', 'true', '직원 AI는 나머지로 동작한다');
select count(*) from generate_series(1, 2) where (pg_temp.staff()->>'allowed')::boolean;
select is(pg_temp.staff()->>'reason', 'LIMIT_STORE', '서점 월 한도를 다 쓰면 직원도 거절');

-- ------------------------------------------------- 슈퍼유저
select is(record_ai_usage('store-a', 'search', pg_temp.v('admin'), null, null, '질문')->>'allowed', 'true', '슈퍼유저는 한도와 무관');
select is(pg_temp.counts(), '7/3', '슈퍼유저 호출은 서점 카운터를 올리지 않는다');
select is((select count(*)::int from ai_usage where user_id = pg_temp.v('admin') and store_id is null), 1, '플랫폼 사용량으로 기록');

-- ------------------------------------------------- 그 밖
select is(record_ai_usage('store-a', 'content', null, 'ip9', 's9')->>'reason', 'FORBIDDEN', '방문자는 콘텐츠를 만들 수 없다');
select is(check_ai_quota('store-b', 'search', pg_temp.v('staff'), 'ip9', 's9')->>'caller', 'public',
  '다른 서점에서는 방문자로 센다');

select * from finish();
rollback;

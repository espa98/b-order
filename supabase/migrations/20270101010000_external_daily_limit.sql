-- 공용 API 키(예스24·정보나루)의 하루 호출 수. 앱이 부르기 전에 한도 안인지 여기서 판정한다.
-- 서점 데이터가 아니라 플랫폼 전체 합계라 store_id가 없다. 정책 없음 → service_role만.
create table external_daily_calls (
  service text not null,
  day     date not null,
  count   integer not null,
  primary key (service, day)
);
alter table external_daily_calls enable row level security;
revoke all on external_daily_calls from anon, authenticated;
grant all on external_daily_calls to service_role;

-- 서울 날짜 기준. p_limit 안이면 1을 더하고 true, 이미 찼으면 세지 않고 false.
create function take_external_call(p_service text, p_limit integer)
returns boolean
language sql security definer set search_path = public as $$
  with taken as (
    insert into external_daily_calls as c (service, day, count)
    select p_service, (now() at time zone 'Asia/Seoul')::date, 1 where p_limit > 0
    on conflict (service, day) do update set count = c.count + 1 where c.count < p_limit
    returning 1
  )
  select exists (select 1 from taken)
$$;
revoke execute on function take_external_call(text, integer) from public, anon, authenticated;
grant execute on function take_external_call(text, integer) to service_role;

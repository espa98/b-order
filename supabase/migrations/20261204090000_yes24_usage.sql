-- 4단계: 예스24 호출 수 기록 (NFR-10). 서버가 service role로만 부른다.
-- 방문자 호출도 세야 하는데 public_store_profile은 서점 id를 주지 않으므로 슬러그를 받는다.
create function record_yes24_call(p_slug text)
returns void
language sql security definer set search_path = public, extensions as $$
  insert into usage_counters (store_id, month, yes24_count)
  select s.id, to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM'), 1
  from stores s where s.slug = p_slug::citext
  on conflict (store_id, month) do update set yes24_count = usage_counters.yes24_count + 1;
$$;

revoke execute on function record_yes24_call(text) from public, anon, authenticated;
grant execute on function record_yes24_call(text) to service_role;

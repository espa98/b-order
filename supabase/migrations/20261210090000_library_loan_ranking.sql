-- 도서관 정보나루 인기대출(홈 "도서관 인기대출" 탭): 공용 캐시·호출 수·오류 기록에 정보나루를 더한다.
-- 순위 캐시는 예스24와 같은 ranking_cache를 쓴다(kind 'library', period 'none', category는 조건 키, 서점 구분 없음).
alter table ranking_cache drop constraint if exists ranking_cache_kind_check;
alter table ranking_cache add constraint ranking_cache_kind_check check (kind in ('bestseller','steady','new','library'));

alter table external_errors drop constraint if exists external_errors_service_check;
alter table external_errors add constraint external_errors_service_check check (service in ('yes24','ai','payment','library'));

-- 정보나루 호출 수(공용 키 한도 1일 30,000건). 예스24와 같은 방식으로 서점·월별로 센다.
alter table usage_counters add column library_count integer not null default 0;

create function record_library_call(p_slug text)
returns void
language sql security definer set search_path = public, extensions as $$
  insert into usage_counters (store_id, month, library_count)
  select s.id, to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM'), 1
  from stores s where s.slug = p_slug::citext
  on conflict (store_id, month) do update set library_count = usage_counters.library_count + 1;
$$;

revoke execute on function record_library_call(text) from public, anon, authenticated;
grant execute on function record_library_call(text) to service_role;

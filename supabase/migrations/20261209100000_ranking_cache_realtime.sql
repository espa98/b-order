-- 베스트셀러 실시간 탭: ranking_cache.period에 'realtime' 추가 (주별 탭은 실시간으로 대체)
alter table ranking_cache drop constraint ranking_cache_period_check;
alter table ranking_cache add constraint ranking_cache_period_check
  check (period in ('realtime','daily','weekly','monthly','none'));

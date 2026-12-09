-- 도서 상세의 도서관 대출 정보(정보나루 도서별 이용분석)의 공용 캐시: ranking_cache에 kind 'library_book'을 더한다.
-- (kind 'library_book', period 'none', category = ISBN13). 오래된 행은 기존 정리 작업이 지운다.
alter table ranking_cache drop constraint if exists ranking_cache_kind_check;
alter table ranking_cache add constraint ranking_cache_kind_check check (kind in ('bestseller','steady','new','library','library_book'));

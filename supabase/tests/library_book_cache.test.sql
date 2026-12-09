-- 도서관 대출 정보 캐시: ranking_cache에 library_book 종류만 새로 허용한다.
begin;
set local search_path = public, extensions;
select plan(3);

select lives_ok($$ insert into ranking_cache (kind, period, category, payload, expires_at)
                   values ('library_book', 'none', '9788936434120', '{}', now() + interval '1 day') $$, 'library_book 종류를 저장할 수 있다');
select throws_ok($$ insert into ranking_cache (kind, period, category, payload, expires_at)
                    values ('bogus', 'none', 'x', '{}', now()) $$, '23514', null, '알 수 없는 종류는 거절한다');
select throws_ok($$ insert into ranking_cache (kind, period, category, payload, expires_at)
                    values ('library_book', 'none', '9788936434120', '{}', now()) $$, '23505', null, '같은 ISBN은 한 행만 둔다');

select * from finish();
rollback;

-- 전체 내보내기: API의 행 상한(max_rows)에 잘리지 않게 종류별 결과를 jsonb 값 하나로 돌려준다
begin;
set local search_path = public, extensions;
select plan(4);

insert into books (store_id, book_code, title, price)
select 'a0000000-0000-4000-8000-00000000000a', 'EX-' || lpad(g::text, 6, '0'), '내보내기 ' || g, 10000
from generate_series(1, 1200) g;
create temporary table expected as
  select count(*)::int as n from books where store_id = 'a0000000-0000-4000-8000-00000000000a';
grant select on expected to authenticated;

select ok(not has_function_privilege('anon', 'export_store_dataset_all(uuid,text)', 'execute'), '방문자는 실행할 수 없다');

select tests.login_as('owner-a@b-order.test');
select is(jsonb_array_length(export_store_dataset_all('a0000000-0000-4000-8000-00000000000a', 'books')),
          (select n from expected), '도서 전체가 값 하나에 담긴다');
select is(export_store_dataset_all('a0000000-0000-4000-8000-00000000000a', 'supplier_returns'), '[]'::jsonb, '없으면 빈 배열');
select throws_ok($$ select export_store_dataset_all('b0000000-0000-4000-8000-00000000000b', 'books') $$,
                 '42501', 'OWNER_ONLY', '다른 서점은 내보낼 수 없다');
select tests.logout();

select * from finish();
rollback;

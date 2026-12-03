-- 읽기 전용(read_only) 서점은 콘텐츠를 읽기만 한다(설계서 3장).
begin;
set local search_path = public, extensions;
select plan(7);

insert into contents (store_id, book_id, channel, body, author_id)
select b.store_id, b.id, 'pop', v.body, u.id
from books b
cross join (values ('직원 글', 'staff-a@b-order.test'), ('대표 글', 'owner-a@b-order.test')) v(body, email)
join auth.users u on u.email = v.email
where b.store_id = 'a0000000-0000-4000-8000-00000000000a' and b.book_code = 'OB-B000001';

update stores set status = 'read_only' where id = 'a0000000-0000-4000-8000-00000000000a';

-- RLS에 막힌 update·delete는 오류 없이 0행이므로, 남아 있는 행으로 확인한다
select tests.login_as('staff-a@b-order.test');
delete from contents;
update contents set body = '바뀜';
select results_eq($$ select body from contents order by body $$, $$ values ('대표 글'), ('직원 글') $$,
  '읽기 전용: 작성자(직원)는 삭제·수정할 수 없고 읽기는 된다');

select tests.logout();
select tests.login_as('owner-a@b-order.test');
delete from contents;
select is((select count(*) from contents), 2::bigint, '읽기 전용: 대표도 삭제할 수 없다');
select throws_ok(
  $$ insert into contents (store_id, book_id, channel, body)
     select store_id, id, 'pop', '새 글' from books limit 1 $$,
  '42501', null, '읽기 전용: 작성할 수 없다');

-- 대조: 결제 유예(past_due)는 쓰기 가능
select tests.logout();
update stores set status = 'past_due' where id = 'a0000000-0000-4000-8000-00000000000a';
select tests.login_as('staff-a@b-order.test');
delete from contents where body = '대표 글';
select is((select count(*) from contents), 2::bigint, '쓰기 가능: 직원은 남의 글을 삭제할 수 없다');
delete from contents where body = '직원 글';
select is((select count(*) from contents), 1::bigint, '쓰기 가능: 작성자는 삭제할 수 있다');

select tests.logout();
select tests.login_as('owner-a@b-order.test');
select lives_ok($$ delete from contents $$, '쓰기 가능: 대표 삭제 실행');
select is((select count(*) from contents), 0::bigint, '쓰기 가능: 대표는 삭제할 수 있다');

select tests.logout();
select * from finish();
rollback;

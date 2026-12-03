begin;
set local search_path = public, extensions;
select plan(3);

select tests.fill_store('b0000000-0000-4000-8000-00000000000b');

select lives_ok(
  $$ insert into order_items (store_id, order_id, book_id, quantity, unit_price)
     select o.store_id, o.id, b.id, 1, 1000 from orders o
     join books b on b.store_id = o.store_id and b.book_code = 'OB-B000003'
     where o.store_id = 'b0000000-0000-4000-8000-00000000000b' $$,
  '대조: 서점 B 주문에 서점 B 도서는 들어간다');

select throws_ok(
  $$ insert into order_items (store_id, order_id, book_id, quantity, unit_price)
     select o.store_id, o.id, b.id, 1, 1000 from orders o
     join books b on b.store_id = 'a0000000-0000-4000-8000-00000000000a' and b.book_code = 'OB-B000001'
     where o.store_id = 'b0000000-0000-4000-8000-00000000000b' $$,
  '23503', null,
  '서점 B 주문 품목이 서점 A 도서를 참조하면 FK 오류');

select throws_ok(
  $$ insert into order_items (store_id, order_id, book_id, quantity, unit_price)
     select b.store_id, o.id, b.id, 1, 1000 from orders o
     join books b on b.store_id = 'a0000000-0000-4000-8000-00000000000a' and b.book_code = 'OB-B000001'
     where o.store_id = 'b0000000-0000-4000-8000-00000000000b' $$,
  '23503', null,
  'store_id를 서점 A로 바꿔 넣어도 FK 오류');

select * from finish();
rollback;

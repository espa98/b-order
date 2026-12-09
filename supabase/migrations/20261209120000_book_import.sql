-- CSV 도서 일괄 등록 (ISBN 목록 → 도서 등록, 재고는 입고 전표로 정리)
-- books.import_batch: 같은 파일로 등록한 도서 묶음. import_qty: 파일에 적힌 재고수량(입고 정리 화면의 기본값일 뿐 재고가 아님).
-- 재고 수량은 이 함수가 바꾸지 않는다. 입고 정리 화면이 receive_stock으로 넣는다.
alter table books
  add column import_batch uuid,
  add column import_qty   integer check (import_qty is null or import_qty >= 0);
create index books_import_batch_idx on books(store_id, import_batch) where import_batch is not null;

-- p_books: [{isbn13, yes24_goods_no, title, author, publisher, list_price, qty}] 최대 200건.
-- 이미 있는 ISBN은 건너뛰고, 판매가는 정가로 넣는다. 한 건이라도 규칙에 어긋나면 전부 취소(도서 수 한도 포함).
-- 같은 p_batch로 다시 부르면 아무것도 만들지 않고 이미 만든 결과를 돌려준다(멱등).
create function import_books(p_store uuid, p_batch uuid, p_books jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_row     record;
  v_id      uuid;
  v_created integer := 0;
  v_skipped text[] := '{}';
begin
  perform private.require_writer(p_store);
  if p_batch is null or jsonb_typeof(p_books) is distinct from 'array'
     or jsonb_array_length(p_books) not between 1 and 200 then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_batch::text, 0));
  if exists (select 1 from books where store_id = p_store and import_batch = p_batch) then
    return jsonb_build_object(
      'batch', p_batch,
      'created', (select count(*) from books where store_id = p_store and import_batch = p_batch),
      'skipped', '[]'::jsonb, 'repeated', true);
  end if;

  for v_row in
    select * from jsonb_to_recordset(p_books)
      as x(isbn13 text, yes24_goods_no text, title text, author text, publisher text, list_price integer, qty integer)
  loop
    if v_row.isbn13 is null or v_row.title is null or v_row.list_price is null or v_row.list_price < 0
       or coalesce(v_row.qty, 0) < 0 then
      raise exception 'INVALID_INPUT' using errcode = '22023';
    end if;
    if exists (select 1 from books b where b.store_id = p_store and b.isbn13 = v_row.isbn13) then
      v_skipped := v_skipped || v_row.isbn13;
      continue;
    end if;
    select c.id into v_id from create_book(p_store, jsonb_build_object(
      'isbn13', v_row.isbn13, 'yes24_goods_no', v_row.yes24_goods_no, 'title', v_row.title,
      'author', v_row.author, 'publisher', v_row.publisher,
      'list_price', v_row.list_price, 'price', v_row.list_price)) c;
    update books set import_batch = p_batch, import_qty = nullif(v_row.qty, 0) where id = v_id;
    v_created := v_created + 1;
  end loop;

  return jsonb_build_object('batch', p_batch, 'created', v_created, 'skipped', to_jsonb(v_skipped), 'repeated', false);
end $$;

revoke execute on function import_books(uuid, uuid, jsonb) from public, anon;
grant execute on function import_books(uuid, uuid, jsonb) to authenticated;

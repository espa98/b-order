-- 도서 수정에 제목·저자를 허용한다(오타 수정). 나머지 규칙은 그대로.
-- create or replace라 앞 마이그레이션에서 준 실행 권한은 유지된다.
create or replace function update_book(p_book uuid, p_patch jsonb)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_old     books%rowtype;
  v_new     books%rowtype;
  v_allowed constant text[] := array['title','author','price','variant_label','safety_stock','default_supplier_id','tags','memo','is_active'];
begin
  select * into v_old from books where id = p_book;
  perform private.require_writer(v_old.store_id);
  if p_patch is null or exists (select 1 from jsonb_object_keys(p_patch) k where k <> all(v_allowed)) then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;

  select * into v_old from books where id = p_book for update;
  v_new := v_old;
  if p_patch ? 'title'               then v_new.title := private.clean(p_patch->>'title'); end if;
  if p_patch ? 'author'              then v_new.author := private.clean(p_patch->>'author'); end if;
  if p_patch ? 'price'               then v_new.price := (p_patch->>'price')::integer; end if;
  if p_patch ? 'variant_label'       then v_new.variant_label := private.clean(p_patch->>'variant_label'); end if;
  if p_patch ? 'safety_stock'        then v_new.safety_stock := (p_patch->>'safety_stock')::integer; end if;
  if p_patch ? 'default_supplier_id' then v_new.default_supplier_id := (p_patch->>'default_supplier_id')::uuid; end if;
  if p_patch ? 'tags'                then v_new.tags := private.json_tags(p_patch->'tags'); end if;
  if p_patch ? 'memo'                then v_new.memo := private.clean(p_patch->>'memo'); end if;
  if p_patch ? 'is_active'           then v_new.is_active := (p_patch->>'is_active')::boolean; end if;

  if v_new.title is null or v_new.price is null or v_new.price < 0
     or v_new.safety_stock is null or v_new.safety_stock < 0 or v_new.is_active is null then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  if v_new.default_supplier_id is not null then
    perform private.require_supplier(v_old.store_id, v_new.default_supplier_id);
  end if;
  if v_new.is_active and not v_old.is_active then
    perform 1 from stores where id = v_old.store_id for update;
    perform private.require_book_quota(v_old.store_id);
  end if;

  update books set title = v_new.title, author = v_new.author, price = v_new.price,
                   variant_label = v_new.variant_label, safety_stock = v_new.safety_stock,
                   default_supplier_id = v_new.default_supplier_id, tags = v_new.tags, memo = v_new.memo,
                   is_active = v_new.is_active
   where id = p_book;

  -- 바뀐 열만 이전 값 → 새 값 (C-05)
  perform private.audit(v_old.store_id, 'book.update', 'books', p_book,
    (select coalesce(jsonb_object_agg(k, jsonb_build_object('old', to_jsonb(v_old)->k, 'new', to_jsonb(v_new)->k)), '{}')
       from jsonb_object_keys(p_patch) k
      where to_jsonb(v_old)->k is distinct from to_jsonb(v_new)->k));
end $$;

-- 발주서 '보내는 곳'에 대표자명·업태·종목을 더한다. 사업자 정보 표의 읽기 권한(대표)은 그대로 둔다.
-- create or replace라 실행 권한(authenticated, service_role)은 유지된다.
create or replace function purchase_order_issuer(p_store uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_store_member(p_store) then
    raise exception 'NOT_FOUND' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object('name', s.name, 'address', s.address, 'phone', s.phone, 'fax', s.fax,
                              'business_no', i.business_no, 'business_name', i.business_name,
                              'representative_name', i.representative_name,
                              'business_type', i.business_type, 'business_item', i.business_item)
      from stores s left join store_business_info i on i.store_id = s.id
     where s.id = p_store);
end $$;

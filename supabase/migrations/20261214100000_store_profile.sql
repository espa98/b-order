-- E-01 매장 정보를 저장 버튼 하나로: 사업자 정보에 업태·종목을 더하고, 서점 설정과 한 번에 저장한다.

alter table store_business_info
  add column business_type text check (char_length(business_type) <= 50),
  add column business_item text check (char_length(business_item) <= 100);

create or replace function save_business_info(p_store uuid, p_info jsonb)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_no   text := regexp_replace(coalesce(p_info->>'business_no', ''), '[^0-9]', '', 'g');
  v_name text := private.clean(p_info->>'business_name');
  v_rep  text := private.clean(p_info->>'representative_name');
  v_type text := private.clean(p_info->>'business_type');
  v_item text := private.clean(p_info->>'business_item');
begin
  perform private.owner_store(p_store);
  if not private.valid_business_no(v_no)
     or v_name is null or char_length(v_name) > 100
     or v_rep is null or char_length(v_rep) > 50
     or char_length(coalesce(v_type, '')) > 50 or char_length(coalesce(v_item, '')) > 100 then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  insert into store_business_info (store_id, business_no, business_name, representative_name, business_type, business_item)
  values (p_store, v_no, v_name, v_rep, v_type, v_item)
  on conflict (store_id) do update
    set business_no = excluded.business_no, business_name = excluded.business_name,
        representative_name = excluded.representative_name,
        -- 보내지 않은 항목은 그대로 둔다
        business_type = case when p_info ? 'business_type' then excluded.business_type else store_business_info.business_type end,
        business_item = case when p_info ? 'business_item' then excluded.business_item else store_business_info.business_item end,
        updated_at = now();
  -- 값은 감사 기록에 넣지 않는다(항목만)
  perform private.audit(p_store, 'billing.business_info', 'store_business_info', null, '{}');
end $$;

-- 둘 중 하나라도 거절되면 모두 저장하지 않는다. 권한·상태 검사는 부르는 두 함수가 한다.
-- 읽기 전용 서점은 p_patch 없이 사업자 정보만 보낸다(결제를 다시 하려면 필요하다).
create function save_store_profile(p_store uuid, p_patch jsonb default null, p_business jsonb default null)
returns void
language plpgsql set search_path = public as $$
begin
  if p_business is not null then perform save_business_info(p_store, p_business); end if;
  if p_patch is not null then perform update_store_settings(p_store, p_patch); end if;
end $$;

revoke execute on function save_store_profile(uuid, jsonb, jsonb) from public, anon;
grant execute on function save_store_profile(uuid, jsonb, jsonb) to authenticated, service_role;

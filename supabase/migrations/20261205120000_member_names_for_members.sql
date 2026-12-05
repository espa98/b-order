-- 해제된 직원의 이름도 주문·재고·입고·반품·콘텐츠 이력에 보이게 한다.
-- profiles의 select 정책은 넓히지 않고(이메일·연락처는 계속 안 보인다) 이름만 주는 함수를 멤버에게 연다.
-- create or replace라 앞에서 준 실행 권한(authenticated, service_role)은 유지된다.
create or replace function store_member_names(p_store uuid)
returns table (user_id uuid, display_name text)
language sql stable security definer set search_path = public as $$
  select distinct m.user_id, p.display_name
    from memberships m join profiles p on p.id = m.user_id
   where m.store_id = p_store and can_read_store(p_store);
$$;

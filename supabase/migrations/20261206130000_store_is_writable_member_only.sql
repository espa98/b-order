-- store_is_writable(uuid)는 RLS 정책이 호출하므로 로그인한 사용자에게 실행 권한이 있어야 한다.
-- 그런데 서점 UUID만 알면 누구나 그 서점의 쓰기 가능 여부(체험·정상·결제 실패 유예 = true, 읽기 전용·정지·해지 = false)를
-- 알아낼 수 있었다. 호출한 사용자가 그 서점의 활성 멤버일 때만 상태를 보고, 아니면 false를 돌려준다.
-- (없는 서점도 false. 이전에는 null이었다. 호출하는 곳은 모두 멤버 검사 뒤이거나 정책에서 멤버 검사와 함께 쓴다.)
create or replace function store_is_writable(p_store uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select s.status in ('trial','active','past_due')
       from stores s
      where s.id = p_store and is_store_member(p_store)),
    false);
$$;

-- 설계서 8.1 주문 상태 전이표: 허용 13개, 나머지 36개는 불가
begin;
set local search_path = public, extensions;
select plan(50);

create temporary table allowed (f order_status, t order_status) on commit drop;
insert into allowed values
  ('received','confirmed'), ('received','awaiting_stock'), ('received','canceled'),
  ('confirmed','ready'), ('confirmed','completed'), ('confirmed','canceled'),
  ('awaiting_stock','confirmed'), ('awaiting_stock','ready'), ('awaiting_stock','completed'), ('awaiting_stock','canceled'),
  ('ready','completed'), ('ready','canceled'),
  ('completed','returned');

select is((select count(*) from allowed), 13::bigint, '허용 전이는 13개');

select is(
  private.order_transition_allowed(f, t),
  exists (select 1 from allowed a where a.f = x.f and a.t = x.t),
  format('%s → %s', f, t))
from (select f, t
      from unnest(enum_range(null::order_status)) f
      cross join unnest(enum_range(null::order_status)) t) x;

select * from finish();
rollback;

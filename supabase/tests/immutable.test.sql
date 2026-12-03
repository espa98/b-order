-- 이력성 테이블(설계서 D-08). RLS를 건너뛰는 postgres·service_role도 막혀야 한다.
begin;
set local search_path = public, extensions;
select plan(12);

select tests.fill_store('a0000000-0000-4000-8000-00000000000a');

select throws_ok(format('update %I set created_at = now()', t), '42501', null, format('postgres: %s update 차단', t))
from unnest(array['stock_movements','audit_logs','order_events']) t;
select throws_ok(format('delete from %I', t), '42501', null, format('postgres: %s delete 차단', t))
from unnest(array['stock_movements','audit_logs','order_events']) t;

set local role service_role;
select throws_ok(format('update %I set created_at = now()', t), '42501', null, format('service_role: %s update 차단', t))
from unnest(array['stock_movements','audit_logs','order_events']) t;
select throws_ok(format('delete from %I', t), '42501', null, format('service_role: %s delete 차단', t))
from unnest(array['stock_movements','audit_logs','order_events']) t;
reset role;

select * from finish();
rollback;

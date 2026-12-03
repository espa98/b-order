-- 보관 일수 기본값을 요구사항 F-STORE-02에 맞춰 14일로 (2026-12-04 확정)
alter table public.stores alter column pickup_hold_days set default 14;

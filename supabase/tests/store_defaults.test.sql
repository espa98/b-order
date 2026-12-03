-- F-STORE-02: 새 서점의 보관 일수 기본값
begin;
set local search_path = public, extensions;
select plan(1);

insert into stores (name, slug, plan_id) values ('기본값', 'default-check', 'basic');
select is((select pickup_hold_days from stores where slug = 'default-check'), 14, '보관 일수 기본값은 14일');

select * from finish();
rollback;

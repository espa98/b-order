-- =====================================================================
-- B-ORDER 로컬·테스트 시드. 운영 DB에 절대 적용하지 않는다(--include-seed 금지).
-- 비밀번호는 이 시드의 테스트 계정에서만 쓰는 값이다: seed-only-Pass!2026
--
--   super@b-order.test    슈퍼유저
--   owner-a@b-order.test  서점 A 대표     staff-a@b-order.test  서점 A 직원
--   owner-b@b-order.test  서점 B 대표     staff-b@b-order.test  서점 B 직원
--   nobody@b-order.test   소속 없는 계정
-- =====================================================================

-- 요금제: 초기 마이그레이션이 이미 넣지만, 시드만 봐도 알 수 있게 다시 적는다.
insert into public.plans (id, name, monthly_price, max_members, max_books, max_ai_per_month, is_public) values
  ('basic', '베이직', 0,  3, 3000,  300, true),
  ('pro',   '프로',   0, 10, null, 2000, true),
  ('pilot', '파일럿', 0, 10, null, 2000, false)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- 계정 (profiles는 on_auth_user_created 트리거가 만든다)
-- ---------------------------------------------------------------------
create temporary table seed_users (id uuid, email text, display_name text);
insert into seed_users values
  ('10000000-0000-4000-8000-000000000001', 'super@b-order.test',   '슈퍼유저'),
  ('10000000-0000-4000-8000-000000000002', 'owner-a@b-order.test', '대표A'),
  ('10000000-0000-4000-8000-000000000003', 'staff-a@b-order.test', '직원A'),
  ('10000000-0000-4000-8000-000000000004', 'owner-b@b-order.test', '대표B'),
  ('10000000-0000-4000-8000-000000000005', 'staff-b@b-order.test', '직원B'),
  ('10000000-0000-4000-8000-000000000006', 'nobody@b-order.test',  '소속없음');

-- 토큰 열은 null이면 Supabase Auth 로그인이 실패하므로 빈 문자열로 넣는다.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email,
       extensions.crypt('seed-only-Pass!2026', extensions.gen_salt('bf')), now(),
       '{"provider":"email","providers":["email"]}'::jsonb,
       jsonb_build_object('display_name', display_name), now(), now(),
       '', '', '', ''
from seed_users;

insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select id::text, id, jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true),
       'email', now(), now(), now()
from seed_users;

drop table seed_users;

insert into public.platform_admins (user_id) values ('10000000-0000-4000-8000-000000000001');

-- ---------------------------------------------------------------------
-- 서점 A·B와 멤버
-- ---------------------------------------------------------------------
insert into public.stores (id, name, slug, status, plan_id, trial_ends_at, order_prefix, book_seq) values
  ('a0000000-0000-4000-8000-00000000000a', '서점 A', 'store-a', 'active', 'pro',   null,                       'OB', 5),
  ('b0000000-0000-4000-8000-00000000000b', '서점 B', 'store-b', 'trial',  'basic', now() + interval '14 days', 'OB', 5);

insert into public.memberships (store_id, user_id, role) values
  ('a0000000-0000-4000-8000-00000000000a', '10000000-0000-4000-8000-000000000002', 'owner'),
  ('a0000000-0000-4000-8000-00000000000a', '10000000-0000-4000-8000-000000000003', 'staff'),
  ('b0000000-0000-4000-8000-00000000000b', '10000000-0000-4000-8000-000000000004', 'owner'),
  ('b0000000-0000-4000-8000-00000000000b', '10000000-0000-4000-8000-000000000005', 'staff');

-- ---------------------------------------------------------------------
-- 서점마다 매입처 2, 도서 5, 고객 3
-- 재고 수량은 0 (보유 = 이력 합계를 지키기 위해. 입고는 5단계 함수로 한다)
-- ---------------------------------------------------------------------
insert into public.suppliers (store_id, name, kind)
select s.id, v.name, v.kind
from public.stores s
cross join (values ('한빛총판', '총판'), ('마음출판사', '출판사')) as v(name, kind)
where s.slug in ('store-a', 'store-b');

-- 1·2번은 같은 ISBN의 일반본·사인본 (BR-12)
insert into public.books (store_id, book_code, isbn13, variant_label, title, author, publisher,
                          list_price, price, default_supplier_id, created_by)
select s.id, v.book_code, v.isbn13, v.variant_label, v.title, v.author, v.publisher,
       v.list_price, v.price, sp.id, m.user_id
from public.stores s
join public.memberships m on m.store_id = s.id and m.role = 'owner'
cross join (values
  ('OB-B000001', '9791100000011', null,     '오후의 서점',   '김하루', '마음출판사', 15000, 13500),
  ('OB-B000002', '9791100000011', '사인본', '오후의 서점',   '김하루', '마음출판사', 15000, 18000),
  ('OB-B000003', '9791100000028', null,     '작은 책방 일지', '이서윤', '마음출판사', 16800, 15120),
  ('OB-B000004', '9791100000035', null,     '밤의 문장들',   '박도현', '초록나무',   14000, 12600),
  ('OB-B000005', '9791100000042', null,     '걷는 사람의 지도', '최은재', '초록나무', 18000, 16200)
) as v(book_code, isbn13, variant_label, title, author, publisher, list_price, price)
join public.suppliers sp on sp.store_id = s.id and sp.name = '한빛총판'
where s.slug in ('store-a', 'store-b');

insert into public.customers (store_id, name, phone, phone_normalized)
select s.id, v.name, v.phone, replace(v.phone, '-', '')
from public.stores s
cross join (values
  ('홍길동', '010-0000-0001'),
  ('성춘향', '010-0000-0002'),
  ('이몽룡', '010-0000-0003')
) as v(name, phone)
where s.slug in ('store-a', 'store-b');

-- ---------------------------------------------------------------------
-- 초대 1건 (초대 생성 화면은 9단계). 소속 없는 계정을 서점 A 직원으로 초대.
-- 확인 주소: /invite/seed-invite-store-a-nobody
-- ---------------------------------------------------------------------
insert into public.invitations (store_id, email, role, token_hash, expires_at, invited_by) values
  ('a0000000-0000-4000-8000-00000000000a', 'nobody@b-order.test', 'staff',
   encode(extensions.digest('seed-invite-store-a-nobody', 'sha256'), 'hex'),
   now() + interval '7 days', '10000000-0000-4000-8000-000000000002');

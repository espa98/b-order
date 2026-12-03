-- =====================================================================
-- B-ORDER 초기 스키마 v1.0 · 2026-12-03
-- 원본: docs/B-ORDER_SaaS_DB_스키마.sql. 원본과 다른 곳은 [Supabase] 표시.
-- 기준: B-ORDER_SaaS_데이터베이스_설계서.md v1.0
-- 대상: Supabase PostgreSQL 16
-- 범위: 확장, enum, 테이블, 제약, 인덱스, 도우미 함수, RLS(select), 이력 보호 트리거.
--       쓰기용 업무 함수(create_order 등)는 설계서 8장 기준으로 별도 마이그레이션에서 작성.
-- =====================================================================

-- [Supabase] 확장은 public이 아니라 extensions 스키마에 둔다.
--   public에 두면 아래의 "public 함수 실행 권한 회수"가 citext·pg_trgm 함수까지 건드린다.
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists citext   with schema extensions;
create extension if not exists pg_trgm  with schema extensions;
set search_path = public, extensions;

create schema if not exists private;

-- ---------------------------------------------------------------------
-- 1. enum
-- ---------------------------------------------------------------------
create type store_status        as enum ('trial','active','past_due','read_only','suspended','closed');
create type member_role         as enum ('owner','staff');
create type member_status       as enum ('active','removed');
create type order_status        as enum ('received','confirmed','awaiting_stock','ready','completed','canceled','returned');
create type order_channel       as enum ('phone','dm','visit','other');
create type payment_method      as enum ('cash','card','transfer','other');
create type movement_type       as enum ('receive','adjust','reserve','release','sale','sale_return');
create type adjust_reason       as enum ('stock_count','damage_loss','supplier_return','receipt_error','other');
create type content_channel     as enum ('instagram','facebook_blog','pop');
create type ai_kind             as enum ('search','content');
create type subscription_status as enum ('trialing','active','past_due','canceled');
create type invoice_status      as enum ('pending','paid','failed','refunded');
create type transfer_status     as enum ('pending','accepted','declined','canceled','expired');

-- ---------------------------------------------------------------------
-- 2. 플랫폼·테넌트
-- ---------------------------------------------------------------------
create table profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  display_name  text not null,
  phone         text,
  email         citext not null,
  created_at    timestamptz not null default now()
);

create table platform_admins (
  user_id     uuid primary key references profiles(id) on delete cascade,
  created_at  timestamptz not null default now()
);

create table plans (
  id                text primary key,
  name              text not null,
  monthly_price     integer not null default 0 check (monthly_price >= 0),
  max_members       integer not null check (max_members >= 1),
  max_books         integer check (max_books is null or max_books > 0),
  max_ai_per_month  integer not null check (max_ai_per_month >= 0),
  features          jsonb not null default '{}',
  is_public         boolean not null default true
);

create table stores (
  id                       uuid primary key default gen_random_uuid(),
  name                     text not null,
  -- 저장은 소문자만. citext의 ~ 는 대소문자를 무시하므로 text로 바꿔 검사한다.
  slug                     citext not null unique check (slug::text ~ '^[a-z0-9][a-z0-9-]{2,29}$'),
  status                   store_status not null default 'trial',
  plan_id                  text not null references plans(id),
  trial_ends_at            timestamptz,
  address                  text,
  phone                    text,
  business_hours           text,
  logo_url                 text,
  order_prefix             text not null default 'OB' check (order_prefix ~ '^[A-Z]{1,4}$'),
  order_seq_date           date,
  order_seq                integer not null default 0,
  book_seq                 integer not null default 0,
  pickup_hold_days         integer not null default 7 check (pickup_hold_days between 1 and 60),
  pickup_message_template  text not null default '{고객명}님, 주문하신 {도서명} 수령 가능합니다. {보관기한}까지 {서점명}에 방문해 주세요.',
  genres                   text[] not null default '{}',
  support_access_until     timestamptz,
  suspended_reason         text,
  created_at               timestamptz not null default now(),
  closed_at                timestamptz
);

create table memberships (
  id          uuid primary key default gen_random_uuid(),
  store_id    uuid not null references stores(id) on delete cascade,
  user_id     uuid not null references profiles(id) on delete cascade,
  role        member_role not null,
  status      member_status not null default 'active',
  invited_by  uuid references profiles(id),
  created_at  timestamptz not null default now(),
  removed_at  timestamptz
);
-- 한 계정 = 한 서점 (BR-05, BR-06)
create unique index memberships_one_store_per_user on memberships(user_id) where status = 'active';
-- 서점당 대표 1명 (BR-03)
create unique index memberships_one_owner_per_store on memberships(store_id) where role = 'owner' and status = 'active';
create index memberships_store_idx on memberships(store_id) where status = 'active';

create table invitations (
  id           uuid primary key default gen_random_uuid(),
  store_id     uuid not null references stores(id) on delete cascade,
  email        citext not null,
  role         member_role not null default 'staff',
  token_hash   text not null unique,
  expires_at   timestamptz not null,
  accepted_at  timestamptz,
  canceled_at  timestamptz,
  invited_by   uuid references profiles(id),
  created_at   timestamptz not null default now()
);
create unique index invitations_one_pending on invitations(store_id, email)
  where accepted_at is null and canceled_at is null;

create table ownership_transfers (
  id            uuid primary key default gen_random_uuid(),
  store_id      uuid not null references stores(id) on delete cascade,
  from_user_id  uuid not null references profiles(id),
  to_user_id    uuid not null references profiles(id),
  status        transfer_status not null default 'pending',
  expires_at    timestamptz not null,
  decided_at    timestamptz,
  created_at    timestamptz not null default now(),
  check (from_user_id <> to_user_id)
);
create unique index ownership_transfers_one_pending on ownership_transfers(store_id) where status = 'pending';

create table subscriptions (
  id                    uuid primary key default gen_random_uuid(),
  store_id              uuid not null unique references stores(id) on delete cascade,
  plan_id               text not null references plans(id),
  status                subscription_status not null default 'trialing',
  current_period_end    timestamptz,
  grace_until           timestamptz,
  billing_customer_key  text,
  canceled_at           timestamptz,
  updated_at            timestamptz not null default now()
);

create table invoices (
  id                   uuid primary key default gen_random_uuid(),
  store_id             uuid not null references stores(id) on delete cascade,
  amount               integer not null check (amount >= 0),
  period               text not null check (period ~ '^\d{4}-\d{2}$'),
  status               invoice_status not null default 'pending',
  paid_at              timestamptz,
  provider_payment_id  text unique,
  created_at           timestamptz not null default now()
);

create table usage_counters (
  store_id         uuid not null references stores(id) on delete cascade,
  month            text not null check (month ~ '^\d{4}-\d{2}$'),
  order_count      integer not null default 0,
  yes24_count      integer not null default 0,
  ai_public_count  integer not null default 0,
  ai_member_count  integer not null default 0,
  primary key (store_id, month)
);

create table platform_settings (
  id                boolean primary key default true check (id),
  yes24_data_to_ai  boolean not null default false,
  reserved_slugs    text[] not null default array['admin','api','login','signup','invite','s','www','help'],
  updated_at        timestamptz not null default now()
);
insert into platform_settings default values;

create table notices (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  body        text not null,
  starts_at   timestamptz not null default now(),
  ends_at     timestamptz,
  created_by  uuid references profiles(id),
  created_at  timestamptz not null default now()
);

create table ranking_cache (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('bestseller','steady','new')),
  period      text not null check (period in ('daily','weekly','monthly','none')),
  category    text not null default 'all',
  payload     jsonb not null,
  fetched_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  unique (kind, period, category)
);

-- ---------------------------------------------------------------------
-- 3. 도서·재고·매입처
-- ---------------------------------------------------------------------
create table suppliers (
  id          uuid primary key default gen_random_uuid(),
  store_id    uuid not null references stores(id) on delete cascade,
  name        text not null,
  kind        text,
  contact     text,
  phone       text,
  memo        text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  unique (store_id, id),
  unique (store_id, name)
);

create table books (
  id                   uuid primary key default gen_random_uuid(),
  store_id             uuid not null references stores(id) on delete cascade,
  book_code            text not null,
  isbn13               text check (isbn13 is null or isbn13 ~ '^\d{13}$'),
  variant_label        text,
  yes24_goods_no       text,
  title                text not null,
  author               text,
  publisher            text,
  list_price           integer check (list_price is null or list_price >= 0),
  price                integer not null check (price >= 0),
  avg_cost             integer,
  last_cost            integer,
  default_supplier_id  uuid,
  on_hand_qty          integer not null default 0,              -- 음수 허용, 하한 없음 (BR-13)
  reserved_qty         integer not null default 0 check (reserved_qty >= 0),
  available_qty        integer generated always as (on_hand_qty - reserved_qty) stored,
  negative_since       timestamptz,
  safety_stock         integer not null default 0 check (safety_stock >= 0),
  tags                 text[] not null default '{}',
  memo                 text,
  is_active            boolean not null default true,
  created_by           uuid references profiles(id),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (store_id, id),
  unique (store_id, book_code),                                 -- ISBN은 unique 아님 (BR-12)
  foreign key (store_id, default_supplier_id) references suppliers(store_id, id)
);
create index books_isbn_idx      on books(store_id, isbn13);
create index books_title_trgm    on books using gin (title gin_trgm_ops);
create index books_author_trgm   on books using gin (author gin_trgm_ops);
create index books_negative_idx  on books(store_id) where on_hand_qty < 0;
create index books_low_stock_idx on books(store_id) where available_qty <= safety_stock and is_active;

create table receipts (
  id           uuid primary key default gen_random_uuid(),
  store_id     uuid not null references stores(id) on delete cascade,
  supplier_id  uuid not null,
  received_at  date not null default current_date,
  invoice_no   text,
  memo         text,
  actor_id     uuid not null references profiles(id),
  created_at   timestamptz not null default now(),
  unique (store_id, id),
  foreign key (store_id, supplier_id) references suppliers(store_id, id)
);
create index receipts_supplier_idx on receipts(store_id, supplier_id, received_at);

create table receipt_items (
  id          uuid primary key default gen_random_uuid(),
  store_id    uuid not null,
  receipt_id  uuid not null,
  book_id     uuid not null,
  qty         integer not null check (qty > 0),
  unit_cost   integer check (unit_cost is null or unit_cost >= 0),
  foreign key (store_id, receipt_id) references receipts(store_id, id) on delete cascade,
  foreign key (store_id, book_id) references books(store_id, id)
);

-- 고객·주문은 stock_movements가 참조하므로 먼저 만든다
create table customers (
  id                   uuid primary key default gen_random_uuid(),
  store_id             uuid not null references stores(id) on delete cascade,
  name                 text not null,
  phone                text,
  phone_normalized     text check (phone_normalized is null or phone_normalized ~ '^\d{8,12}$'),
  email                citext,
  favorite_genres      text[] not null default '{}',
  memo                 text,
  marketing_opt_in     boolean not null default false,
  marketing_opt_in_at  timestamptz,
  merged_into          uuid,
  total_orders         integer not null default 0,
  total_amount         integer not null default 0,
  last_order_at        timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (store_id, id),
  foreign key (store_id, merged_into) references customers(store_id, id),
  check (merged_into is null or merged_into <> id)
);
create unique index customers_phone_uq on customers(store_id, phone_normalized)
  where merged_into is null and phone_normalized is not null;
create index customers_name_trgm on customers using gin (name gin_trgm_ops);

create table orders (
  id               uuid primary key default gen_random_uuid(),
  store_id         uuid not null references stores(id) on delete cascade,
  order_no         text not null,
  customer_id      uuid not null,
  channel          order_channel not null,
  status           order_status not null default 'received',
  assignee_id      uuid references profiles(id),
  total_amount     integer not null default 0 check (total_amount >= 0),
  memo             text,
  idempotency_key  uuid not null,
  ready_at         timestamptz,
  completed_at     timestamptz,
  canceled_at      timestamptz,
  returned_at      timestamptz,
  cancel_reason    text,
  created_by       uuid not null references profiles(id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (store_id, id),
  unique (store_id, order_no),
  unique (store_id, idempotency_key),
  foreign key (store_id, customer_id) references customers(store_id, id)
);
create index orders_status_idx   on orders(store_id, status, created_at desc);
create index orders_customer_idx on orders(store_id, customer_id, created_at desc);
create index orders_assignee_idx on orders(store_id, assignee_id, status);
create index orders_ready_idx    on orders(store_id, ready_at) where status = 'ready';

create table order_items (
  id                   uuid primary key default gen_random_uuid(),
  store_id             uuid not null,
  order_id             uuid not null,
  book_id              uuid not null,
  quantity             integer not null check (quantity > 0),
  unit_price           integer not null check (unit_price >= 0),
  reserved_qty         integer not null default 0,
  supplier_id          uuid,
  purchase_ordered_at  date,
  expected_at          date,
  check (reserved_qty between 0 and quantity),
  foreign key (store_id, order_id) references orders(store_id, id) on delete cascade,
  foreign key (store_id, book_id) references books(store_id, id),
  foreign key (store_id, supplier_id) references suppliers(store_id, id)
);
create index order_items_order_idx   on order_items(order_id);
create index order_items_waiting_idx on order_items(store_id, book_id) where reserved_qty < quantity;

create table order_events (
  id           uuid primary key default gen_random_uuid(),
  store_id     uuid not null,
  order_id     uuid not null,
  from_status  order_status,
  to_status    order_status,
  note         text,
  actor_id     uuid not null references profiles(id),
  created_at   timestamptz not null default now(),
  foreign key (store_id, order_id) references orders(store_id, id) on delete cascade
);
create index order_events_order_idx on order_events(order_id, created_at);

create table sales (
  id              uuid primary key default gen_random_uuid(),
  store_id        uuid not null,
  order_id        uuid not null unique,                         -- 주문당 판매 1건
  amount          integer not null check (amount >= 0),
  paid_amount     integer check (paid_amount is null or paid_amount >= 0),
  payment_method  payment_method not null,
  sold_at         timestamptz not null default now(),
  presale         boolean not null default false,
  actor_id        uuid not null references profiles(id),
  unique (store_id, id),
  foreign key (store_id, order_id) references orders(store_id, id)
);
create index sales_sold_at_idx on sales(store_id, sold_at);

create table returns (
  id             uuid primary key default gen_random_uuid(),
  store_id       uuid not null,
  sale_id        uuid not null,
  book_id        uuid not null,
  quantity       integer not null check (quantity > 0),
  restock_qty    integer not null default 0,
  refund_amount  integer not null default 0 check (refund_amount >= 0),
  reason         text not null,
  actor_id       uuid not null references profiles(id),
  created_at     timestamptz not null default now(),
  check (restock_qty between 0 and quantity),
  unique (store_id, id),
  foreign key (store_id, sale_id) references sales(store_id, id),
  foreign key (store_id, book_id) references books(store_id, id)
);

create table stock_movements (
  id             uuid primary key default gen_random_uuid(),
  store_id       uuid not null,
  book_id        uuid not null,
  type           movement_type not null,
  affects        text not null check (affects in ('on_hand','reserved')),
  qty_delta      integer not null check (qty_delta <> 0),
  on_hand_after  integer not null,
  adjust_reason  adjust_reason,
  supplier_id    uuid,
  order_id       uuid,
  receipt_id     uuid,
  return_id      uuid,
  memo           text,
  actor_id       uuid not null references profiles(id),
  created_at     timestamptz not null default now(),
  unique (store_id, id),
  foreign key (store_id, book_id)     references books(store_id, id),
  foreign key (store_id, supplier_id) references suppliers(store_id, id),
  foreign key (store_id, order_id)    references orders(store_id, id),
  foreign key (store_id, receipt_id)  references receipts(store_id, id),
  foreign key (store_id, return_id)   references returns(store_id, id),
  check ((type = 'adjust') = (adjust_reason is not null)),
  check (adjust_reason is distinct from 'supplier_return' or (supplier_id is not null and qty_delta < 0))
);
create index stock_movements_book_idx on stock_movements(store_id, book_id, created_at desc);
create index stock_movements_supplier_return_idx on stock_movements(store_id)
  where type = 'adjust' and adjust_reason = 'supplier_return';

create table supplier_returns (
  id           uuid primary key default gen_random_uuid(),
  store_id     uuid not null references stores(id) on delete cascade,
  supplier_id  uuid not null,
  returned_at  date not null default current_date,
  memo         text,
  actor_id     uuid not null references profiles(id),
  created_at   timestamptz not null default now(),
  unique (store_id, id),
  foreign key (store_id, supplier_id) references suppliers(store_id, id)
);

create table supplier_return_items (
  id                  uuid primary key default gen_random_uuid(),
  store_id            uuid not null,
  supplier_return_id  uuid not null,
  book_id             uuid not null,
  adjust_movement_id  uuid not null unique,                    -- 조정 1건은 반품 전표에 한 번만
  qty                 integer not null check (qty > 0),
  unit_cost           integer check (unit_cost is null or unit_cost >= 0),
  foreign key (store_id, supplier_return_id) references supplier_returns(store_id, id) on delete cascade,
  foreign key (store_id, book_id) references books(store_id, id),
  foreign key (store_id, adjust_movement_id) references stock_movements(store_id, id)
);

create table restock_watches (
  id           uuid primary key default gen_random_uuid(),
  store_id     uuid not null,
  book_id      uuid not null,
  customer_id  uuid not null,
  notified_at  timestamptz,
  created_at   timestamptz not null default now(),
  foreign key (store_id, book_id) references books(store_id, id) on delete cascade,
  foreign key (store_id, customer_id) references customers(store_id, id) on delete cascade
);
create unique index restock_watches_pending_uq on restock_watches(store_id, book_id, customer_id) where notified_at is null;

-- ---------------------------------------------------------------------
-- 4. 콘텐츠·AI·감사
-- ---------------------------------------------------------------------
create table contents (
  id            uuid primary key default gen_random_uuid(),
  store_id      uuid not null,
  book_id       uuid not null,
  channel       content_channel not null,
  audience      text,
  tone          text,
  memo          text,
  body          text not null,
  ai_generated  boolean not null default false,
  author_id     uuid not null references profiles(id) default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  foreign key (store_id, book_id) references books(store_id, id)
);
create index contents_store_idx on contents(store_id, updated_at desc);

create table ai_usage (
  id             uuid primary key default gen_random_uuid(),
  store_id       uuid references stores(id) on delete cascade,  -- 슈퍼유저 호출은 null (BR-09)
  user_id        uuid references profiles(id),                   -- 방문자는 null
  is_public      boolean not null,
  session_key    text,
  ip_hash        text,
  kind           ai_kind not null,
  query_summary  text check (char_length(query_summary) <= 100),
  cache_hit      boolean not null default false,
  created_at     timestamptz not null default now(),
  check (is_public = (user_id is null))
);
create index ai_usage_store_idx   on ai_usage(store_id, created_at);
create index ai_usage_ip_idx      on ai_usage(ip_hash, created_at) where is_public;
create index ai_usage_session_idx on ai_usage(session_key, created_at) where is_public;
create index ai_usage_user_idx    on ai_usage(user_id, created_at) where not is_public;

create table audit_logs (
  id              bigint generated always as identity primary key,
  store_id        uuid references stores(id) on delete set null,  -- 플랫폼 작업은 null
  actor_id        uuid references profiles(id),
  actor_is_admin  boolean not null default false,
  action          text not null,
  target_table    text,
  target_id       uuid,
  detail          jsonb not null default '{}',
  created_at      timestamptz not null default now()
);
create index audit_logs_store_idx on audit_logs(store_id, created_at desc);

-- ---------------------------------------------------------------------
-- 5. 뷰
-- ---------------------------------------------------------------------
-- 매입처 반품 대기 (K-08)
create view v_pending_supplier_returns with (security_invoker = true) as
select m.id as movement_id, m.store_id, m.book_id, m.supplier_id, -m.qty_delta as qty,
       m.actor_id, m.created_at
from stock_movements m
where m.type = 'adjust' and m.adjust_reason = 'supplier_return'
  and not exists (select 1 from supplier_return_items i where i.adjust_movement_id = m.id);

-- 주문 목록 (보관 초과 계산 포함)
create view v_order_overview with (security_invoker = true) as
select o.*,
       (o.status = 'ready' and o.ready_at + make_interval(days => s.pickup_hold_days) < now()) as is_overdue
from orders o join stores s on s.id = o.store_id;

-- ---------------------------------------------------------------------
-- 6. 도우미 함수
-- ---------------------------------------------------------------------
create function is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from platform_admins where user_id = auth.uid());
$$;

create function is_store_member(p_store uuid, p_roles text[] default array['owner','staff'])
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from memberships m join stores s on s.id = m.store_id
    where m.store_id = p_store and m.user_id = auth.uid() and m.status = 'active'
      and m.role::text = any(p_roles)
      and s.status not in ('suspended','closed')
  );
$$;

create function can_support_read(p_store uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_platform_admin() and exists (
    select 1 from stores where id = p_store and support_access_until > now());
$$;

create function can_read_store(p_store uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_store_member(p_store) or can_support_read(p_store);
$$;

create function store_is_writable(p_store uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select status in ('trial','active','past_due') from stores where id = p_store;
$$;

create function public_store_profile(p_slug text)
returns table (name text, logo_url text, phone text, is_open boolean)
-- 주소를 대문자로 쳐도 찾도록 citext로 비교한다(연산자가 extensions에 있다).
language sql stable security definer set search_path = public, extensions as $$
  select s.name, s.logo_url, s.phone, s.status in ('trial','active','past_due','read_only')
  from stores s where s.slug = p_slug::citext;
$$;

-- 주문 상태 전이표 (설계서 8.1). complete/return은 전용 함수에서만 사용
create function private.order_transition_allowed(p_from order_status, p_to order_status)
returns boolean language sql immutable as $$
  select (p_from, p_to) in (
    ('received','confirmed'), ('received','awaiting_stock'), ('received','canceled'),
    ('confirmed','ready'), ('confirmed','completed'), ('confirmed','canceled'),
    ('awaiting_stock','confirmed'), ('awaiting_stock','ready'), ('awaiting_stock','completed'), ('awaiting_stock','canceled'),
    ('ready','completed'), ('ready','canceled'),
    ('completed','returned')
  );
$$;

-- ---------------------------------------------------------------------
-- 7. 트리거
-- ---------------------------------------------------------------------
create function private.forbid_change() returns trigger language plpgsql as $$
begin
  raise exception '% 테이블은 수정·삭제할 수 없습니다', tg_table_name using errcode = '42501';
end $$;

create trigger stock_movements_immutable before update or delete on stock_movements
  for each row execute function private.forbid_change();
create trigger audit_logs_immutable before update or delete on audit_logs
  for each row execute function private.forbid_change();
create trigger order_events_immutable before update or delete on order_events
  for each row execute function private.forbid_change();

create function private.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

create trigger books_touch     before update on books     for each row execute function private.touch_updated_at();
create trigger customers_touch before update on customers for each row execute function private.touch_updated_at();
create trigger orders_touch    before update on orders    for each row execute function private.touch_updated_at();
create trigger contents_touch  before update on contents  for each row execute function private.touch_updated_at();

create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, display_name, email)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)), new.email);
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------------
-- 8. 권한과 RLS
-- ---------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
-- [Supabase] 기본 권한(default privileges)이 새 객체를 anon·authenticated에 자동으로 열어 주므로
--   시퀀스도 회수하고, 이후 마이그레이션에서 만드는 객체도 기본은 닫는다. 필요한 grant는 그 마이그레이션에 적는다.
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, public;
alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;
--   주의: 새 함수는 PostgreSQL 기본값으로 PUBLIC 실행이 열리므로, 함수를 만드는 마이그레이션마다
--   revoke execute ... from public, anon 을 적는다(anon_no_select 테스트가 검사).
-- [Supabase] service_role 권한은 프로젝트 설정에 따라 자동 부여되지 않을 수 있어 명시한다(설계서 6.1).
grant all on all tables    in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant all on tables    to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
grant execute on function public_store_profile(text) to anon, authenticated;
grant execute on function is_store_member(uuid, text[]), is_platform_admin(), can_support_read(uuid),
                          can_read_store(uuid), store_is_writable(uuid) to authenticated;

-- 모든 public 테이블 RLS 켜기
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- 로그인 사용자 select 권한(행 범위는 RLS가 결정)
grant select on profiles, stores, memberships, invitations, ownership_transfers, subscriptions, invoices,
               usage_counters, plans, notices, platform_settings,
               suppliers, books, receipts, receipt_items, stock_movements, supplier_returns,
               supplier_return_items, restock_watches, customers, orders, order_items, order_events,
               sales, returns, contents, ai_usage, audit_logs,
               v_pending_supplier_returns, v_order_overview
  to authenticated;
grant insert, update, delete on contents to authenticated;

-- profiles: 본인, 같은 서점 멤버, 슈퍼유저
create policy profiles_select on profiles for select using (
  id = auth.uid() or is_platform_admin() or exists (
    select 1 from memberships m where m.user_id = profiles.id and m.status = 'active' and is_store_member(m.store_id)));

create policy platform_admins_select on platform_admins for select using (is_platform_admin());
create policy plans_select   on plans   for select using (auth.uid() is not null);
create policy notices_select on notices for select using (auth.uid() is not null);
create policy platform_settings_select on platform_settings for select using (is_platform_admin());

create policy stores_select on stores for select using (can_read_store(id) or is_platform_admin());

create policy memberships_select on memberships for select using (can_read_store(store_id) or is_platform_admin());
create policy invitations_select on invitations for select using (is_store_member(store_id, array['owner']) or is_platform_admin());
create policy ownership_transfers_select on ownership_transfers for select using (
  is_store_member(store_id, array['owner']) or to_user_id = auth.uid() or is_platform_admin());

create policy subscriptions_select on subscriptions for select using (is_store_member(store_id, array['owner']) or is_platform_admin());
create policy invoices_select      on invoices      for select using (is_store_member(store_id, array['owner']) or is_platform_admin());
create policy usage_counters_select on usage_counters for select using (is_store_member(store_id) or is_platform_admin());

-- 서점 데이터: 멤버 + 지원 접근 중인 슈퍼유저(읽기 전용)
do $$
declare t text;
begin
  foreach t in array array['suppliers','books','receipts','receipt_items','stock_movements','restock_watches',
                           'customers','orders','order_items','order_events','sales','returns','contents'] loop
    execute format('create policy %I on public.%I for select using (can_read_store(store_id))', t || '_select', t);
  end loop;
end $$;

-- 매입처 반품: 대표(또는 지원 접근)만
create policy supplier_returns_select on supplier_returns for select
  using (is_store_member(store_id, array['owner']) or can_support_read(store_id));
create policy supplier_return_items_select on supplier_return_items for select
  using (is_store_member(store_id, array['owner']) or can_support_read(store_id));

-- 콘텐츠: 멤버 작성, 수정은 멤버, 삭제는 작성자 또는 대표 (작성·수정·삭제 모두 쓰기 가능한 서점만)
create policy contents_insert on contents for insert
  with check (is_store_member(store_id) and store_is_writable(store_id) and author_id = auth.uid());
create policy contents_update on contents for update
  using (is_store_member(store_id) and store_is_writable(store_id))
  with check (is_store_member(store_id));
create policy contents_delete on contents for delete
  using (is_store_member(store_id) and store_is_writable(store_id)   -- read_only 서점은 삭제 불가
         and (author_id = auth.uid() or is_store_member(store_id, array['owner'])));

create policy ai_usage_select   on ai_usage   for select using (is_platform_admin());
create policy audit_logs_select on audit_logs for select using (
  (store_id is not null and is_store_member(store_id, array['owner'])) or is_platform_admin());
-- ranking_cache: 정책 없음 → service_role만

-- ---------------------------------------------------------------------
-- 9. 기본 데이터
-- ---------------------------------------------------------------------
insert into plans (id, name, monthly_price, max_members, max_books, max_ai_per_month, is_public) values
  ('basic', '베이직', 0,  3,  3000,  300, true),
  ('pro',   '프로',   0, 10,  null, 2000, true),
  ('pilot', '파일럿', 0, 10,  null, 2000, false);   -- 파일럿 = 프로 한도 무료 (BR-10). 가격은 Q-05 확정 후 갱신

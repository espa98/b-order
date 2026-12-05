-- 9단계: 서점 설정, 직원 초대·해제, 대표 양도 (F-STORE-02·03·05·07, 설계서 8장)
-- 모두 security definer. 서점 행 잠금(FOR NO KEY UPDATE)으로 초대 한도·해제·양도를 한 줄로 세우고,
-- 잠금을 기다리는 사이 역할이 바뀔 수 있어 잠근 뒤에 권한을 다시 확인한다.

-- 만료 처리(pg_cron)가 표시하는 시각. 초대에는 상태 열이 없다. 재발송하면 비운다.
alter table invitations add column expired_at timestamptz;

create function private.lock_store_as_owner(p_store uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  perform private.require_writer(p_store, true);
  perform 1 from stores where id = p_store for no key update;
  perform private.require_writer(p_store, true);
end $$;

-- ---------------------------------------------------------------------
-- 서점 설정 (F-STORE-02). patch에 있는 키만 바꾼다. 슬러그·상태·요금제는 받지 않는다.
-- ---------------------------------------------------------------------
create function update_store_settings(p_store uuid, p_patch jsonb)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_old     stores%rowtype;
  v_new     stores%rowtype;
  v_diff    jsonb;
  v_allowed constant text[] := array['name','logo_url','address','phone','business_hours','order_prefix',
                                     'pickup_hold_days','pickup_message_template','genres'];
begin
  perform private.lock_store_as_owner(p_store);
  if p_patch is null or jsonb_typeof(p_patch) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_patch) k where k <> all(v_allowed))
     or (p_patch ? 'pickup_hold_days' and coalesce(p_patch->>'pickup_hold_days', '') !~ '^\d{1,2}$')
     or (p_patch ? 'genres' and jsonb_typeof(p_patch->'genres') <> 'array') then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;

  select * into v_old from stores where id = p_store;
  v_new := v_old;
  if p_patch ? 'name' then v_new.name := private.clean(p_patch->>'name'); end if;
  if p_patch ? 'logo_url' then v_new.logo_url := private.clean(p_patch->>'logo_url'); end if;
  if p_patch ? 'address' then v_new.address := private.clean(p_patch->>'address'); end if;
  if p_patch ? 'phone' then v_new.phone := private.clean(p_patch->>'phone'); end if;
  if p_patch ? 'business_hours' then v_new.business_hours := private.clean(p_patch->>'business_hours'); end if;
  if p_patch ? 'order_prefix' then v_new.order_prefix := p_patch->>'order_prefix'; end if;
  if p_patch ? 'pickup_hold_days' then v_new.pickup_hold_days := (p_patch->>'pickup_hold_days')::integer; end if;
  if p_patch ? 'pickup_message_template' then
    v_new.pickup_message_template := private.clean(p_patch->>'pickup_message_template');
  end if;
  if p_patch ? 'genres' then v_new.genres := private.json_tags(p_patch->'genres'); end if;

  if v_new.name is null or char_length(v_new.name) > 50
     or char_length(coalesce(v_new.address, '')) > 200
     or char_length(coalesce(v_new.phone, '')) > 20
     or char_length(coalesce(v_new.business_hours, '')) > 200
     or v_new.pickup_hold_days not between 1 and 60
     or v_new.pickup_message_template is null or char_length(v_new.pickup_message_template) > 500
     or cardinality(v_new.genres) > 30
     or exists (select 1 from unnest(v_new.genres) g where char_length(g) > 30)
     -- 접두어는 바꿀 때만 2~4자를 요구한다(초기 스키마는 1자도 허용)
     or (v_new.order_prefix is distinct from v_old.order_prefix
         and coalesce(v_new.order_prefix, '') !~ '^[A-Z]{2,4}$')
     -- 로고는 이 서점 폴더의 Storage 경로만
     or (v_new.logo_url is distinct from v_old.logo_url and v_new.logo_url is not null
         and v_new.logo_url !~ ('^' || p_store::text || '/[A-Za-z0-9._-]+$')) then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;

  select jsonb_object_agg(k, jsonb_build_object('old', to_jsonb(v_old)->k, 'new', to_jsonb(v_new)->k))
    into v_diff
    from unnest(v_allowed) k
   where (to_jsonb(v_old)->k) is distinct from (to_jsonb(v_new)->k);
  if v_diff is null then
    return;
  end if;

  update stores set
    name = v_new.name, logo_url = v_new.logo_url, address = v_new.address, phone = v_new.phone,
    business_hours = v_new.business_hours, order_prefix = v_new.order_prefix,
    pickup_hold_days = v_new.pickup_hold_days, pickup_message_template = v_new.pickup_message_template,
    genres = v_new.genres
  where id = p_store;
  perform private.audit(p_store, 'store.update', 'stores', p_store, v_diff);
end $$;

-- 로고 저장소: 누구나 보는 공개 버킷(랜딩 헤더). 올리기·지우기는 그 서점 대표만, 자기 서점 폴더에.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('store-logos', 'store-logos', true, 2097152, array['image/png','image/jpeg','image/webp','image/gif'])
on conflict (id) do nothing;

create function private.owns_logo_folder(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from stores s
     where s.id::text = split_part(p_name, '/', 1)
       and is_store_member(s.id, array['owner']) and store_is_writable(s.id));
$$;
-- private 스키마 usage는 열지 않는다. 정책에 박힌 함수는 실행 권한만 있으면 평가된다.
revoke execute on function private.owns_logo_folder(text) from public;
grant execute on function private.owns_logo_folder(text) to authenticated;

create policy store_logos_select on storage.objects for select to authenticated
  using (bucket_id = 'store-logos' and private.owns_logo_folder(name));
create policy store_logos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'store-logos' and private.owns_logo_folder(name));
create policy store_logos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'store-logos' and private.owns_logo_folder(name));

-- ---------------------------------------------------------------------
-- 직원 초대 (F-STORE-03). 토큰 원문은 돌려주기만 하고 DB에는 SHA-256만 남긴다.
-- 같은 이메일의 대기 초대가 있으면 새 토큰으로 갈아 끼운다(재발송).
-- ---------------------------------------------------------------------
create function invite_member(p_store uuid, p_email text)
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_email   text := lower(private.clean(p_email));
  v_token   text := encode(gen_random_bytes(32), 'hex');
  v_expires timestamptz := now() + interval '7 days';
  v_inv     invitations%rowtype;
  v_store   stores%rowtype;
  v_max     integer;
  v_used    integer;
  v_other   boolean;
begin
  perform private.lock_store_as_owner(p_store);
  if v_email is null or char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  if exists (select 1 from memberships m join profiles p on p.id = m.user_id
              where m.store_id = p_store and m.status = 'active' and p.email = v_email::citext) then
    raise exception 'ALREADY_MEMBER';
  end if;

  select * into v_inv from invitations
   where store_id = p_store and email = v_email::citext and accepted_at is null and canceled_at is null
   for update;

  -- 계정 수 = 활성 멤버 + 대기 중 초대. 아직 유효한 초대의 재발송은 이미 세었다.
  if v_inv.id is null or v_inv.expires_at <= now() then
    select p.max_members into v_max from stores s join plans p on p.id = s.plan_id where s.id = p_store;
    select (select count(*) from memberships where store_id = p_store and status = 'active')
         + (select count(*) from invitations
             where store_id = p_store and accepted_at is null and canceled_at is null and expires_at > now())
      into v_used;
    if v_used >= v_max then
      raise exception 'MEMBER_LIMIT' using detail = v_max::text;
    end if;
  end if;

  v_other := exists (select 1 from memberships m join profiles p on p.id = m.user_id
                      where m.store_id <> p_store and m.status = 'active' and p.email = v_email::citext);

  if v_inv.id is null then
    insert into invitations (store_id, email, role, token_hash, expires_at, invited_by)
    values (p_store, v_email, 'staff', encode(digest(v_token, 'sha256'), 'hex'), v_expires, auth.uid())
    returning * into v_inv;
    perform private.audit(p_store, 'member.invite', 'invitations', v_inv.id, jsonb_build_object('email', v_email));
  else
    update invitations set token_hash = encode(digest(v_token, 'sha256'), 'hex'), expires_at = v_expires,
                           expired_at = null, invited_by = auth.uid()
     where id = v_inv.id;
    perform private.audit(p_store, 'member.invite_resend', 'invitations', v_inv.id,
                          jsonb_build_object('email', v_email));
  end if;

  select * into v_store from stores where id = p_store;
  return jsonb_build_object('invitation_id', v_inv.id, 'email', v_email, 'token', v_token,
                            'expires_at', v_expires, 'store_name', v_store.name, 'other_store', v_other);
end $$;

create function cancel_invitation(p_invitation uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare v_inv invitations%rowtype;
begin
  select * into v_inv from invitations where id = p_invitation;
  perform private.require_writer(v_inv.store_id, true);
  update invitations set canceled_at = now()
   where id = p_invitation and accepted_at is null and canceled_at is null;
  if not found then
    raise exception 'INVITE_CLOSED';
  end if;
  perform private.audit(v_inv.store_id, 'member.invite_cancel', 'invitations', p_invitation,
                        jsonb_build_object('email', v_inv.email));
end $$;

-- ---------------------------------------------------------------------
-- 직원 해제 (F-STORE-03, UF-16). 진행 중 담당 주문은 대표에게.
-- 잠금 순서: 서점 → 주문 → 멤버십 (set_order_assignee의 주문 → 멤버십과 같은 순서)
-- ---------------------------------------------------------------------
create function remove_member(p_membership uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_member memberships%rowtype;
  v_owner  uuid;
  v_name   text;
  v_owner_name text;
  v_order  orders%rowtype;
  v_moved  integer := 0;
begin
  select * into v_member from memberships where id = p_membership;
  perform private.lock_store_as_owner(v_member.store_id);

  perform 1 from orders
   where store_id = v_member.store_id and assignee_id = v_member.user_id
     and status in ('received','confirmed','awaiting_stock','ready')
   order by id for update;

  select * into v_member from memberships where id = p_membership for update;
  if v_member.role = 'owner' then
    raise exception 'CANNOT_REMOVE_OWNER';
  end if;
  if v_member.status <> 'active' then
    raise exception 'NOT_FOUND';
  end if;

  select m.user_id, p.display_name into v_owner, v_owner_name
    from memberships m join profiles p on p.id = m.user_id
   where m.store_id = v_member.store_id and m.role = 'owner' and m.status = 'active';
  select display_name into v_name from profiles where id = v_member.user_id;

  update memberships set status = 'removed', removed_at = now() where id = p_membership;

  for v_order in
    update orders set assignee_id = v_owner
     where store_id = v_member.store_id and assignee_id = v_member.user_id
       and status in ('received','confirmed','awaiting_stock','ready')
    returning *
  loop
    insert into order_events (store_id, order_id, from_status, to_status, note, actor_id)
    values (v_order.store_id, v_order.id, v_order.status, v_order.status, '담당자 변경: ' || v_owner_name, auth.uid());
    v_moved := v_moved + 1;
  end loop;

  update ownership_transfers set status = 'canceled', decided_at = now()
   where store_id = v_member.store_id and to_user_id = v_member.user_id and status = 'pending';

  perform private.audit(v_member.store_id, 'member.remove', 'memberships', p_membership,
                        jsonb_build_object('user_id', v_member.user_id, 'name', v_name, 'orders_moved', v_moved));
  return jsonb_build_object('orders_moved', v_moved);
end $$;

-- 해제와 동시에 그 직원을 담당자로 지정하지 못하게 멤버십 행을 함께 잠근다.
-- create or replace라 앞에서 준 실행 권한은 유지된다.
create or replace function set_order_assignee(p_order uuid, p_assignee uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_order orders%rowtype;
  v_name  text;
begin
  select * into v_order from orders where id = p_order;
  perform private.require_writer(v_order.store_id);
  select * into v_order from orders where id = p_order for update;
  select p.display_name into v_name from memberships m join profiles p on p.id = m.user_id
   where m.store_id = v_order.store_id and m.user_id = p_assignee and m.status = 'active'
     for share of m;
  if v_name is null then
    raise exception 'ASSIGNEE_NOT_FOUND';
  end if;
  if v_order.assignee_id is not distinct from p_assignee then
    return;
  end if;

  update orders set assignee_id = p_assignee where id = p_order;
  insert into order_events (store_id, order_id, from_status, to_status, note, actor_id)
  values (v_order.store_id, p_order, v_order.status, v_order.status, '담당자 변경: ' || v_name, auth.uid());
  perform private.audit(v_order.store_id, 'order.assignee', 'orders', p_order,
                        jsonb_build_object('assignee_id', jsonb_build_object('old', v_order.assignee_id, 'new', p_assignee)));
end $$;

-- ---------------------------------------------------------------------
-- 대표 양도 (F-STORE-05, UF-15). 비밀번호 재확인은 서버 액션이 한다.
-- ---------------------------------------------------------------------
create function request_ownership_transfer(p_store uuid, p_to_user uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform private.lock_store_as_owner(p_store);
  if not exists (select 1 from memberships
                  where store_id = p_store and user_id = p_to_user and role = 'staff' and status = 'active') then
    raise exception 'NOT_STAFF';
  end if;

  update ownership_transfers set status = 'expired', decided_at = now()
   where store_id = p_store and status = 'pending' and expires_at <= now();
  if exists (select 1 from ownership_transfers where store_id = p_store and status = 'pending') then
    raise exception 'TRANSFER_PENDING';
  end if;

  insert into ownership_transfers (store_id, from_user_id, to_user_id, expires_at)
  values (p_store, auth.uid(), p_to_user, now() + interval '7 days')
  returning id into v_id;
  perform private.audit(p_store, 'ownership.request', 'ownership_transfers', v_id,
                        jsonb_build_object('to_user_id', p_to_user));
  return v_id;
end $$;

create function cancel_ownership_transfer(p_transfer uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare v_store uuid;
begin
  select store_id into v_store from ownership_transfers where id = p_transfer;
  perform private.lock_store_as_owner(v_store);
  update ownership_transfers set status = 'canceled', decided_at = now()
   where id = p_transfer and status = 'pending';
  if not found then
    raise exception 'TRANSFER_NOT_PENDING';
  end if;
  perform private.audit(v_store, 'ownership.cancel', 'ownership_transfers', p_transfer, '{}');
end $$;

-- 받는 직원만. 수락하면 owner → staff를 먼저, staff → owner를 다음에 바꾼다(대표 1명 unique).
create function respond_ownership_transfer(p_transfer uuid, p_accept boolean)
returns void
language plpgsql security definer set search_path = public as $$
declare v_t ownership_transfers%rowtype;
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;
  select * into v_t from ownership_transfers where id = p_transfer;
  if v_t.id is null or v_t.to_user_id <> auth.uid() or p_accept is null then
    raise exception 'NOT_FOUND' using errcode = '42501';
  end if;
  perform 1 from stores where id = v_t.store_id for no key update;
  perform private.require_writer(v_t.store_id);
  select * into v_t from ownership_transfers where id = p_transfer for update;
  if v_t.status <> 'pending' then
    raise exception 'TRANSFER_NOT_PENDING';
  end if;
  if v_t.expires_at <= now() then
    raise exception 'TRANSFER_EXPIRED';
  end if;

  if p_accept then
    update memberships set role = 'staff'
     where store_id = v_t.store_id and user_id = v_t.from_user_id and role = 'owner' and status = 'active';
    if not found then
      raise exception 'TRANSFER_NOT_PENDING';
    end if;
    update memberships set role = 'owner'
     where store_id = v_t.store_id and user_id = v_t.to_user_id and role = 'staff' and status = 'active';
    if not found then
      raise exception 'TRANSFER_NOT_PENDING';
    end if;
  end if;

  update ownership_transfers
     set status = case when p_accept then 'accepted' else 'declined' end::transfer_status, decided_at = now()
   where id = p_transfer;
  perform private.audit(v_t.store_id, case when p_accept then 'ownership.accept' else 'ownership.decline' end,
                        'ownership_transfers', p_transfer,
                        jsonb_build_object('from_user_id', v_t.from_user_id, 'to_user_id', v_t.to_user_id));
end $$;

-- ---------------------------------------------------------------------
-- 감사 이력(E-03)의 이름. 해제된 직원의 profiles는 RLS로 안 보여서 이름만 따로 준다.
-- ---------------------------------------------------------------------
create function store_member_names(p_store uuid)
returns table (user_id uuid, display_name text)
language sql stable security definer set search_path = public as $$
  select distinct m.user_id, p.display_name
    from memberships m join profiles p on p.id = m.user_id
   where m.store_id = p_store and is_store_member(p_store, array['owner']);
$$;

revoke execute on function
  update_store_settings(uuid, jsonb), invite_member(uuid, text), cancel_invitation(uuid), remove_member(uuid),
  request_ownership_transfer(uuid, uuid), cancel_ownership_transfer(uuid),
  respond_ownership_transfer(uuid, boolean), store_member_names(uuid)
  from public, anon;
grant execute on function
  update_store_settings(uuid, jsonb), invite_member(uuid, text), cancel_invitation(uuid), remove_member(uuid),
  request_ownership_transfer(uuid, uuid), cancel_ownership_transfer(uuid),
  respond_ownership_transfer(uuid, boolean), store_member_names(uuid)
  to authenticated, service_role;

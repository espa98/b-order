-- 3단계: 로그인·서점 진입에 필요한 함수 (F-AUTH-04·05, F-STORE-04)
-- 새 public 함수는 PUBLIC 실행이 기본으로 열리므로 각각 revoke 후 필요한 역할에만 grant 한다.

-- 내 활성 소속. 정지·해지 서점은 RLS(is_store_member)가 막아 직접 select 할 수 없으므로,
-- 로그인 분기와 "이용이 정지된 서점" 안내(F-AUTH-01)를 위해 함수로 준다. 본인 것만 돌려준다.
create function my_membership()
returns table (store_id uuid, slug text, name text, role member_role, status store_status, display_name text)
language sql stable security definer set search_path = public as $$
  select s.id, s.slug::text, s.name, m.role, s.status, p.display_name
  from memberships m
  join stores s on s.id = m.store_id
  join profiles p on p.id = m.user_id
  where m.user_id = auth.uid() and m.status = 'active';
$$;

-- 내 계정(E-07): 이름·연락처만 바꾼다.
create function update_my_profile(p_display_name text, p_phone text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_display_name, ''))) not between 1 and 50
     or char_length(coalesce(p_phone, '')) > 20 then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  update profiles
     set display_name = btrim(p_display_name), phone = nullif(btrim(p_phone), '')
   where id = auth.uid();
end $$;

-- 초대 수락. 토큰 원문은 메일에만 있고 DB에는 SHA-256 16진수만 있다.
-- 성공하면 서점 슬러그를 돌려준다. 실패는 예외 메시지(INVITE_*)로 구분한다.
create function accept_invitation(p_token text)
returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_uid    uuid := auth.uid();
  v_email  text;
  v_inv    invitations%rowtype;
  v_store  stores%rowtype;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;

  -- 같은 초대를 동시에 수락하지 못하게 행을 잠근다
  select * into v_inv from invitations
   where token_hash = encode(digest(p_token, 'sha256'), 'hex')
   for update;

  if not found or v_inv.canceled_at is not null then
    raise exception 'INVITE_NOT_FOUND';
  end if;
  if v_inv.accepted_at is not null then
    raise exception 'INVITE_USED';
  end if;
  if v_inv.expires_at <= now() then
    raise exception 'INVITE_EXPIRED';
  end if;

  -- 이메일 인증을 마친 계정의 이메일만 인정한다
  select lower(email) into v_email from auth.users where id = v_uid and email_confirmed_at is not null;
  if v_email is distinct from lower(v_inv.email::text) then
    raise exception 'INVITE_EMAIL_MISMATCH';
  end if;

  if exists (select 1 from memberships where user_id = v_uid and status = 'active') then
    raise exception 'INVITE_OTHER_STORE';
  end if;

  select * into v_store from stores where id = v_inv.store_id;
  if v_store.status not in ('trial', 'active', 'past_due') then
    raise exception 'INVITE_STORE_UNAVAILABLE';
  end if;

  insert into memberships (store_id, user_id, role, invited_by)
  values (v_inv.store_id, v_uid, v_inv.role, v_inv.invited_by);

  update invitations set accepted_at = now() where id = v_inv.id;

  insert into audit_logs (store_id, actor_id, action, target_table, target_id, detail)
  values (v_inv.store_id, v_uid, 'invitation_accepted', 'invitations', v_inv.id,
          jsonb_build_object('role', v_inv.role));

  return v_store.slug::text;
end $$;

revoke execute on function my_membership(), update_my_profile(text, text), accept_invitation(text) from public, anon;
grant execute on function my_membership(), update_my_profile(text, text), accept_invitation(text)
  to authenticated, service_role;

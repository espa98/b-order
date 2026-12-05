-- 9단계: 예약 작업 (설계서 9장). pg_cron의 시각은 UTC라 서울 시각에서 9시간을 뺀다.
create extension if not exists pg_cron;

-- 초대·양도 요청 만료. 수락·응답 함수는 expires_at을 직접 검사하므로 이 작업이 늦어도 만료된 것은 못 쓴다.
create function private.expire_requests()
returns void
language sql security definer set search_path = public as $$
  update invitations set expired_at = now()
   where accepted_at is null and canceled_at is null and expired_at is null and expires_at <= now();
  update ownership_transfers set status = 'expired', decided_at = now()
   where status = 'pending' and expires_at <= now();
$$;

-- 정합성 점검: 보유 = 보유 이력 합계, 예약 = 주문 품목 예약 합계. 어긋난 도서를 감사 로그에 남긴다.
create function private.check_integrity()
returns void
language sql security definer set search_path = public as $$
  insert into audit_logs (store_id, action, target_table, target_id, detail)
  select b.store_id, 'integrity_alert', 'books', b.id,
         jsonb_build_object('book_code', b.book_code,
                            'on_hand', b.on_hand_qty, 'movements', coalesce(m.total, 0),
                            'reserved', b.reserved_qty, 'order_items', coalesce(i.total, 0))
    from books b
    left join (select book_id, sum(qty_delta) as total from stock_movements
                where affects = 'on_hand' group by book_id) m on m.book_id = b.id
    left join (select book_id, sum(reserved_qty) as total from order_items group by book_id) i on i.book_id = b.id
   where b.on_hand_qty <> coalesce(m.total, 0) or b.reserved_qty <> coalesce(i.total, 0);
$$;

revoke execute on function private.expire_requests(), private.check_integrity() from public;

select cron.schedule('b-order-expire-requests', '0 18 * * *', 'select private.expire_requests()');  -- 서울 03:00
select cron.schedule('b-order-integrity-check', '0 20 * * *', 'select private.check_integrity()');  -- 서울 05:00

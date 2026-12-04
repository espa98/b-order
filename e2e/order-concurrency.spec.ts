// 화면 없이 DB 함수를 두 사용자 세션으로 "동시에" 부른다(S-05, S-06). 로컬 Supabase + seed.sql 필요.
// 만든 주문·이력은 로컬 DB에 남는다. 제목에 "서점"·"책방"을 넣지 않는다.
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";

const STORE_A = "a0000000-0000-4000-8000-00000000000a";
const ROUNDS = 8;

async function signIn(email: string) {
  process.loadEnvFile(".env.local");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  expect(["localhost", "127.0.0.1"]).toContain(new URL(url).hostname);
  const client = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  const { error } = await client.auth.signInWithPassword({ email, password: "seed-only-Pass!2026" });
  expect(error).toBeNull();
  return client;
}

test("가용 1권에 두 직원이 동시에 주문·완료해도 한 건만 처리된다", async ({}, info) => {
  test.skip(info.project.name !== "desktop", "화면이 없어 한 번만 실행한다");
  const [staff, owner] = await Promise.all([signIn("staff-a@b-order.test"), signIn("owner-a@b-order.test")]);

  const ok = async <T>(request: PromiseLike<{ data: T; error: unknown }>) => {
    const { data, error } = await request;
    expect(error).toBeNull();
    return data as NonNullable<T>;
  };
  const supplier = await ok(owner.from("suppliers").select("id").eq("store_id", STORE_A).eq("name", "한빛총판").single());
  const customer = await ok(owner.from("customers").select("id").eq("store_id", STORE_A).is("merged_into", null).limit(1).single());

  for (let round = 0; round < ROUNDS; round++) {
    const [book] = (await ok(staff.rpc("create_book", {
      p_store: STORE_A, p_book: { title: `E2E동시 ${Date.now()}-${round}`, price: 1000 },
    }))) as { id: string }[];
    await ok(staff.rpc("receive_stock", {
      p_store: STORE_A, p_supplier: supplier.id, p_items: [{ book_id: book.id, qty: 1 }], p_idem_key: randomUUID(),
    }));

    const place = (client: typeof staff) =>
      ok(client.rpc("create_order", {
        p_store: STORE_A, p_customer: customer.id, p_items: [{ book_id: book.id, quantity: 1 }],
        p_channel: "visit", p_idem_key: randomUUID(),
      })) as Promise<{ order_id: string; order_no: string; status: string }>;
    const orders = await Promise.all([place(staff), place(owner)]);

    expect(orders.map((o) => o.status).sort()).toEqual(["awaiting_stock", "confirmed"]);
    expect(orders[0].order_no).not.toBe(orders[1].order_no);
    const stock = () => ok(staff.from("books").select("on_hand_qty, reserved_qty").eq("id", book.id).single());
    expect(await stock()).toEqual({ on_hand_qty: 1, reserved_qty: 1 });

    // 같은 주문을 동시에 두 번 완료해도 판매는 1건, 차감은 한 번
    const confirmed = orders.find((o) => o.status === "confirmed")!;
    const complete = (client: typeof staff) =>
      ok(client.rpc("complete_order", { p_order: confirmed.order_id, p_payment_method: "cash" })) as Promise<{ created: boolean }>;
    const done = await Promise.all([complete(staff), complete(owner)]);
    expect(done.map((d) => d.created).sort()).toEqual([false, true]);
    const sales = await ok(staff.from("sales").select("id").eq("order_id", confirmed.order_id));
    expect(sales).toHaveLength(1);
    expect(await stock()).toEqual({ on_hand_qty: 0, reserved_qty: 0 });
  }

  // 같은 멱등 키를 동시에 보내면 주문 1건
  const [book] = (await ok(staff.rpc("create_book", {
    p_store: STORE_A, p_book: { title: `E2E동시 키 ${Date.now()}`, price: 1000 },
  }))) as { id: string }[];
  const args = {
    p_store: STORE_A, p_customer: customer.id, p_items: [{ book_id: book.id, quantity: 1 }],
    p_channel: "phone" as const, p_idem_key: randomUUID(),
  };
  const twice = (await Promise.all([ok(staff.rpc("create_order", args)), ok(staff.rpc("create_order", args))])) as {
    order_id: string; created: boolean;
  }[];
  expect(twice[0].order_id).toBe(twice[1].order_id);
  expect(twice.map((t) => t.created).sort()).toEqual([false, true]);
});

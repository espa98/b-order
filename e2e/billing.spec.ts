// 12단계 화면: E-04 결제 수단·유예·읽기 전용·재결제, 웹훅 재전송, A-05, E-05 내보내기·해지 (S-16, S-17의 화면 쪽).
// 서점마다 새로 만든 서점·대표 계정으로 실행한다(다른 테스트와 데이터를 공유하지 않는다).
// 시간이 지나야 일어나는 전환(유예 종료 → 읽기 전용)은 서비스 키로 상태를 바꿔 흉내 낸다. 전환 규칙은 pgTAP이 검사한다.
import { createHmac } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, request as playwrightRequest, test, type Browser, type Page } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";

const PASSWORD = "seed-only-Pass!2026";
const WEBHOOK_SECRET = "e2e-webhook-secret"; // playwright.config.ts의 BILLING_WEBHOOK_SECRET과 같다
const DAY = 86_400_000;

function db() {
  process.loadEnvFile(".env.local");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  expect(["localhost", "127.0.0.1"]).toContain(new URL(url).hostname);
  return createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
}

const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

async function login(page: Page, email: string, home: RegExp) {
  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "로그인" }).click();
  await expect(page).toHaveURL(home, { timeout: 30_000 });
}

/** 결제할 수 있는 요금제(숨김, 9,900원)에 있는 새 서점과 대표 */
async function seedStore(info: { project: { name: string } }) {
  const client = db();
  const tag = `${Date.now().toString().slice(-8)}${info.project.name === "desktop" ? "d" : "m"}`;
  const email = `bill-${tag}@e2e.test`;
  const slug = `e2e-bill-${tag}`;
  const customerKey = `bo_e2e_${tag}`;
  const plan = await client.from("plans").upsert(
    { id: "e2e-paid", name: "테스트 요금제", monthly_price: 9900, max_members: 3, max_books: 100, max_ai_per_month: 100, is_public: false },
    { onConflict: "id", ignoreDuplicates: true },
  );
  expect(plan.error).toBeNull();
  const user = await client.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { display_name: `대표${tag}` } });
  expect(user.error).toBeNull();
  const store = await client.from("stores")
    .insert({ name: `결제 ${tag}`, slug, plan_id: "e2e-paid", status: "active", order_prefix: "EB" }).select("id").single();
  expect(store.error).toBeNull();
  const storeId = store.data!.id;
  for (const result of [
    await client.from("memberships").insert({ store_id: storeId, user_id: user.data.user!.id, role: "owner" }),
    await client.from("subscriptions").insert({
      store_id: storeId, plan_id: "e2e-paid", status: "active",
      current_period_end: new Date(Date.now() + 10 * DAY).toISOString(), billing_customer_key: customerKey,
    }),
  ]) expect(result.error).toBeNull();
  return { client, tag, email, slug, storeId, customerKey, storeName: `결제 ${tag}` };
}

const sign = (body: string, secret = WEBHOOK_SECRET) => createHmac("sha256", secret).update(body).digest("hex");

const orderLink = (page: Page) => page.getByRole("link", { name: "주문 등록", exact: true });

test("E-04: 결제 수단 → 웹훅 결제 실패(유예) → 읽기 전용 → 재결제 → 정상, A-05", async ({ page, browser, request }, info) => {
  test.setTimeout(240_000);
  const { client, tag, email, slug, storeId, customerKey, storeName } = await seedStore(info);
  await login(page, email, new RegExp(`/s/${slug}$`));
  const billing = `/s/${slug}/settings/billing`;
  const plan = page.getByRole("region", { name: "현재 요금제" });
  const method = page.getByRole("region", { name: "결제 수단" });
  const invoices = page.getByRole("table", { name: "청구서" });
  const banner = (text: string | RegExp) => page.getByRole("status").filter({ hasText: text });

  // 정상: 결제 수단이 없다
  await page.goto(billing);
  await expect(plan).toContainText("테스트 요금제");
  await expect(plan).toContainText("사용 중");
  await expect(method).toContainText("등록한 결제 수단이 없어요.");
  await noOverflow(page);

  // 사업자 정보가 없으면 결제 수단을 등록할 수 없다(Q-05: 유료 전환 때 필수). 체크 숫자가 틀린 번호는 거절된다.
  await expect(page.getByText("결제 수단을 등록하려면 사업자 정보를 먼저 저장해 주세요.")).toBeVisible();
  await page.getByRole("link", { name: "매장 정보에서 입력" }).click();
  const business = page.getByRole("region", { name: "사업자 정보" });
  await expect(method.getByRole("button", { name: "테스트 카드 등록(결제 실패)" })).toBeDisabled();
  await business.getByLabel("사업자등록번호").fill("123-45-67890");
  await business.getByLabel("상호").fill(`결제상호 ${tag}`);
  await business.getByLabel("대표자 이름").fill("김대표");
  await business.getByRole("button", { name: "사업자 정보 저장" }).click();
  await expect(business.getByRole("alert")).toContainText("사업자등록번호가 올바르지 않아요.");
  await business.getByLabel("사업자등록번호").fill("123-45-67891");
  await business.getByRole("button", { name: "사업자 정보 저장" }).click();
  await expect(page.getByText("사업자 정보를 저장했어요.")).toBeVisible({ timeout: 30_000 });
  await expect(business.getByRole("button", { name: "사업자 정보 수정" })).toBeVisible({ timeout: 30_000 });
  await expect(business.getByLabel("사업자등록번호")).toHaveValue("123-45-67891");
  await noOverflow(page);
  await page.goto(billing);
  await noOverflow(page);

  // 결제가 실패하는 카드를 등록한다(아직 낼 돈이 없어 바로 결제하지 않는다)
  await method.getByRole("button", { name: "테스트 카드 등록(결제 실패)" }).click();
  await expect(method).toContainText("테스트 카드(결제 실패) ****0002", { timeout: 30_000 });
  await expect(method.getByRole("button", { name: "지금 다시 결제" })).toHaveCount(0);

  // 웹훅: 서명이 없거나 틀리면 거절, 맞으면 반영, 재전송은 청구 1건
  const body = JSON.stringify({ customerKey, paymentId: `e2e_pay_${tag}_1`, amount: 9900, status: "failed", failureCode: "CARD_LIMIT_EXCEEDED" });
  const hook = (headers: Record<string, string>) => request.post("/api/billing/webhook", { data: body, headers });
  expect((await hook({})).status()).toBe(401);
  expect((await hook({ "x-mock-signature": sign(body, "wrong-secret") })).status()).toBe(401);
  expect((await hook({ "x-mock-signature": sign(body) })).status()).toBe(200);
  expect((await hook({ "x-mock-signature": sign(body) })).status()).toBe(200);
  const count = await client.from("invoices").select("id", { count: "exact", head: true }).eq("provider_payment_id", `e2e_pay_${tag}_1`);
  expect(count.count).toBe(1);

  // 유예(past_due): 배너와 안내, 그래도 주문 등록은 된다
  await page.goto(billing);
  await expect(plan).toContainText("결제 실패(유예 중)");
  await expect(plan).toContainText("결제에 실패했어요. 14일 안에 결제 수단을 바꿔 주세요.");
  await expect(banner("결제 수단 변경")).toContainText("14일 안에");
  await expect(orderLink(page)).toBeVisible();
  await expect(invoices).toContainText("결제 실패");

  // 유예가 끝난 상태(읽기 전용): 쓰기 버튼이 사라지고 안내가 바뀐다
  const ended = await client.from("subscriptions").update({ grace_until: new Date(Date.now() - 1000).toISOString() }).eq("store_id", storeId);
  expect(ended.error).toBeNull();
  const readOnly = await client.from("stores").update({ status: "read_only" }).eq("id", storeId);
  expect(readOnly.error).toBeNull();
  await page.goto(billing);
  await expect(banner("읽기 전용 상태예요")).toContainText("결제하기");
  await expect(orderLink(page)).toHaveCount(0);
  await expect(plan).toContainText("읽기 전용이에요. 결제하면 바로 다시 쓸 수 있어요.");
  await expect(method.getByRole("button", { name: "지금 다시 결제" })).toBeVisible();
  await page.goto(`/s/${slug}/books`);
  await expect(page.getByRole("link", { name: /도서 등록|새 도서/ })).toHaveCount(0);
  await page.goto(billing);

  // 슈퍼유저 A-05: 이 서점이 읽기 전용으로 보이고 청구 이력에 실패가 남는다
  const adminContext = await browser.newContext();
  const adminPage = await adminContext.newPage();
  await login(adminPage, "super@b-order.test", /\/admin\/stores$/);
  await adminPage.goto("/admin/billing");
  await expect(adminPage.getByRole("heading", { name: "구독·청구" })).toBeVisible();
  const row = adminPage.getByRole("table", { name: "서점별 결제 상태" }).getByRole("row", { name: new RegExp(storeName) });
  await expect(row).toContainText("읽기 전용");
  await expect(row).toContainText("테스트 카드(결제 실패)");
  await adminPage.goto(`/admin/stores/${storeId}`);
  await expect(adminPage.getByText(`결제상호 ${tag}`)).toBeVisible();
  await expect(adminPage.getByText("123-45-67891")).toBeVisible();
  await adminPage.goto("/admin/billing");
  await expect(adminPage.getByRole("table", { name: "청구 이력" }).getByRole("row", { name: new RegExp(storeName) }).first()).toContainText("결제 실패");
  await noOverflow(adminPage);
  await adminContext.close();

  // 결제가 안 되는 카드로는 다시 결제해도 읽기 전용이 유지된다
  await method.getByRole("button", { name: "지금 다시 결제" }).click();
  await expect(method).toContainText("결제하지 못했어요", { timeout: 30_000 });
  await page.goto(billing);
  await expect(banner("읽기 전용 상태예요")).toBeVisible();

  // 결제되는 카드로 바꾸면 바로 결제되고 정상으로 돌아온다
  await method.getByRole("button", { name: "테스트 카드 등록(결제 성공)" }).click();
  await expect(page.getByText("등록하고 결제했어요")).toBeVisible({ timeout: 30_000 });
  await expect(plan).toContainText("사용 중", { timeout: 30_000 });
  await expect(banner(/읽기 전용|결제에 실패/)).toHaveCount(0);
  await expect(orderLink(page)).toBeVisible();
  await expect(method).toContainText("테스트 카드 ****4242");
  await expect(invoices).toContainText("결제 완료");
  const after = await client.from("stores").select("status").eq("id", storeId).single();
  expect(after.data!.status).toBe("active");
  await noOverflow(page);
});

/** 로그인한 쪽의 쿠키로 내보내기 주소를 부른다 */
async function download(page: Page, slug: string) {
  return page.request.get(`/s/${slug}/export`);
}

function readZip(bytes: Buffer) {
  const files = unzipSync(new Uint8Array(bytes));
  return Object.fromEntries(Object.entries(files).map(([name, data]) => [name, strFromU8(data)]));
}

/** 다른 계정으로 내려받기를 시도한 결과. 리다이렉트는 따라가지 않는다. */
async function attempt(browser: Browser, email: string, home: RegExp, slug: string) {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await login(page, email, home);
    const response = await page.request.get(`/s/${slug}/export`, { maxRedirects: 0 });
    return { status: response.status(), zip: (response.headers()["content-type"] ?? "").includes("zip") };
  } finally {
    await context.close();
  }
}

test("E-05: 내보내기 ZIP(다른 서점 데이터 없음) → 해지 예약·철회 → 해지 후에도 내려받기", async ({ page, browser }, info) => {
  test.setTimeout(240_000);
  const { client, tag, email, slug, storeId, storeName } = await seedStore(info);
  const book = await client.from("books").insert([
    { store_id: storeId, book_code: "EB-B000001", title: `내보내기 책 ${tag}`, price: 10000 },
    { store_id: storeId, book_code: "EB-B000002", title: `내보내기 둘째 ${tag}`, price: 12000 },
  ]);
  expect(book.error).toBeNull();
  const customer = await client.from("customers").insert({ store_id: storeId, name: `내보내기 손님 ${tag}`, phone_normalized: "01055550000" });
  expect(customer.error).toBeNull();

  const staffEmail = `staff-${email}`;
  const staff = await client.auth.admin.createUser({ email: staffEmail, password: PASSWORD, email_confirm: true, user_metadata: { display_name: `직원${tag}` } });
  expect(staff.error).toBeNull();
  const member = await client.from("memberships").insert({ store_id: storeId, user_id: staff.data.user!.id, role: "staff" });
  expect(member.error).toBeNull();

  await login(page, email, new RegExp(`/s/${slug}$`));
  await page.goto(`/s/${slug}/settings/export`);
  await expect(page.getByRole("heading", { name: "내보내기·해지", level: 1 })).toBeVisible();
  await noOverflow(page);

  // ZIP: 여섯 종류의 CSV, 이 서점의 데이터만
  const link = page.getByRole("link", { name: "ZIP 파일 내려받기" });
  await expect(link).toHaveAttribute("href", `/s/${slug}/export`);
  const response = await download(page, slug);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("application/zip");
  expect(response.headers()["content-disposition"]).toContain(`b-order-${slug}`);
  const files = readZip(await response.body());
  expect(Object.keys(files).sort()).toEqual(["고객.csv", "도서.csv", "매입처반품.csv", "발주.csv", "입고.csv", "주문.csv", "판매.csv"].sort());
  expect(files["도서.csv"]).toContain(`내보내기 책 ${tag}`);
  expect(files["도서.csv"].trim().split("\r\n")).toHaveLength(3); // 머리글 + 2권
  expect(files["고객.csv"]).toContain(`내보내기 손님 ${tag}`);
  for (const [name, text] of Object.entries(files)) expect(text, `${name}에 다른 서점 데이터가 섞임`).not.toContain("OB-");
  const logged = await client.from("audit_logs").select("id", { count: "exact", head: true }).eq("store_id", storeId).eq("action", "store.export");
  expect(logged.count).toBeGreaterThanOrEqual(1);

  // 로그인하지 않았거나 다른 서점 대표면 받을 수 없다
  // test의 request 픽스처는 페이지와 쿠키를 나눠 쓰므로 빈 컨텍스트를 따로 만든다
  const anonymous = await playwrightRequest.newContext({ baseURL: info.project.use.baseURL });
  expect((await anonymous.get(`/s/${slug}/export`, { maxRedirects: 0 })).status()).toBe(401);
  await anonymous.dispose();
  expect(await attempt(browser, "owner-b@b-order.test", /\/s\/store-b$/, slug)).toEqual({ status: 403, zip: false });
  expect(await attempt(browser, staffEmail, new RegExp(`/s/${slug}$`), slug)).toEqual({ status: 403, zip: false });

  // 해지: 비밀번호가 틀리면 거절
  const cancel = page.getByRole("region", { name: "해지" });
  await cancel.getByLabel("내 비밀번호").fill("wrong-password");
  await cancel.getByRole("button", { name: "해지하기" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "해지", exact: true }).click();
  await expect(cancel.getByRole("alert")).toContainText("비밀번호가 올바르지 않아요.", { timeout: 30_000 });

  // 결제 기간이 남아 있으면 해지는 예약된다 → 서점은 계속 쓴다 → 철회
  await cancel.getByLabel("내 비밀번호").fill(PASSWORD);
  await cancel.getByRole("button", { name: "해지하기" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "해지", exact: true }).click();
  await expect(page.getByText("해지를 예약했어요.")).toBeVisible({ timeout: 30_000 });
  await expect(cancel).toContainText("해지가 예약돼 있어요.");
  await expect(page.getByRole("status").filter({ hasText: "해지가 예약돼 있어요." }).first()).toBeVisible();
  await page.goto(`/s/${slug}/books`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.goto(`/s/${slug}/settings/export`);
  await cancel.getByRole("button", { name: "해지 예약 취소" }).click();
  await expect(page.getByText("해지 예약을 취소했어요.")).toBeVisible({ timeout: 30_000 });
  await expect(cancel.getByLabel("내 비밀번호")).toBeVisible();

  // 결제 기간이 끝난 서점은 해지하면 바로 닫히고, 해지 화면 대신 L-05에서 내려받는다(보관 90일)
  const ended = await client.from("subscriptions").update({ current_period_end: new Date(Date.now() - 1000).toISOString() }).eq("store_id", storeId);
  expect(ended.error).toBeNull();
  await page.reload();
  await cancel.getByLabel("내 비밀번호").fill(PASSWORD);
  await cancel.getByRole("button", { name: "해지하기" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "해지", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/s/${slug}$`), { timeout: 30_000 });
  await expect(page.getByRole("heading", { name: storeName })).toBeVisible();
  await expect(page.getByText("지금은 이용할 수 없는 서점이에요.")).toBeVisible();
  const closed = await client.from("stores").select("status, closed_at").eq("id", storeId).single();
  expect(closed.data!.status).toBe("closed");
  expect(closed.data!.closed_at).not.toBeNull();
  await noOverflow(page);

  const archive = page.getByRole("link", { name: "ZIP 파일 내려받기" });
  await expect(archive).toBeVisible();
  const afterClose = await download(page, slug);
  expect(afterClose.status()).toBe(200);
  expect(readZip(await afterClose.body())["도서.csv"]).toContain(`내보내기 책 ${tag}`);
  expect(await attempt(browser, "owner-b@b-order.test", /\/s\/store-b$/, slug)).toEqual({ status: 403, zip: false });
  expect((await afterClose.headers())["content-type"]).toContain("zip");
});

test("구독 행이 없는 서점(슈퍼유저가 만든 파일럿·시드)도 E-04·E-05·A-02가 열린다", async ({ page, browser }) => {
  // 서점 A는 구독 행도 사업자 정보도 없다. 읽기만 하고 바꾸지 않는다(다른 테스트와 같은 서점을 쓴다).
  await login(page, "owner-a@b-order.test", /\/s\/store-a$/);
  await page.goto("/s/store-a/settings/billing");
  await expect(page.getByRole("heading", { name: "요금제·사용량·결제", level: 1 })).toBeVisible();
  await expect(page.getByRole("region", { name: "현재 요금제" })).toContainText("프로");
  await expect(page.getByRole("region", { name: "결제 수단" })).toContainText("등록한 결제 수단이 없어요.");
  await expect(page.getByRole("link", { name: "매장 정보에서 입력" })).toBeVisible();
  await expect(page.getByRole("region", { name: "청구서" })).toContainText("아직 청구서가 없어요.");
  await noOverflow(page);
  await page.goto("/s/store-a/settings/export");
  await expect(page.getByRole("heading", { name: "내보내기·해지", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "ZIP 파일 내려받기" })).toBeVisible();

  const context = await browser.newContext();
  const admin = await context.newPage();
  await login(admin, "super@b-order.test", /\/admin\/stores$/);
  const stores = await db().from("stores").select("id").eq("slug", "store-a").single();
  await admin.goto(`/admin/stores/${stores.data!.id}`);
  await expect(admin.getByRole("heading", { name: "서점 A", level: 1 })).toBeVisible();
  await expect(admin.getByText("아직 입력하지 않았어요.")).toBeVisible();
  await context.close();
});

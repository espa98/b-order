// seed.sql이 적용된 로컬 Supabase가 필요하다. 실행할 때마다 새 도서·고객·주문을 만든다.
// 도서 제목에 "서점"·"책방"을 넣지 않는다(storefront.spec 검색 건수).
import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page, type TestInfo } from "@playwright/test";

const PASSWORD = "seed-only-Pass!2026";
const STORE_A = "a0000000-0000-4000-8000-00000000000a";

test.beforeEach(async ({ page }) => {
  await page.route("https://image.yes24.com/**", (route) => route.abort());
});

/** 테스트마다 겹치지 않는 번호 */
const stamp = (info: TestInfo) => `${Date.now()}${info.project.name === "desktop" ? 1 : 2}${info.workerIndex}`.slice(-8);

async function login(page: Page, email = "staff-a@b-order.test") {
  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "로그인" }).click();
  await expect(page).toHaveURL(/\/s\/store-a$/);
}

/** 화면을 거치지 않고 재고 0인 새 도서를 만든다 */
async function createBook(title: string) {
  process.loadEnvFile(".env.local");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  expect(["localhost", "127.0.0.1"]).toContain(new URL(url).hostname);
  const client = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  await client.auth.signInWithPassword({ email: "staff-a@b-order.test", password: PASSWORD });
  const { data, error } = await client.rpc("create_book", { p_store: STORE_A, p_book: { title, price: 10000 } });
  expect(error).toBeNull();
  return (data as { book_code: string }[])[0].book_code;
}

const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

/** M-02로 새 고객을 만들어 고른다 */
async function newCustomer(page: Page, name: string, phone: string) {
  await page.getByRole("button", { name: "+ 새 고객" }).click();
  const dialog = page.getByRole("dialog", { name: "새 고객" });
  await dialog.getByLabel("이름").fill(name);
  await dialog.getByLabel("연락처").fill(phone);
  await dialog.getByRole("button", { name: "저장" }).click();
  await expect(dialog).toHaveCount(0);
}

/** O-02에 도서가 담긴 상태에서 등록하고 O-03으로 간다 */
async function submitOrder(page: Page) {
  await page.getByRole("button", { name: "주문 등록", exact: true }).click();
  // 토스트는 3초 뒤 사라지므로 먼저 확인한다
  const toast = page.getByText(/주문 OB-\d{6}-\d+이 등록됐어요/);
  const announced = await toast.innerText({ timeout: 15_000 });
  // dev 서버는 상세를 처음 열 때 컴파일이 느리다
  await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  const orderNo = await page.getByRole("heading", { level: 1 }).innerText();
  expect(announced).toContain(orderNo);
  return orderNo;
}

const statusOf = (page: Page) => page.locator("header").filter({ has: page.getByRole("heading", { level: 1 }) });

test("UF-07: 랜딩 검색 → [주문] → 새 고객 → 주문 등록", async ({ page }, info) => {
  test.slow();
  const n = stamp(info);
  const title = `E2E주문 ${n}`;
  const code = await createBook(title);
  await login(page);

  await page.getByLabel("도서 검색").fill(title);
  await page.getByRole("button", { name: "검색", exact: true }).click();
  // dev 서버에서는 화면이 준비(하이드레이션)되기 전의 클릭이 버려질 수 있어 이동할 때까지 다시 누른다
  const orderButton = page.getByRole("button", { name: "주문", exact: true });
  await expect(async () => {
    if (page.url().includes("/search")) await orderButton.click({ timeout: 2_000 });
    await expect(page).toHaveURL(new RegExp(`/orders/new\\?book=${code}`), { timeout: 10_000 });
  }).toPass({ timeout: 40_000 });
  const items = page.getByRole("list", { name: "주문 품목" });
  await expect(items).toContainText(code);
  await expect(items).toContainText("가용 0 · 등록하면 입고대기");

  // 바코드를 다시 찍으면 수량 +1
  const scan = page.getByLabel("바코드·도서 코드·ISBN·제목");
  await scan.fill(code);
  await scan.press("Enter");
  await expect(items.locator("output")).toHaveText("2");
  await expect(page.getByText("합계 2권")).toContainText("20,000원");
  await noOverflow(page);

  await newCustomer(page, `손님${n}`, `010${n}`);
  const orderNo = await submitOrder(page);
  expect(orderNo).toMatch(/^OB-\d{6}-\d{3,}$/);
  await expect(statusOf(page).getByText("입고대기", { exact: true })).toBeVisible();
  await noOverflow(page);

  // 빠른 검색: 주문번호, 연락처 뒤 4자리
  await page.goto("/s/store-a/dashboard");
  const quick = page.getByLabel("도서·주문·고객 빠른 검색");
  await quick.fill(orderNo);
  await quick.press("Enter");
  await expect(page.getByRole("heading", { name: orderNo })).toBeVisible({ timeout: 30_000 });

  // 목록: 상태 탭 건수와 검색
  await page.goto(`/s/store-a/orders?q=${orderNo}`);
  const tabs = page.getByRole("navigation", { name: "상태 탭" });
  await expect(tabs.getByRole("link", { name: "전체 1", exact: true })).toBeVisible();
  await expect(tabs.getByRole("link", { name: "입고대기 1", exact: true })).toBeVisible();
  const phone = page.viewportSize()!.width < 768;
  const list = phone ? page.getByRole("list", { name: "주문 카드" }) : page.getByRole("table", { name: "주문 목록" });
  await expect(list).toContainText(`손님${n}`);
  await noOverflow(page);
});

test("UF-07: 서점에 없는 책은 간이 등록부터", async ({ page }) => {
  await login(page);
  // 목 예스24의 "서점에 없는 책". 저장하지 않는다(storefront.spec이 미등록 상태를 쓴다).
  await page.goto("/s/store-a/orders/new?isbn=9791100000998");
  const register = page.getByRole("region", { name: "간이 도서 등록" });
  await expect(register).toContainText("서점에 없는 책이에요. 판매가만 넣고 등록할까요?", { timeout: 30_000 });
  await expect(register.getByLabel("판매가(원)")).toHaveValue("22000");
});

test("UF-09: 입고 → 예약 → 수령가능 → 완료, 직원에게 반품 버튼 없음, 대표는 반품", async ({ page, browser }, info) => {
  test.slow();
  const n = stamp(info);
  const code = await createBook(`E2E흐름 ${n}`);
  await login(page);
  await page.goto(`/s/store-a/orders/new?book=${code}`);
  await newCustomer(page, `흐름${n}`, `011${n}`);
  const orderNo = await submitOrder(page);
  const orderUrl = page.url();
  await expect(statusOf(page).getByText("입고대기", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "수령가능으로" })).toBeDisabled();

  // 발주 정보 인라인 편집
  const purchase = page.getByRole("form", { name: "발주 정보" });
  await purchase.getByLabel("매입처").selectOption({ label: "한빛총판" });
  await purchase.getByLabel("발주일").fill("2026-12-04");
  await purchase.getByRole("button", { name: "발주 저장" }).click();
  await expect(page.getByRole("region", { name: "처리 이력" })).toContainText("발주 정보 입력");
  await noOverflow(page);

  // K-05 입고 → M-08 예약
  await page.goto(`/s/store-a/receipts/new?book=${code}`);
  await page.getByLabel("매입처", { exact: true }).selectOption({ label: "한빛총판" });
  await page.getByLabel("명세서 번호").fill("INV-E2E");
  await page.getByRole("button", { name: "입고 저장" }).click();
  const waiting = page.getByRole("dialog", { name: /기다리는 주문 1건/ });
  await expect(waiting).toContainText(orderNo);
  await expect(waiting.getByRole("checkbox")).toBeChecked();
  await waiting.getByRole("button", { name: "예약하기" }).click();
  await expect(page.getByText("1권 예약했어요.")).toBeVisible();

  // 확인 → 수령가능(M-06) → 완료(M-04)
  await page.goto(orderUrl);
  await expect(statusOf(page).getByText("확인", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "수령가능으로" }).click();
  const message = page.getByRole("dialog", { name: "수령 안내 문구" });
  await expect(message.getByLabel("안내 문구")).toHaveValue(new RegExp(`흐름${n}.*E2E흐름 ${n}`));
  await message.getByRole("button", { name: "닫기" }).click();
  await page.getByRole("button", { name: "완료", exact: true }).click();
  const done = page.getByRole("dialog", { name: "주문 완료" });
  await expect(done.getByLabel("받은 금액(원)")).toHaveValue("10000");
  await done.getByLabel("결제 수단").selectOption("cash");
  await done.getByRole("button", { name: "판매 완료" }).click();
  await expect(statusOf(page).getByText("완료", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "결제" })).toContainText("현금");
  await expect(page.getByRole("button", { name: "반품" })).toHaveCount(0); // 직원
  await noOverflow(page);

  // 대표: M-05 판매 반품
  const context = await browser.newContext({ viewport: page.viewportSize() });
  const owner = await context.newPage();
  await login(owner, "owner-a@b-order.test");
  await owner.goto(orderUrl);
  await owner.getByRole("button", { name: "반품", exact: true }).click();
  const dialog = owner.getByRole("dialog", { name: "판매 반품" });
  await dialog.getByLabel("반품 수량").fill("1");
  await expect(dialog.getByLabel("재입고 수량")).toHaveValue("1");
  await expect(dialog.getByLabel("환불 금액(원)")).toHaveValue("10000");
  await dialog.getByLabel("반품 사유").fill("단순 변심");
  await dialog.getByRole("button", { name: "반품 저장" }).click();
  await expect(statusOf(owner).getByText("반품", { exact: true })).toBeVisible();

  // 고객 상세: 주문 이력, 대표만 병합
  await owner.getByRole("link", { name: "고객 상세" }).click();
  await expect(owner.getByRole("table", { name: "주문 이력" })).toContainText(orderNo, { timeout: 30_000 });
  await expect(owner.getByRole("button", { name: "병합" })).toBeVisible();
  await noOverflow(owner);
  await context.close();
});

test("UF-10: 입고 전 판매(M-04 → M-03), 취소(M-07)", async ({ page }, info) => {
  test.slow();
  const n = stamp(info);
  const code = await createBook(`E2E선판매 ${n}`);
  await login(page);
  await page.goto(`/s/store-a/orders/new?book=${code}`);
  await newCustomer(page, `선판매${n}`, `016${n}`);
  await submitOrder(page);

  await page.getByRole("button", { name: "완료 (입고 전 판매)" }).click();
  await page.getByRole("dialog", { name: "주문 완료" }).getByRole("button", { name: "판매 완료" }).click();
  const confirm = page.getByRole("dialog", { name: "입고 전 판매 확인" });
  await expect(confirm).toContainText("보유 0 → -1");
  await noOverflow(page);
  await confirm.getByRole("button", { name: "그래도 판매" }).click();
  await expect(statusOf(page).getByText("완료", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "결제" })).toContainText("예");
  await page.goto(`/s/store-a/books/${code}`);
  await expect(page.getByText("미입고 판매 1권")).toBeVisible();

  // 취소: 사유를 골라야 하고, 중복 고객 번호는 기존 고객을 고른다
  await page.goto(`/s/store-a/orders/new?book=${code}`);
  await page.getByRole("button", { name: "+ 새 고객" }).click();
  const dialog = page.getByRole("dialog", { name: "새 고객" });
  await dialog.getByLabel("이름").fill("다른이름");
  await dialog.getByLabel("연락처").fill(`016${n}`);
  await dialog.getByRole("button", { name: "저장" }).click();
  await expect(dialog.getByText(`이미 등록된 손님이에요: 선판매${n}`)).toBeVisible();
  await dialog.getByRole("button", { name: `선판매${n} 고객 선택` }).click();
  await submitOrder(page);
  await page.getByRole("button", { name: "주문 취소" }).click();
  const cancel = page.getByRole("dialog", { name: "주문 취소" });
  await expect(cancel.getByRole("button", { name: "취소 확정" })).toBeDisabled();
  await cancel.getByLabel("취소 사유").selectOption("고객 요청");
  await cancel.getByRole("button", { name: "취소 확정" }).click();
  await expect(statusOf(page).getByText("취소", { exact: true })).toBeVisible();
  await expect(page.getByRole("group", { name: "주문 처리" })).toHaveCount(0);
});

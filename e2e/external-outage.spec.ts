// S-11: Gemini·예스24 키가 무효여도 주문 등록(매장 도서·수기)·상태 변경·완료는 정상이다 (NFR-08, C-06).
// playwright.config.ts의 두 번째 서버(3001)는 같은 앱을 예스24·Gemini 키만 무효로 바꿔 띄운다.
// 목 서버가 키가 틀린 요청에 401을 돌려주므로, 외부 호출은 모두 실패한다.
// seed.sql이 적용된 로컬 Supabase가 필요하다. 도서 제목에 "서점"·"책방"을 넣지 않는다(storefront.spec 검색 건수).
import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page, type TestInfo } from "@playwright/test";

test.use({ baseURL: "http://localhost:3001" });

const PASSWORD = "seed-only-Pass!2026";
const STORE_A = "a0000000-0000-4000-8000-00000000000a";

const stamp = (info: TestInfo) => `${Date.now()}${info.project.name === "desktop" ? 3 : 4}${info.workerIndex}`.slice(-8);
const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
const statusOf = (page: Page) => page.locator("header").filter({ has: page.getByRole("heading", { level: 1 }) });

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("이메일").fill("staff-a@b-order.test");
  await page.getByLabel("비밀번호", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "로그인" }).click();
  await expect(page).toHaveURL(/\/s\/store-a$/, { timeout: 30_000 });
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

async function newCustomer(page: Page, name: string, phone: string) {
  await page.getByRole("button", { name: "+ 새 고객" }).click();
  const dialog = page.getByRole("dialog", { name: "새 고객" });
  await dialog.getByLabel("이름").fill(name);
  await dialog.getByLabel("연락처").fill(phone);
  await dialog.getByRole("button", { name: "저장" }).click();
  await expect(dialog).toHaveCount(0);
}

async function submitOrder(page: Page) {
  await page.getByRole("button", { name: "주문 등록", exact: true }).click();
  await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  return page.getByRole("heading", { level: 1 }).innerText();
}

test("S-11: 예스24·AI 키가 무효여도 주문 등록(매장 도서·수기) → 입고 → 수령가능 → 완료", async ({ page }, info) => {
  test.slow();
  const n = stamp(info);
  const title = `E2E장애 ${n}`;
  const code = await createBook(title);
  await login(page);

  // 외부 서비스가 실제로 막혀 있다: 예스24 검색과 AI 검색 모두 실패 안내
  await page.goto("/s/store-a/orders/new");
  await page.getByLabel("바코드·도서 코드·ISBN·제목").fill("오후");
  await page.getByRole("button", { name: "예스24 검색" }).click();
  await expect(page.getByText("도서 정보를 불러오지 못했어요.")).toBeVisible({ timeout: 30_000 });
  await page.goto(`/s/store-a/ai-search?q=${encodeURIComponent(`책 추천 ${n}`)}`);
  await expect(page.getByRole("alert").filter({ hasText: "지금은 AI 검색이 어려워요" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("link", { name: "일반 검색으로 보기" })).toBeVisible();

  // 매장에 있는 도서는 일반 검색으로 찾고, 그대로 주문을 등록한다
  await page.goto(`/s/store-a/search?q=${encodeURIComponent(title)}`);
  await expect(page.getByText(title).first()).toBeVisible({ timeout: 30_000 });
  await page.goto(`/s/store-a/orders/new?book=${code}`);
  await expect(page.getByRole("list", { name: "주문 품목" })).toContainText(code);
  await newCustomer(page, `장애${n}`, `017${n}`);
  const orderNo = await submitOrder(page);
  expect(orderNo).toMatch(/^OB-\d{6}-\d{3,}$/);
  await expect(statusOf(page).getByText("입고대기", { exact: true })).toBeVisible();
  const orderUrl = page.url();
  await noOverflow(page);

  // 수기 등록: 직접 입력한 도서를 담아 주문한다
  await page.goto("/s/store-a/orders/new");
  await page.getByRole("button", { name: "직접 입력" }).click();
  const register = page.getByRole("region", { name: "간이 도서 등록" });
  await register.getByLabel("제목").fill(`E2E수기 ${n}`);
  await register.getByLabel("판매가(원)").fill("8000");
  await register.getByRole("button", { name: "등록하고 담기" }).click();
  await expect(page.getByRole("list", { name: "주문 품목" })).toContainText(`E2E수기 ${n}`, { timeout: 30_000 });
  await newCustomer(page, `수기${n}`, `018${n}`);
  expect(await submitOrder(page)).toMatch(/^OB-\d{6}-\d{3,}$/);
  await expect(statusOf(page).getByText("입고대기", { exact: true })).toBeVisible();

  // 입고 → 예약 → 수령가능 → 완료 (상태 변경)
  await page.goto(`/s/store-a/receipts/new?book=${code}`);
  await page.getByLabel("매입처", { exact: true }).selectOption({ label: "한빛총판" });
  await page.getByLabel("명세서 번호").fill("INV-E2E");
  await page.getByRole("button", { name: "입고 저장" }).click();
  const waiting = page.getByRole("dialog", { name: /기다리는 주문 \d+건/ });
  await expect(waiting).toContainText(orderNo);
  await waiting.getByRole("button", { name: "예약하기" }).click();
  await expect(page.getByText(/\d+권 예약했어요\./)).toBeVisible();

  await page.goto(orderUrl);
  await expect(statusOf(page).getByText("확인", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "수령가능으로" }).click();
  const message = page.getByRole("dialog", { name: "수령 안내 문구" });
  await expect(message.getByLabel("안내 문구")).toHaveValue(new RegExp(`장애${n}.*${title}`));
  await message.getByRole("button", { name: "닫기" }).click();
  await page.getByRole("button", { name: "완료", exact: true }).click();
  const done = page.getByRole("dialog", { name: "주문 완료" });
  await done.getByLabel("결제 수단").selectOption("cash");
  await done.getByRole("button", { name: "판매 완료" }).click();
  await expect(statusOf(page).getByText("완료", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "결제" })).toContainText("현금");
  await noOverflow(page);
});

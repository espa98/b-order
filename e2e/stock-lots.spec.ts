// 매입율별 재고: 입고(정가·매입율·단가·매입금액) → 도서 상세 매입율별 재고 → 완료할 때 매입율 선택.
// seed.sql이 적용된 로컬 Supabase가 필요하다. 실행할 때마다 새 도서·고객·주문을 만든다.
// 도서 제목에 "서점"·"책방"을 넣지 않는다(storefront.spec 검색 건수).
import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page, type TestInfo } from "@playwright/test";

const PASSWORD = "seed-only-Pass!2026";
const STORE_A = "a0000000-0000-4000-8000-00000000000a";

const stamp = (info: TestInfo) => `${Date.now()}${info.project.name === "desktop" ? 1 : 2}${info.workerIndex}`.slice(-8);

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("이메일").fill("staff-a@b-order.test");
  await page.getByLabel("비밀번호", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "로그인" }).click();
  await expect(page).toHaveURL(/\/s\/store-a$/);
}

/** 화면을 거치지 않고 정가 10,000원, 재고 0인 새 도서를 만든다 */
async function createBook(title: string) {
  process.loadEnvFile(".env.local");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  expect(["localhost", "127.0.0.1"]).toContain(new URL(url).hostname);
  const client = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  await client.auth.signInWithPassword({ email: "staff-a@b-order.test", password: PASSWORD });
  const { data, error } = await client.rpc("create_book", { p_store: STORE_A, p_book: { title, price: 10000, list_price: 10000 } });
  expect(error).toBeNull();
  return (data as { book_code: string }[])[0].book_code;
}

const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

test("매입율이 다른 입고 → 매입율별 재고 → 판매할 매입율 선택", async ({ page }, info) => {
  test.slow();
  const n = stamp(info);
  const code = await createBook(`E2E매입율 ${n}`);
  await login(page);

  // K-05: 같은 도서를 65%·70%로 나눠 입고
  await page.goto(`/s/store-a/receipts/new?book=${code}`);
  await page.getByLabel("매입처", { exact: true }).selectOption({ label: "한빛총판" });
  await page.getByLabel("명세서 번호").fill(`INV-${n}`);
  const items = page.getByRole("list", { name: "입고 품목" });
  await expect(items).toContainText("10,000원"); // 정가
  await items.getByLabel("매입율(%)").fill("65");
  await expect(items.getByRole("status", { name: "단가" })).toHaveText("6,500원");
  await items.getByLabel("수량").fill("2");
  await expect(items.getByRole("status", { name: "매입금액" })).toHaveText("13,000원");
  await items.getByRole("button", { name: `${code} 다른 매입율 추가` }).click();
  await items.getByLabel("매입율(%)").nth(1).fill("70");
  await expect(items.getByRole("status", { name: "단가" }).nth(1)).toHaveText("7,000원");
  await expect(page.getByText("합계 3권 · 매입금액 20,000원")).toBeVisible();
  await noOverflow(page);
  await page.getByRole("button", { name: "입고 저장" }).click();
  await expect(page.getByText("입고를 저장했어요. 총 3권")).toBeVisible();

  // K-03: 매입율별 재고
  await page.goto(`/s/store-a/books/${code}`);
  const lots = page.getByRole("list", { name: "매입율별 재고" });
  await expect(lots).toContainText("65% 2권", { timeout: 30_000 });
  await expect(lots).toContainText("70% 1권");

  // 주문 → 완료(M-04)에서 매입율 선택
  await page.goto(`/s/store-a/orders/new?book=${code}`);
  await page.getByRole("button", { name: "+ 새 고객" }).click();
  const customer = page.getByRole("dialog", { name: "새 고객" });
  await customer.getByLabel("이름").fill(`매입율${n}`);
  // 바깥을 눌러도 등록 창은 닫히지 않는다
  await page.mouse.click(5, 5);
  await expect(customer).toBeVisible();
  await customer.getByLabel("연락처").fill(`017${n}`);
  await customer.getByRole("button", { name: "저장" }).click();
  await expect(customer).toHaveCount(0);
  await page.getByRole("button", { name: "주문 등록", exact: true }).click();
  await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}$/, { timeout: 30_000 });

  await page.getByRole("button", { name: "완료", exact: true }).click();
  const done = page.getByRole("dialog", { name: "주문 완료" });
  await expect(done.getByLabel(/^65% · 보유 2/)).toHaveValue("1"); // 보유가 있는 로트부터
  await done.getByLabel(/^65% · 보유 2/).fill("0");
  await expect(done.getByRole("button", { name: "판매 완료" })).toBeDisabled();
  await done.getByLabel(/^70% · 보유 1/).fill("1");
  await expect(done.getByText("고른 수량 1 / 주문 수량 1")).toBeVisible();
  await noOverflow(page);
  await done.getByRole("button", { name: "판매 완료" }).click();
  await expect(page.getByText("판매가 완료됐어요.")).toBeVisible();

  await page.goto(`/s/store-a/books/${code}`);
  await expect(lots).toContainText("65% 2권", { timeout: 30_000 });
  await expect(lots).not.toContainText("70%");
});

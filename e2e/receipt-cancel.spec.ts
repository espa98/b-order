// K-10 입고 전표 취소 → 이 내용으로 다시 등록. seed.sql이 적용된 로컬 Supabase가 필요하다.
// 실행할 때마다 새 도서·전표를 만든다. 도서 제목에 "서점"·"책방"을 넣지 않는다(storefront.spec 검색 건수).
import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page, type TestInfo } from "@playwright/test";

const PASSWORD = "seed-only-Pass!2026";
const STORE_A = "a0000000-0000-4000-8000-00000000000a";

const stamp = (info: TestInfo) => `${Date.now()}${info.project.name === "desktop" ? 1 : 2}${info.workerIndex}`.slice(-8);

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "로그인" }).click();
  await expect(page).toHaveURL(/\/s\/store-a$/);
}

/** 화면을 거치지 않고 정가 10,000원 도서를 만들어 매입율 65%로 3권 입고한다 */
async function bookWithReceipt(title: string) {
  process.loadEnvFile(".env.local");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  expect(["localhost", "127.0.0.1"]).toContain(new URL(url).hostname);
  const client = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  await client.auth.signInWithPassword({ email: "staff-a@b-order.test", password: PASSWORD });
  const book = await client.rpc("create_book", { p_store: STORE_A, p_book: { title, price: 10000, list_price: 10000 } });
  expect(book.error).toBeNull();
  const { id, book_code: code } = (book.data as { id: string; book_code: string }[])[0];
  const supplier = await client.from("suppliers").select("id").eq("store_id", STORE_A).eq("name", "한빛총판").single();
  const receipt = await client.rpc("receive_stock", {
    p_store: STORE_A, p_supplier: supplier.data!.id, p_idem_key: crypto.randomUUID(),
    p_items: [{ book_id: id, qty: 3, purchase_rate: 65 }],
  });
  expect(receipt.error).toBeNull();
  return { code, receiptId: (receipt.data as { receipt_id: string }).receipt_id };
}

const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

test("대표: 입고 전표 취소 → 이 내용으로 다시 등록, 직원에게는 취소 버튼이 없다", async ({ page, browser }, info) => {
  test.slow();
  const n = stamp(info);
  const { code, receiptId } = await bookWithReceipt(`E2E전표취소 ${n}`);

  // 직원: 상세는 보이지만 취소 버튼은 없다
  await login(page, "staff-a@b-order.test");
  await page.goto(`/s/store-a/receipts/${receiptId}`);
  await expect(page.getByRole("table", { name: "입고 품목" })).toContainText("65%", { timeout: 30_000 });
  await expect(page.getByRole("button", { name: "전표 취소" })).toHaveCount(0);

  const context = await browser.newContext({ viewport: page.viewportSize() });
  const owner = await context.newPage();
  await login(owner, "owner-a@b-order.test");
  await owner.goto(`/s/store-a/receipts/${receiptId}`);
  const items = owner.getByRole("table", { name: "입고 품목" });
  await expect(items).toContainText("6,500원", { timeout: 30_000 });
  await expect(items).toContainText("19,500원");
  await noOverflow(owner);

  await owner.getByRole("button", { name: "전표 취소" }).click();
  const dialog = owner.getByRole("dialog", { name: "입고 전표 취소" });
  await expect(dialog.getByRole("list", { name: "취소 후 보유" })).toContainText("보유 3 → 0");
  await expect(dialog.getByRole("button", { name: "전표 취소" })).toBeDisabled(); // 사유 필수
  await dialog.getByLabel("취소 사유 (필수)").fill("매입율 잘못 입력");
  await dialog.getByRole("button", { name: "전표 취소" }).click();
  await expect(owner.getByText("취소한 전표예요. 재고는 되돌렸어요.")).toBeVisible();
  await expect(owner.getByText(/사유: 매입율 잘못 입력/)).toBeVisible();

  // 목록에 취소 표시
  await owner.goto("/s/store-a/receipts");
  await expect(owner.getByRole("table", { name: "입고 전표" })).toContainText("취소");

  // 다시 등록: 매입처·품목·매입율이 채워져 있다
  await owner.goto(`/s/store-a/receipts/${receiptId}`);
  await owner.getByRole("link", { name: "이 내용으로 다시 등록" }).click();
  await expect(owner).toHaveURL(new RegExp(`/receipts/new\\?from=${receiptId}`));
  const lines = owner.getByRole("list", { name: "입고 품목" });
  await expect(lines).toContainText(code);
  await expect(lines.getByLabel("수량")).toHaveValue("3");
  await expect(lines.getByLabel("매입율(%)")).toHaveValue("65");
  await expect(owner.getByLabel("매입처", { exact: true })).not.toHaveValue("");
  await lines.getByLabel("매입율(%)").fill("60");
  await expect(lines.getByRole("status", { name: "매입금액" })).toHaveText("18,000원");
  await owner.getByLabel("명세서 번호").fill("INV-E2E");
  await owner.getByRole("button", { name: "입고 저장" }).click();
  await expect(owner.getByText("입고를 저장했어요. 총 3권")).toBeVisible();

  await owner.goto(`/s/store-a/books/${code}`);
  const lots = owner.getByRole("list", { name: "매입율별 재고" });
  await expect(lots).toContainText("60% 3권", { timeout: 30_000 });
  await expect(lots).not.toContainText("65%");
  await context.close();
});

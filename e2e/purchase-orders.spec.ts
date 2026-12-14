// K-14~16 발주서: 직원이 고객 주문 없이 작성 → 확정 → PDF. seed.sql이 적용된 로컬 Supabase가 필요하다.
// 실행할 때마다 새 도서·매입처를 만든다. 도서 제목에 "서점"·"책방"을 넣지 않는다(storefront.spec 검색 건수).
import { writeFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page, type TestInfo } from "@playwright/test";

const PASSWORD = "seed-only-Pass!2026";
const STORE_A = "a0000000-0000-4000-8000-00000000000a";

const stamp = (info: TestInfo) => `${Date.now()}${info.project.name === "desktop" ? 1 : 2}${info.workerIndex}`.slice(-8);

async function login(page: Page, email: string, slug: string) {
  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "로그인" }).click();
  await expect(page).toHaveURL(new RegExp(`/s/${slug}$`));
}

async function createBook(title: string, isbn13: string) {
  process.loadEnvFile(".env.local");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  expect(["localhost", "127.0.0.1"]).toContain(new URL(url).hostname);
  const client = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  await client.auth.signInWithPassword({ email: "staff-a@b-order.test", password: PASSWORD });
  const { data, error } = await client.rpc("create_book", { p_store: STORE_A, p_book: { title, isbn13, price: 9000, list_price: 10000 } });
  expect(error).toBeNull();
  return (data as { book_code: string }[])[0].book_code;
}

const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

test("직원: 보충 발주서 작성 → 확정 → PDF, 다른 사람은 열 수 없다", async ({ page, browser }, info) => {
  test.slow();
  const n = stamp(info);
  const code = await createBook(`E2E발주 ${n}`, `97911${n}`);
  await login(page, "staff-a@b-order.test", "store-a");

  await page.goto("/s/store-a/purchase-orders/new");
  await page.getByRole("button", { name: "+ 새 매입처" }).click();
  const supplier = page.getByRole("dialog", { name: "매입처 등록" });
  await supplier.getByLabel("이름").fill(`E2E총판 ${n}`);
  await supplier.getByLabel("담당자").fill("김담당");
  await supplier.getByLabel("팩스").fill("02-000-0000");
  await supplier.getByRole("button", { name: "저장" }).click();
  await expect(page.getByRole("group", { name: "매입처 정보" })).toContainText("팩스 02-000-0000");

  await page.getByLabel("품목 (바코드·도서 코드·ISBN·제목)").fill(code);
  await page.getByRole("button", { name: "담기" }).click();
  const lines = page.getByRole("list", { name: "발주 품목" });
  await expect(lines).toContainText("10,000원"); // 정가
  await lines.getByLabel("발주수량").fill("3");
  await lines.getByLabel("항목 메모 (발주서에 인쇄)").fill("양장본으로 부탁드려요");
  await expect(page.getByText("품목 1종 · 수량 3권 · 정가 합계 30,000원")).toBeVisible();
  await page.getByLabel("요청 메모 (발주서에 인쇄)").fill("이번 주 안에 보내 주세요");
  await noOverflow(page);
  await page.getByRole("button", { name: "발주 확정" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "확정" }).click();

  await expect(page).toHaveURL(/\/purchase-orders\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  const table = page.getByRole("table", { name: "발주 품목" });
  await expect(table).toContainText(`97911${n}`);
  await expect(table).toContainText("양장본으로 부탁드려요");
  await expect(page.getByRole("link", { name: "수정" })).toHaveCount(0);
  await noOverflow(page);

  const href = (await page.getByRole("link", { name: "PDF 내려받기" }).getAttribute("href"))!;
  const response = await page.request.get(href);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("application/pdf");
  expect(response.headers()["content-disposition"]).toContain("attachment");
  const pdf = await response.body();
  expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  await writeFile(info.outputPath("purchase-order.pdf"), pdf);

  // 목록: 도서 코드로 찾는다
  await page.goto(`/s/store-a/purchase-orders?q=${code}`);
  await expect(page.getByRole("table", { name: "발주 목록" })).toContainText(`E2E총판 ${n}`);

  // 다른 서점 직원과 방문자는 PDF를 받지 못한다
  for (const email of ["staff-b@b-order.test", null]) {
    const context = await browser.newContext();
    const other = await context.newPage();
    if (email) await login(other, email, "store-b");
    const blocked = await other.request.get(href);
    expect(blocked.headers()["content-type"]).not.toContain("pdf");
    await context.close();
  }
});

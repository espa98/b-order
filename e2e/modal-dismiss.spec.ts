// 등록·수정 창은 바깥 클릭·Esc로 닫히지 않고, 창 안의 닫기(X)·저장 버튼으로만 닫힌다.
// seed.sql이 적용된 로컬 Supabase가 필요하다. 저장하지 않는다.
import { expect, test, type Page } from "@playwright/test";

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("이메일").fill("owner-a@b-order.test");
  await page.getByLabel("비밀번호", { exact: true }).fill("seed-only-Pass!2026");
  await page.getByRole("button", { name: "로그인" }).click();
  await expect(page).toHaveURL(/\/s\/store-a$/);
}

/** 바깥 클릭·Esc를 해도 창과 입력값이 남는지 본 뒤 닫기(X)로 닫는다 */
async function staysOpen(page: Page, dialogName: string, field: string) {
  const dialog = page.getByRole("dialog", { name: dialogName });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel(field, { exact: true }).fill("입력 중");
  await page.mouse.click(5, 5);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel(field, { exact: true })).toHaveValue("입력 중");
  await dialog.getByRole("button", { name: "닫기" }).click();
  await expect(dialog).toHaveCount(0);
}

test("매입처 등록·수정, 새 고객 창은 닫기·저장 버튼으로만 닫힌다", async ({ page }) => {
  await login(page);

  await page.goto("/s/store-a/suppliers");
  await page.getByRole("button", { name: "+ 매입처 등록" }).click();
  await staysOpen(page, "매입처 등록", "메모");
  await page.getByRole("button", { name: "수정", exact: true }).first().click();
  await staysOpen(page, "매입처 수정", "메모");

  // 입고 전표 화면의 "+ 새 매입처"
  await page.goto("/s/store-a/receipts/new");
  await page.getByRole("button", { name: "+ 새 매입처" }).click();
  await staysOpen(page, "매입처 등록", "메모");

  // 주문 등록 화면의 새 고객
  await page.goto("/s/store-a/orders/new");
  await page.getByRole("button", { name: "+ 새 고객" }).click();
  await staysOpen(page, "새 고객", "이름");
});

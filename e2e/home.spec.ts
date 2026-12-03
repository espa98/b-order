import { expect, test } from "@playwright/test";

test("첫 화면에 준비 중 문구와 로그인 링크가 있다", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("B-ORDER 준비 중")).toBeVisible();
  await expect(page.getByRole("link", { name: "로그인" })).toHaveAttribute("href", "/login");
});

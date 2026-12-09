// seed.sql이 적용된 로컬 Supabase가 필요하다. 실행할 때마다 새 도서를 만들어 쓴다(시드 도서는 건드리지 않는다).
// 제목에 "서점"·"책방"을 넣지 않는다: storefront.spec의 검색 건수가 달라진다.
import { expect, test, type Page } from "@playwright/test";

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호", { exact: true }).fill("seed-only-Pass!2026");
  await page.getByRole("button", { name: "로그인" }).click();
  await expect(page).toHaveURL(/\/s\/store-a$/);
}

const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

async function register(page: Page, isbn: string, title: string, price: string, variant = "") {
  await page.goto("/s/store-a/books/new");
  await page.getByLabel("ISBN (선택)").fill(isbn);
  await page.getByLabel("제목", { exact: true }).fill(title);
  await page.getByLabel("판매가(원, 필수)").fill(price);
  if (variant) await page.getByLabel(/^구분명/).fill(variant);
}

async function submitBook(page: Page) {
  await page.getByRole("button", { name: "도서 등록", exact: true }).click();
  // dev 서버는 도서 상세를 처음 열 때 컴파일이 느리다
  await expect(page).toHaveURL(/\/books\/OB-B\d+$/, { timeout: 30_000 });
  return page.url().split("/").pop()!;
}

test("대표: 같은 ISBN 등록 → 입고(M-01) → 반품 조정 → 반품 전표", async ({ page }, info) => {
  test.slow();
  const stamp = `${Date.now()}${info.project.name === "desktop" ? "1" : "2"}`.slice(-9);
  const isbn = `9798${stamp}`;
  const title = `E2E재고 ${stamp}`;
  await login(page, "owner-a@b-order.test");

  await register(page, isbn, title, "9000");
  const first = await submitBook(page);

  // 같은 ISBN: 안내 박스, 구분명 필수
  await register(page, isbn, title, "12000");
  await expect(page.getByText("이 ISBN으로 등록된 도서가 1건 있어요")).toBeVisible();
  await noOverflow(page);
  await page.getByRole("button", { name: "도서 등록", exact: true }).click();
  await expect(page.getByText("같은 ISBN 도서와 구분할 이름을 넣어 주세요")).toBeVisible();
  await page.getByLabel(/^구분명/).fill("사인본");
  await page.getByLabel("정가(원)").fill("10000");
  const second = await submitBook(page);

  // 제목·저자 수정
  await page.goto(`/s/store-a/books/${first}/edit`);
  await page.getByLabel("제목", { exact: true }).fill(`${title} 고침`);
  await page.getByLabel("저자").fill("고친 저자");
  await page.getByRole("button", { name: "저장" }).click();
  await expect(page.getByRole("heading", { name: `${title} 고침` })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("고친 저자")).toBeVisible();

  // K-05: ISBN이 두 건이면 M-01, 도서 코드는 바로 담긴다
  await page.goto("/s/store-a/receipts/new");
  await page.getByLabel("매입처").selectOption({ label: "한빛총판" });
  const scan = page.getByLabel("품목 (바코드·도서 코드·ISBN·제목)");
  await scan.fill(isbn);
  await scan.press("Enter");
  const picker = page.getByRole("dialog", { name: "도서 선택" });
  await expect(picker.getByRole("button", { name: new RegExp(first) })).toBeVisible();
  await expect(picker.getByRole("button", { name: new RegExp(second) })).toContainText("12,000원");
  // 키보드만으로: 첫 도서에 초점 → ↓ → Enter, 끝나면 바코드 입력창으로 돌아온다
  await expect(picker.getByRole("button", { name: new RegExp(first) })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(picker).toHaveCount(0);
  await expect(scan).toBeFocused();

  const items = page.getByRole("list", { name: "입고 품목" });
  await expect(items.getByText(second)).toBeVisible();
  await scan.fill(second);
  await scan.press("Enter");
  await expect(items.getByLabel("수량")).toHaveValue("2"); // 연속 바코드
  await items.getByLabel("수량").fill("3");
  await expect(items).toContainText("10,000원"); // 정가
  await items.getByLabel("매입율(%)").fill("70");
  await expect(items.getByRole("status", { name: "단가" })).toHaveText("7,000원");
  await expect(page.getByText("합계 3권 · 매입금액 21,000원")).toBeVisible();
  await noOverflow(page);
  await page.getByLabel("명세서 번호").fill("INV-E2E");
  await page.getByRole("button", { name: "입고 저장" }).click();
  await expect(page.getByText("입고를 저장했어요. 총 3권")).toBeVisible();

  // K-06: 보유 3에서 4권 반품 → 음수 경고 후 진행
  await page.goto(`/s/store-a/books/${second}`);
  await page.getByRole("button", { name: "재고 조정" }).click();
  const dialog = page.getByRole("dialog", { name: "재고 조정" });
  await dialog.getByLabel("증감 수량 (+/−)").fill("-4");
  await dialog.getByLabel("사유").selectOption("supplier_return");
  await dialog.getByLabel("매입처").selectOption({ label: "한빛총판" });
  await expect(dialog.getByText("재고가 -1권이 됩니다. 계속할까요?")).toBeVisible();
  await dialog.getByRole("button", { name: "조정 저장" }).click();
  await page.getByRole("button", { name: "지금 만들기" }).click();

  // K-09: 방금 조정 건이 골라져 있고, 단가는 최근 매입가
  await expect(page).toHaveURL(/\/supplier-returns\/new\?supplier=/);
  const returned = page.getByRole("list", { name: "반품 품목" }).getByRole("listitem").filter({ hasText: second });
  await expect(returned.getByRole("checkbox")).toBeChecked();
  await expect(returned.getByLabel("반품 단가(원)")).toHaveValue("7000");
  await noOverflow(page);
  await page.getByRole("button", { name: "반품 전표 저장" }).click();
  await expect(page).toHaveURL(/tab=slips/);

  // 재고는 조정 때 한 번만 줄었다
  await page.goto(`/s/store-a/books/${second}`);
  const history = page.getByRole("table", { name: "재고 이력" });
  await expect(history.getByRole("row")).toHaveCount(3);
  await expect(history).toContainText("조정 (매입처 반품)");
  await expect(page.getByText("미입고 판매 1권")).toBeVisible();
  await noOverflow(page);

  await page.goto(`/s/store-a/books?filter=negative&q=${second}`);
  await expect(page.getByRole("table", { name: "도서 목록" })).toContainText(second);
  await page.goto(`/s/store-a/books?filter=low&q=${first}`);
  await expect(page.getByRole("table", { name: "도서 목록" })).toContainText(first);
  await noOverflow(page);
  await page.goto("/s/store-a/suppliers");
  await expect(page.getByRole("table", { name: "매입처" })).toContainText("한빛총판");
  await noOverflow(page);
  await page.goto("/s/store-a/receipts");
  await expect(page.getByRole("table", { name: "입고 전표" })).toBeVisible();
  await noOverflow(page);
});

test("직원: 재고 조정 버튼과 반품 열이 없다", async ({ page }) => {
  await login(page, "staff-a@b-order.test");
  await page.goto("/s/store-a/books/OB-B000001");
  await expect(page.getByRole("link", { name: "수정" })).toBeVisible();
  await expect(page.getByRole("button", { name: "재고 조정" })).toHaveCount(0);
  await page.goto("/s/store-a/suppliers");
  await expect(page.getByRole("columnheader", { name: "이번 달 입고" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "이번 달 반품" })).toHaveCount(0);
});

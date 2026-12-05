// 10단계 슈퍼유저 콘솔. UF-05: 파일럿 서점 생성 → 대표 초대 수락 → 랜딩 멤버 모드.
// seed.sql이 적용된 로컬 Supabase가 필요하다. 인증 메일은 Mailpit(54324), 초대 메일은 yes24-mock의 Resend 목에서 읽는다.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const PASSWORD = "seed-only-Pass!2026";
const MAILPIT = "http://127.0.0.1:54324/api/v1";

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "로그인" }).click();
  await expect(page).not.toHaveURL(/\/login/, { timeout: 30_000 });
}

const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

/** 가입 인증 메일의 링크 */
async function confirmationLink(request: APIRequestContext, email: string) {
  let link = "";
  await expect(async () => {
    const found = await (await request.get(`${MAILPIT}/search?query=${encodeURIComponent(`to:"${email}"`)}`)).json();
    const message = await (await request.get(`${MAILPIT}/message/${found.messages[0].ID}`)).json();
    link = /href="([^"]*\/auth\/confirm[^"]*)"/.exec(message.HTML)![1].replaceAll("&amp;", "&");
  }).toPass({ timeout: 30_000 });
  return link;
}

/** dev 서버는 하이드레이션 전의 클릭을 버릴 수 있어 모달이 열릴 때까지 누른다 */
async function storeAction(page: Page, name: string, fill?: () => Promise<void>) {
  const dialog = page.getByRole("dialog", { name });
  await expect(async () => {
    await page.getByRole("group", { name: "조치" }).getByRole("button", { name, exact: true }).click({ timeout: 2_000 });
    await expect(dialog).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 40_000 });
  await dialog.getByRole("button", { name: `${name} 실행` }).click();
  await expect(dialog.getByText("사유를 입력해 주세요.")).toBeVisible();
  await fill?.();
  await dialog.getByLabel("사유").fill(`e2e ${name}`);
  await dialog.getByRole("button", { name: `${name} 실행` }).click();
  await expect(dialog).toHaveCount(0, { timeout: 30_000 });
}

test("UF-05 파일럿 서점 생성 → 대표 초대 수락 → 랜딩 멤버 모드, 서점 조치와 공지", async ({ page, browser, request }, info) => {
  test.setTimeout(300_000);
  const tag = `${Date.now().toString().slice(-8)}${info.project.name === "desktop" ? "d" : "m"}`;
  const slug = `e2e-pilot-${tag}`;
  const storeName = `파일럿 ${tag}`;
  const email = `pilot-${tag}@e2e.test`;
  const base = `/s/${slug}`;

  await login(page, "super@b-order.test");
  await expect(page).toHaveURL(/\/admin\/stores$/);
  await expect(page.getByText("슈퍼유저", { exact: true })).toBeVisible();
  await noOverflow(page);

  // A-03
  await page.getByRole("link", { name: "파일럿 서점 생성" }).click();
  await expect(page).toHaveURL(/\/admin\/stores\/new$/, { timeout: 30_000 });
  const submit = page.getByRole("button", { name: "서점 만들고 초대 보내기" });
  await expect(async () => {
    await page.getByLabel("서점 이름").fill(storeName);
    await page.getByLabel("슬러그 (랜딩 주소 /s/…)").fill("admin");
    await page.getByLabel("주문번호 접두어").fill("PL");
    await page.getByLabel("대표 이메일").fill(email);
    await submit.click();
    await expect(page.getByText("예약된 주소라 쓸 수 없어요.")).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 40_000 });
  await page.getByLabel("슬러그 (랜딩 주소 /s/…)").fill(slug);
  await submit.click();

  // A-02: 초대 대기
  await expect(page).toHaveURL(/\/admin\/stores\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  const detailUrl = page.url();
  await expect(page.getByRole("region", { name: "대표" })).toContainText(`초대 대기 · ${email}`);
  await expect(page.getByRole("region", { name: "구독·지원 접근" })).toContainText("파일럿");
  await noOverflow(page);

  // 대표: 메일 링크 → 가입 → 이메일 인증 → 초대 수락
  const mails = await (await request.get(`http://127.0.0.1:4524/resend/emails?to=${encodeURIComponent(email)}`)).json();
  const invite = /\/invite\/[0-9a-f]{64}/.exec(mails.at(-1).text)![0];
  const context = await browser.newContext({ viewport: page.viewportSize() });
  const owner = await context.newPage();
  await owner.goto(invite);
  await expect(owner.getByRole("heading", { name: `${storeName}에서 대표로 초대했어요` })).toBeVisible();
  await owner.getByRole("link", { name: "가입하고 수락" }).click();
  await expect(async () => {
    await owner.getByLabel("이름").fill(`대표${tag}`);
    await owner.getByLabel("비밀번호", { exact: true }).fill(PASSWORD);
    await owner.getByLabel("비밀번호 확인").fill(PASSWORD);
    await owner.getByLabel("이용약관과 개인정보 처리에 동의합니다").check();
    await owner.getByRole("button", { name: "가입하기" }).click();
    await expect(owner.getByText("인증 메일을 보냈어요.", { exact: false })).toBeVisible({ timeout: 10_000 });
  }).toPass({ timeout: 40_000 });
  await owner.goto(await confirmationLink(request, email));
  await expect(owner).toHaveURL(new RegExp(`${invite}$`), { timeout: 30_000 });
  await owner.getByRole("button", { name: "초대 수락" }).click();

  // L-01 멤버 모드
  await expect(owner).toHaveURL(new RegExp(`${base}$`), { timeout: 30_000 });
  await expect(owner.getByRole("heading", { name: storeName })).toBeVisible();
  await expect(owner.getByRole("link", { name: "직원 로그인" })).toHaveCount(0);
  await expect(owner.locator(`header a[href="${base}/dashboard"]`).first()).toBeAttached();
  await expect(owner.locator(`header a[href="${base}/settings/store"]`).first()).toBeAttached();
  await noOverflow(owner);

  await page.reload();
  await expect(page.getByRole("region", { name: "대표" })).toContainText(email);
  await expect(page.getByRole("region", { name: "이번 달 사용량" })).toContainText("1 / 10");

  // 슈퍼유저는 서점의 고객·주문 화면에 들어갈 수 없다
  for (const path of ["customers", "orders"]) {
    await page.goto(`${base}/${path}`);
    await expect(page).toHaveURL(new RegExp(`${base}$`));
  }

  // 정지 → 랜딩이 닫힘 → 해제, 요금제 변경
  await page.goto(detailUrl);
  await storeAction(page, "정지");
  await expect(page.getByRole("region", { name: "기본 정보" })).toContainText("e2e 정지");
  await owner.goto(`${base}/dashboard`);
  await expect(owner).toHaveURL(new RegExp(`${base}$`));
  await expect(owner.locator(`header a[href="${base}/dashboard"]`)).toHaveCount(0);
  await storeAction(page, "정지 해제");
  await storeAction(page, "요금제 변경", async () => {
    await page.getByLabel("새 요금제").selectOption("pro");
  });
  const audit = page.getByRole("table", { name: "플랫폼 감사 이력" });
  for (const text of ["파일럿 서점 생성", "대표 초대", "서점 정지", "정지 해제", "pilot → pro", "사유: e2e 정지"]) {
    await expect(audit).toContainText(text);
  }
  await noOverflow(page);

  // A-06 공지 → 대표의 백오피스·랜딩 배너
  const title = `점검 ${tag}`;
  await page.goto("/admin/notices");
  const notices = page.getByRole("list", { name: "공지 목록" });
  await expect(async () => {
    await page.getByLabel("제목").fill(title);
    await page.getByLabel("본문").fill("새벽 3시 점검이 있어요.");
    await page.getByRole("button", { name: "공지 등록" }).click();
    await expect(notices).toContainText(title, { timeout: 10_000 });
  }).toPass({ timeout: 40_000 });
  await noOverflow(page);
  for (const path of ["/dashboard", ""]) {
    await owner.goto(`${base}${path}`);
    await expect(owner.getByRole("region", { name: "공지" })).toContainText(title);
    await noOverflow(owner);
  }
  const visitor = await browser.newContext({ viewport: page.viewportSize() });
  const guest = await visitor.newPage();
  await guest.goto(base);
  await expect(guest.getByRole("heading", { name: storeName })).toBeVisible();
  await expect(guest.getByText(title)).toHaveCount(0);
  await visitor.close();

  const item = notices.getByRole("listitem").filter({ hasText: title });
  const confirm = page.getByRole("alertdialog", { name: "공지를 삭제할까요?" });
  await expect(async () => {
    await item.getByRole("button", { name: "삭제" }).click({ timeout: 2_000 });
    await expect(confirm).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 40_000 });
  await confirm.getByRole("button", { name: "삭제" }).click();
  await expect(page.getByText(title)).toHaveCount(0, { timeout: 30_000 });

  // 나머지 콘솔 화면 (설정은 다른 테스트에 영향을 주므로 보기만 한다)
  for (const [path, heading] of [["usage", "사용량 (이번 달)"], ["settings", "플랫폼 설정"], ["audit", "감사·오류"], ["stores", "서점 목록"]]) {
    await page.goto(`/admin/${path}`);
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    await noOverflow(page);
  }
  await page.goto(`/admin/stores?q=${slug}&plan=pro&status=active`);
  await expect(page.getByRole("table", { name: "서점 목록" }).getByRole("row")).toHaveCount(2);
  await context.close();
});

test("서점 대표는 /admin에 들어갈 수 없다", async ({ page }) => {
  await login(page, "owner-a@b-order.test");
  await page.goto("/admin/stores");
  await expect(page).not.toHaveURL(/\/admin/);
});

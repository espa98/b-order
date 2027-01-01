// 카메라 바코드 스캔. Chromium의 가짜 카메라에 ISBN 바코드 영상을 넣는다. seed.sql이 적용된 로컬 Supabase가 필요하다.
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

const ISBN = "9791190090018";
const VIDEO = resolve("test-results-media/barcode.y4m");

/** EAN-13 막대(1=검정) 95칸 */
function ean13(code: string) {
  const L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
  const R = L.map((p) => [...p].map((b) => (b === "1" ? "0" : "1")).join(""));
  const G = R.map((p) => [...p].reverse().join(""));
  const parity = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"][Number(code[0])];
  const left = [...code.slice(1, 7)].map((d, i) => (parity[i] === "L" ? L : G)[Number(d)]).join("");
  const right = [...code.slice(7)].map((d) => R[Number(d)]).join("");
  return `101${left}01010${right}101`;
}

/** 흰 바탕에 바코드가 있는 640x480 흑백 영상 1장(y4m) */
function video(code: string) {
  const [width, height, module] = [640, 480, 4];
  const bars = ean13(code);
  const left = (width - bars.length * module) / 2;
  const luma = Buffer.alloc(width * height, 255);
  for (let y = 120; y < 360; y++) {
    for (let i = 0; i < bars.length * module; i++) {
      if (bars[Math.floor(i / module)] === "1") luma[y * width + left + i] = 0;
    }
  }
  const chroma = Buffer.alloc((width * height) / 2, 128);
  return Buffer.concat([Buffer.from(`YUV4MPEG2 W${width} H${height} F30:1 Ip A1:1 C420\nFRAME\n`), luma, chroma]);
}

mkdirSync(resolve("test-results-media"), { recursive: true });
writeFileSync(VIDEO, video(ISBN));

test.use({
  permissions: ["camera"],
  launchOptions: {
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", `--use-file-for-fake-video-capture=${VIDEO}`],
  },
});

test.beforeEach(async ({ page }) => {
  await page.route("https://image.yes24.com/**", (route) => route.abort());
  await page.goto("/login");
  await page.getByLabel("이메일").fill("staff-a@b-order.test");
  await page.getByLabel("비밀번호", { exact: true }).fill("seed-only-Pass!2026");
  await page.getByRole("button", { name: "로그인" }).click();
  await expect(page).toHaveURL(/\/s\/store-a$/);
});

test("멤버 검색: 카메라로 찍으면 그 ISBN으로 검색한다", async ({ page }) => {
  await page.getByRole("button", { name: "카메라로 바코드 찍기" }).click();

  await expect(page).toHaveURL(new RegExp(`/s/store-a/search\\?q=${ISBN}`));
});

test("주문 등록: 찍은 ISBN을 도서 입력과 같은 방식으로 처리한다", async ({ page }) => {
  await page.goto("/s/store-a/orders/new");
  await page.getByRole("button", { name: "카메라로 바코드 찍기" }).click();

  await expect(page.getByText(`‘${ISBN}’: 서점에 없는 책이에요.`, { exact: false })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

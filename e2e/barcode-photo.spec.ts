// 사진으로 읽기: 휴대폰 사진 크기의 이미지를 올린다. 카메라 없이도 동작해야 한다.
import { expect, test, type Page } from "@playwright/test";

const ISBN = "9791190090018";

/** 3000x4000 사진 가운데의 EAN-13. turned면 세로로 누운 바코드 */
async function photo(page: Page, turned: boolean) {
  const dataUrl = await page.evaluate(({ code, turned }) => {
    const L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
    const R = L.map((p) => [...p].map((b) => (b === "1" ? "0" : "1")).join(""));
    const G = R.map((p) => [...p].reverse().join(""));
    const parity = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"][Number(code[0])];
    const left = [...code.slice(1, 7)].map((d, i) => (parity[i] === "L" ? L : G)[Number(d)]).join("");
    const bars = `101${left}01010${[...code.slice(7)].map((d) => R[Number(d)]).join("")}101`;
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [3000, 4000];
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#ddd";
    context.fillRect(0, 0, 3000, 4000);
    context.translate(1500, 2000);
    if (turned) context.rotate(Math.PI / 2);
    context.fillStyle = "#222";
    [...bars].forEach((bar, i) => { if (bar === "1") context.fillRect((i - bars.length / 2) * 18, -500, 18, 1000); });
    return canvas.toDataURL("image/jpeg", 0.9);
  }, { code: ISBN, turned });
  return { name: "barcode.jpg", mimeType: "image/jpeg", buffer: Buffer.from(dataUrl.split(",")[1], "base64") };
}

test.beforeEach(async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("이메일").fill("staff-a@b-order.test");
  await page.getByLabel("비밀번호", { exact: true }).fill("seed-only-Pass!2026");
  await page.getByRole("button", { name: "로그인" }).click();
  await expect(page).toHaveURL(/\/s\/store-a$/);
});

for (const turned of [false, true]) {
  test(`사진으로 읽기: ${turned ? "세로" : "가로"} 바코드`, async ({ page }) => {
    await page.getByRole("button", { name: "카메라로 바코드 찍기" }).click();
    await page.getByLabel("사진으로 읽기").setInputFiles(await photo(page, turned));

    await expect(page).toHaveURL(new RegExp(`/s/store-a/search\\?q=${ISBN}`));
  });
}

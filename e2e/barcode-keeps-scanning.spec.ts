// 바코드가 아직 안 보이는 화면에서도 스캔이 멈추지 않는지 본다(실제 카메라의 처음 모습).
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

const VIDEO = resolve("test-results-media/blank.y4m");

/** 아무것도 없는 640x480 회색 영상 1장 */
mkdirSync(resolve("test-results-media"), { recursive: true });
writeFileSync(VIDEO, Buffer.concat([Buffer.from("YUV4MPEG2 W640 H480 F30:1 Ip A1:1 C420\nFRAME\n"), Buffer.alloc((640 * 480 * 3) / 2, 128)]));

test.use({
  permissions: ["camera"],
  launchOptions: {
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", `--use-file-for-fake-video-capture=${VIDEO}`],
  },
});

test("바코드를 못 읽는 동안에도 카메라는 계속 켜져 있다", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("이메일").fill("staff-a@b-order.test");
  await page.getByLabel("비밀번호", { exact: true }).fill("seed-only-Pass!2026");
  await page.getByRole("button", { name: "로그인" }).click();
  await expect(page).toHaveURL(/\/s\/store-a$/);
  await page.getByRole("button", { name: "카메라로 바코드 찍기" }).click();

  const camera = () =>
    page.getByLabel("카메라 화면").evaluate((video: HTMLVideoElement) =>
      (video.srcObject as MediaStream | null)?.getVideoTracks()[0]?.readyState ?? "none");
  await expect.poll(camera).toBe("live");
  await page.waitForTimeout(3000); // 여러 번 읽기를 시도할 시간
  expect(await camera()).toBe("live");
});

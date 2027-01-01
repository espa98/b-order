import { expect, test, vi } from "vitest";
import { cameraDecode } from "./camera";

const zxing = vi.hoisted(() => ({ hints: undefined as Map<unknown, unknown> | undefined, options: undefined as object | undefined, constraints: undefined as unknown }));

vi.mock("@zxing/browser", () => ({
  BrowserMultiFormatOneDReader: class {
    constructor(hints?: Map<unknown, unknown>, options?: object) {
      zxing.hints = hints;
      zxing.options = options;
    }
    async decodeFromConstraints(constraints: unknown) {
      zxing.constraints = constraints;
      return { stop: () => {} };
    }
  },
}));

test("작은 바코드도 읽게 후면 카메라를 고해상도로 켜고 촘촘하게 읽는다", async () => {
  const { BarcodeFormat, DecodeHintType } = await import("@zxing/library");

  await cameraDecode({} as HTMLVideoElement)(() => {});

  expect(zxing.constraints).toEqual({
    audio: false,
    video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
  });
  // 정밀 판독은 첫 실패에서 스캔을 멈추게 한다(e2e/barcode-keeps-scanning)
  expect(zxing.hints?.has(DecodeHintType.TRY_HARDER)).toBe(false);
  expect(zxing.hints?.get(DecodeHintType.POSSIBLE_FORMATS)).toEqual([BarcodeFormat.EAN_13]);
  expect(zxing.options).toMatchObject({ delayBetweenScanAttempts: 100 });
});

test("카메라가 켜지면 그 영상 트랙의 초점·확대를 맞춘다", async () => {
  const apply = vi.fn(async () => {});
  const video = { srcObject: { getVideoTracks: () => [{ getCapabilities: () => ({ zoom: { max: 4 } }), applyConstraints: apply }] } };

  await cameraDecode(video as unknown as HTMLVideoElement)(() => {});

  expect(apply).toHaveBeenCalledWith({ advanced: [{ zoom: 2 }] });
});

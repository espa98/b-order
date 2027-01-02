import { afterEach, expect, test, vi } from "vitest";
import { cameraDecode } from "./camera";

const zxing = vi.hoisted(() => ({ hints: undefined as Map<unknown, unknown> | undefined, options: undefined as object | undefined, constraints: undefined as unknown,
  emit: (() => {}) as (result: { getText: () => string }) => void,
  reader: undefined as undefined | { decodeFromCanvas: (canvas: unknown) => unknown },
  decoded: [] as unknown[],
}));

vi.mock("@zxing/browser", () => ({
  BrowserMultiFormatOneDReader: class {
    constructor(hints?: Map<unknown, unknown>, options?: object) {
      zxing.hints = hints;
      zxing.options = options;
    }
    decodeFromCanvas(canvas: unknown) {
      zxing.decoded.push(canvas);
    }
    async decodeFromConstraints(constraints: unknown, _video: unknown, callback: typeof zxing.emit) {
      zxing.reader = this;
      zxing.emit = callback;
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

/** 기기 자체 판독기(안드로이드 Chrome)와 카메라를 흉내 낸다 */
function stubNativeCamera(formats = ["ean_13"]) {
  const track = { stop: vi.fn(), getCapabilities: () => ({}) };
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
  const getUserMedia = vi.fn(async () => stream);
  const detect = vi.fn(async () => [{ rawValue: "9791190090018" }]);
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
  vi.stubGlobal("BarcodeDetector", class {
    static getSupportedFormats = async () => formats;
    detect = detect;
  });
  const video = { srcObject: null as unknown, play: vi.fn(async () => {}) };
  return { track, stream, getUserMedia, detect, video: video as unknown as HTMLVideoElement };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

test("기기 자체 판독기가 있으면 그것으로 카메라 영상을 읽는다", async () => {
  const { stream, detect, video } = stubNativeCamera();
  const onText = vi.fn();

  const controls = await cameraDecode(video)(onText);

  await vi.waitFor(() => expect(onText).toHaveBeenCalledWith("9791190090018"));
  expect(video.srcObject).toBe(stream);
  expect(detect).toHaveBeenCalledWith(video);
  controls.stop();
});

test("자체 판독기가 ISBN 바코드를 지원하지 않으면 ZXing으로 읽는다", async () => {
  const { getUserMedia, video } = stubNativeCamera(["qr_code"]);
  zxing.constraints = undefined;

  await cameraDecode(video)(() => {});

  expect(zxing.constraints).toBeDefined();
  expect(getUserMedia).not.toHaveBeenCalled();
});

test("자체 판독기로 읽다가 멈추면 카메라를 끈다", async () => {
  const { track, detect, video } = stubNativeCamera();

  const controls = await cameraDecode(video)(() => {});
  controls.stop();
  await new Promise((resolve) => setTimeout(resolve, 150));

  expect(track.stop).toHaveBeenCalled();
  expect(detect).not.toHaveBeenCalled();
});

test("한 장에서만 나온 값은 버리고 연속 두 번 같은 값만 받는다(잘못 읽기 방지)", async () => {
  const { detect, video } = stubNativeCamera();
  detect.mockResolvedValueOnce([{ rawValue: "9780306406157" }]);
  const onText = vi.fn();

  const controls = await cameraDecode(video)(onText);

  await vi.waitFor(() => expect(onText).toHaveBeenCalled());
  expect(onText.mock.calls[0]).toEqual(["9791190090018"]);
  controls.stop();
});

test("중간에 못 읽은 장이 있어도 같은 값이 두 번 읽히면 받는다", async () => {
  const { detect, video } = stubNativeCamera();
  const hit = [{ rawValue: "9791190090018" }];
  detect.mockReset();
  detect.mockResolvedValue([]).mockResolvedValueOnce(hit).mockResolvedValueOnce([]).mockResolvedValueOnce(hit);
  const onText = vi.fn();

  const controls = await cameraDecode(video)(onText);

  await vi.waitFor(() => expect(onText).toHaveBeenCalledWith("9791190090018"));
  controls.stop();
});

test("실시간 스캔의 진단 정보(해상도·렌즈·초점·확대·읽은 횟수)를 알려 준다", async () => {
  const { track, video } = stubNativeCamera();
  Object.assign(track, {
    label: "camera2 0, facing back",
    getSettings: () => ({ width: 1920, height: 1080, focusMode: "continuous", zoom: 2 }),
    getCapabilities: () => ({ zoom: { max: 8 } }),
    applyConstraints: async () => {},
  });
  const onInfo = vi.fn();

  const controls = await cameraDecode(video, onInfo)(() => {});

  await vi.waitFor(() => expect(onInfo).toHaveBeenLastCalledWith(
    "자체 판독기 · 1920×1080 · camera2 0, facing back · 초점 continuous · 확대 2/8 · 읽음 2/2 · 9791190090018",
  ));
  controls.stop();
});

test("자체 판독기는 작은 바코드도 읽게 4K를 요청한다", async () => {
  const { getUserMedia, video } = stubNativeCamera();

  const controls = await cameraDecode(video)(() => {});

  expect(getUserMedia).toHaveBeenCalledWith({
    audio: false,
    video: { facingMode: { ideal: "environment" }, width: { ideal: 3840 }, height: { ideal: 2160 } },
  });
  controls.stop();
});

/** 잘라낸 영상을 담을 canvas 흉내 */
function stubCanvas() {
  const context = {
    drawImage: vi.fn(),
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    putImageData: vi.fn(),
  };
  const canvas = { width: 0, height: 0, getContext: () => context };
  vi.stubGlobal("document", { createElement: () => canvas });
  return { canvas, context };
}

test("자체 판독기는 안내 틀 안만 잘라 확대해서 읽는다", async () => {
  const { detect, video } = stubNativeCamera();
  const { canvas, context } = stubCanvas();
  Object.assign(video, { videoWidth: 1080, videoHeight: 1920 });

  const controls = await cameraDecode(video)(() => {});

  await vi.waitFor(() => expect(detect).toHaveBeenCalledWith(canvas));
  expect(context.drawImage).toHaveBeenCalledWith(video, 162, 839, 756, 243, 0, 0, 1500, 482);
  controls.stop();
});

test("ZXing도 같은 값이 두 번 읽혀야 받는다", async () => {
  const onText = vi.fn();
  await cameraDecode({} as HTMLVideoElement)(onText);
  const read = (text: string) => zxing.emit({ getText: () => text });

  read("9780306406157");
  read("9791190090018");
  expect(onText).not.toHaveBeenCalled();
  read("9791190090018");

  expect(onText.mock.calls).toEqual([["9791190090018"]]);
});

test("ZXing도 안내 틀 안만 잘라 확대해서 읽는다", async () => {
  const { canvas, context } = stubCanvas();
  await cameraDecode({} as HTMLVideoElement)(() => {});
  const frame = { width: 1080, height: 1920 };
  zxing.decoded = [];

  zxing.reader!.decodeFromCanvas(frame);

  expect(zxing.decoded).toEqual([canvas]);
  expect(context.drawImage).toHaveBeenCalledWith(frame, 162, 839, 756, 243, 0, 0, 1500, 482);
});

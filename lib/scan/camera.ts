import { nativeDetector, type Detector } from "./native";
import { guideCanvas } from "./region";
import type { Decode } from "./session";
import { tuneCamera } from "./tune";

// 막대 한 칸이 2px 아래로 내려가면 잘 읽히지 않아 고해상도를 요청한다.
const CONSTRAINTS = { audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } };
// 자체 판독기는 큰 영상도 빨리 읽으므로, 작게 인쇄된 바코드를 위해 4K를 요청한다(지원하지 않으면 가까운 값).
const NATIVE_CONSTRAINTS = { ...CONSTRAINTS, video: { ...CONSTRAINTS.video, width: { ideal: 3840 }, height: { ideal: 2160 } } };
// 기본값(0.5초 간격)은 느려서 줄인다.
const INTERVAL = 100;

/** 한 장만 보면 숫자를 잘못 읽을 수 있어, 앞서 읽은 값과 같을 때만 넘긴다. 못 읽은 장은 건너뛴다. */
function confirmed(onText: (text: string) => void) {
  let previous: string[] = [];
  return (values: string[]) => {
    values.filter((value) => previous.includes(value)).forEach((value) => onText(value));
    if (values.length) previous = values;
  };
}

/**
 * 후면 카메라로 책 바코드(EAN-13)를 읽는다.
 * 기기 자체 판독기가 있으면 그것을 쓰고, 없으면 ZXing을 창을 열 때만 받는다.
 */
export const cameraDecode = (video: HTMLVideoElement, onInfo?: (info: string) => void): Decode => async (onText) => {
  const detector = await nativeDetector();
  const controls = await (detector ? nativeScan(detector, video, onText, onInfo) : zxingScan(video, onText));
  const track = (video.srcObject as MediaStream | null)?.getVideoTracks()[0];
  if (track) void tuneCamera(track);
  return controls;
};

async function nativeScan(detector: Detector, video: HTMLVideoElement, onText: (text: string) => void, onInfo?: (info: string) => void) {
  const stream = await navigator.mediaDevices.getUserMedia(NATIVE_CONSTRAINTS);
  video.srcObject = stream;
  // 창을 바로 닫거나 다시 열면 재생이 중단될 수 있다. 그때도 카메라는 stop으로 끈다.
  await video.play().catch(() => {});
  let timer: ReturnType<typeof setTimeout>;
  let stopped = false;
  const confirm = confirmed(onText);
  let last: string | undefined;
  let [frames, reads] = [0, 0];
  const scan = async () => {
    // 첫 화면이 오기 전에는 판독이 실패한다. 다음 번에 다시 읽는다.
    // 선명화가 오히려 방해되는 영상도 있어 한 장씩 번갈아 읽는다.
    const frame = guideCanvas(video, video.videoWidth, video.videoHeight, frames % 2 === 0);
    const codes = await detector.detect(frame).catch(() => []);
    if (stopped) return;
    const values = codes.map((code) => code.rawValue);
    frames += 1;
    if (values.length) reads += 1;
    last = values[0] ?? last;
    onInfo?.(describe(stream.getVideoTracks()[0], `${reads}/${frames}`, last));
    confirm(values);
    if (!stopped) timer = setTimeout(scan, INTERVAL);
  };
  timer = setTimeout(scan, INTERVAL);
  return {
    stop: () => {
      stopped = true;
      clearTimeout(timer);
      stream.getTracks().forEach((track) => track.stop());
    },
  };
}

/** 안 읽히는 기기의 원인을 가리기 위한 화면 표시용 */
function describe(track: MediaStreamTrack, reads: string, last = "-") {
  const now = (track.getSettings?.() ?? {}) as { width?: number; height?: number; focusMode?: string; zoom?: number };
  const can = (track.getCapabilities?.() ?? {}) as { zoom?: { max: number } };
  return `자체 판독기 · ${now.width}×${now.height} · ${track.label} · 초점 ${now.focusMode ?? "-"} · 확대 ${now.zoom ?? "-"}/${can.zoom?.max ?? "-"} · 읽음 ${reads} · ${last}`;
}

async function zxingScan(video: HTMLVideoElement, onText: (text: string) => void) {
  const [{ BrowserMultiFormatOneDReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
    import("@zxing/browser"),
    import("@zxing/library"),
  ]);
  // TRY_HARDER는 켜지 않는다: 읽기에 실패하면 영상을 돌려 다시 읽다가 라이브러리가 스캔을 끝내고 카메라를 끈다.
  const hints = new Map<number, unknown>([[DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13]]]);
  const confirm = confirmed(onText);
  const reader = new BrowserMultiFormatOneDReader(hints, { delayBetweenScanAttempts: INTERVAL });
  // 라이브러리는 영상 전체를 넘긴다. 안내 틀 안만 잘라 읽는다(선명화는 한 장씩 번갈아).
  const decode = reader.decodeFromCanvas;
  let frames = 0;
  reader.decodeFromCanvas = (canvas) => decode.call(reader, guideCanvas(canvas, canvas.width, canvas.height, frames++ % 2 === 0));
  return reader.decodeFromConstraints(
    CONSTRAINTS,
    video,
    (result) => { if (result) confirm([result.getText()]); },
  );
}

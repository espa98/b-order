import type { Decode } from "./session";
import { tuneCamera } from "./tune";

/**
 * 후면 카메라로 책 바코드(EAN-13)를 읽는다. 라이브러리는 창을 열 때만 받는다.
 * 막대 한 칸이 2px 아래로 내려가면 잘 읽히지 않아 고해상도를 요청한다. 기본값(0.5초 간격)은 느려서 줄인다.
 */
export const cameraDecode = (video: HTMLVideoElement): Decode => async (onText) => {
  const [{ BrowserMultiFormatOneDReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
    import("@zxing/browser"),
    import("@zxing/library"),
  ]);
  // TRY_HARDER는 켜지 않는다: 읽기에 실패하면 영상을 돌려 다시 읽다가 라이브러리가 스캔을 끝내고 카메라를 끈다.
  const hints = new Map<number, unknown>([[DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13]]]);
  const controls = await new BrowserMultiFormatOneDReader(hints, { delayBetweenScanAttempts: 100 }).decodeFromConstraints(
    { audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } },
    video,
    (result) => { if (result) onText(result.getText()); },
  );
  const track = (video.srcObject as MediaStream | null)?.getVideoTracks()[0];
  if (track) void tuneCamera(track);
  return controls;
};

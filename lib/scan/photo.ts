import { isbnFromBarcode } from "./isbn";
import { nativeDetector } from "./native";

export type Shot = { width: number; turned: boolean };
// 큰 사진 그대로는 잡티 때문에 잘 안 읽혀 줄여서 읽는다. 세로로 찍힌 바코드는 돌려서 읽는다.
const SHOTS: Shot[] = [1600, 1000, 2400].flatMap((width) => [{ width, turned: false }, { width, turned: true }]);

export async function isbnFromShots(read: (shot: Shot) => Promise<string>) {
  const seen = new Set<string>();
  for (const shot of SHOTS) {
    const isbn = await read(shot).then(isbnFromBarcode, () => null);
    // 한 번만 읽힌 값은 숫자를 잘못 읽었을 수 있다.
    if (isbn && seen.has(isbn)) return isbn;
    if (isbn) seen.add(isbn);
  }
  return null;
}

/** 자체 판독기로 원본과 줄인 사진을 읽어 값이 같을 때만 받는다 */
async function nativeIsbn(image: ImageBitmap) {
  const detector = await nativeDetector();
  if (!detector) return null;
  const read = async (source: ImageBitmap) =>
    (await detector.detect(source)).map((code) => isbnFromBarcode(code.rawValue)).find(Boolean);
  const first = await read(image);
  if (!first) return null;
  const second = await read(await createImageBitmap(image, { resizeWidth: Math.round(image.width * 0.75), resizeQuality: "high" }));
  return first === second ? first : null;
}

/** 기본 카메라로 찍은 사진에서 ISBN을 읽는다 */
export async function isbnFromPhoto(file: File) {
  const image = await createImageBitmap(file, { imageOrientation: "from-image" });
  const found = await nativeIsbn(image);
  if (found) return found;
  const { BrowserMultiFormatOneDReader } = await import("@zxing/browser");
  const reader = new BrowserMultiFormatOneDReader();
  return isbnFromShots(async ({ width, turned }) => {
    const scale = Math.min(1, width / Math.max(image.width, image.height));
    const [w, h] = [Math.round(image.width * scale), Math.round(image.height * scale)];
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = turned ? [h, w] : [w, h];
    const context = canvas.getContext("2d")!;
    context.translate(canvas.width / 2, canvas.height / 2);
    if (turned) context.rotate(Math.PI / 2);
    context.drawImage(image, -w / 2, -h / 2, w, h);
    return reader.decodeFromCanvas(canvas).getText();
  });
}

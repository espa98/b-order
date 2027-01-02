/** 화면의 안내 틀(가로 70%, 세로 40%). scan-button.tsx의 틀 위치와 같아야 한다. */
const GUIDE = { width: 0.7, height: 0.4 };
const PREVIEW = 16 / 9; // 미리보기 비율(object-cover)

export function guideRect(videoWidth: number, videoHeight: number) {
  const seenWidth = Math.min(videoWidth, videoHeight * PREVIEW);
  const seenHeight = seenWidth / PREVIEW;
  const [width, height] = [seenWidth * GUIDE.width, seenHeight * GUIDE.height];
  return {
    x: Math.round((videoWidth - width) / 2),
    y: Math.round((videoHeight - height) / 2),
    width: Math.round(width),
    height: Math.round(height),
  };
}

/** 가로 방향 선명화(흑백). 흐려서 뭉개진 가는 막대를 되살린다. */
export function sharpen(rgba: Uint8ClampedArray, width: number, radius = 1) {
  const source = rgba.slice();
  for (let i = 0; i < source.length; i += 4) {
    const x = (i / 4) % width;
    const [left, right] = [i - 4 * Math.min(radius, x), i + 4 * Math.min(radius, width - 1 - x)];
    const value = source[i + 1] + 1.5 * (source[i + 1] - (source[left + 1] + source[right + 1]) / 2);
    rgba[i] = rgba[i + 1] = rgba[i + 2] = value;
  }
}

/** 안내 틀 안만 잘라 확대한다. enhance면 선명하게도 한다. 영상이 아직 없으면 원본을 그대로 준다. */
export function guideCanvas<T extends CanvasImageSource>(source: T, width: number, height: number, enhance: boolean) {
  if (!width) return source;
  const box = guideRect(width, height);
  const scale = Math.min(3, Math.max(1, 1500 / box.width));
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [Math.round(box.width * scale), Math.round(box.height * scale)];
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  context.drawImage(source, box.x, box.y, box.width, box.height, 0, 0, canvas.width, canvas.height);
  if (enhance) {
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    sharpen(image.data, canvas.width, Math.round(scale)); // 원본 영상 1픽셀 간격
    context.putImageData(image, 0, 0);
  }
  return canvas;
}

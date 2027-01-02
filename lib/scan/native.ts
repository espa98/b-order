/** 브라우저 자체 바코드 판독기(BarcodeDetector). 안드로이드 Chrome에는 있고 iOS Safari에는 없다. */
export type Detector = { detect: (source: ImageBitmapSource) => Promise<{ rawValue: string }[]> };
type DetectorClass = {
  new (options: { formats: string[] }): Detector;
  getSupportedFormats: () => Promise<string[]>;
};

export async function nativeDetector(): Promise<Detector | null> {
  const Native = (globalThis as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
  const formats = (await Native?.getSupportedFormats()) ?? [];
  return Native && formats.includes("ean_13") ? new Native({ formats: ["ean_13"] }) : null;
}

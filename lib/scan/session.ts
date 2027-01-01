import { isbnFromBarcode } from "./isbn";

/** 카메라를 켜고 읽힌 글자를 계속 넘긴다. stop으로 끈다. */
export type Decode = (onText: (text: string) => void) => Promise<{ stop: () => void }>;

export function startIsbnScan(decode: Decode, onIsbn: (isbn: string) => void) {
  let done = false;
  let controls: { stop: () => void } | undefined;
  const stop = () => {
    done = true;
    controls?.stop();
    controls = undefined;
  };
  const ready = decode((text) => {
    const isbn = !done && isbnFromBarcode(text);
    if (!isbn) return;
    stop();
    onIsbn(isbn);
  }).then((started) => {
    if (done) started.stop();
    else controls = started;
  });
  return { ready, stop };
}

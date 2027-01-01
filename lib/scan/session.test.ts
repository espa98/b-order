import { expect, test, vi } from "vitest";
import { startIsbnScan, type Decode } from "./session";

/** 카메라 대신: 읽힌 글자를 직접 넣는다 */
function fakeCamera() {
  const stop = vi.fn();
  let read: (text: string) => void = () => {};
  const decode: Decode = async (onText) => {
    read = onText;
    return { stop };
  };
  return { decode, stop, read: (text: string) => read(text) };
}

test("ISBN을 처음 읽으면 한 번만 알리고 카메라를 끈다", async () => {
  const camera = fakeCamera();
  const onIsbn = vi.fn();
  await startIsbnScan(camera.decode, onIsbn).ready;

  camera.read("8801234567893");
  camera.read("9788936434120");
  camera.read("9788936434120");

  expect(onIsbn.mock.calls).toEqual([["9788936434120"]]);
  expect(camera.stop).toHaveBeenCalledTimes(1);
});

test("카메라가 켜지기 전에 닫아도 켜지는 즉시 끈다", async () => {
  const stop = vi.fn();
  let open: () => void = () => {};
  const session = startIsbnScan(() => new Promise((resolve) => { open = () => resolve({ stop }); }), vi.fn());

  session.stop();
  open();
  await session.ready;

  expect(stop).toHaveBeenCalledTimes(1);
});

import { expect, test, vi } from "vitest";
import { tuneCamera } from "./tune";

const track = (capabilities: object, applyConstraints = vi.fn(async () => {})) =>
  ({ getCapabilities: () => capabilities, applyConstraints }) as unknown as MediaStreamTrack;

test("지원하는 카메라는 연속 초점과 2배 확대를 켠다(멀리 두고 찍어도 바코드가 크게)", async () => {
  const apply = vi.fn(async () => {});
  await tuneCamera(track({ focusMode: ["manual", "continuous"], zoom: { min: 1, max: 8 } }, apply));

  expect(apply).toHaveBeenCalledWith({ advanced: [{ focusMode: "continuous" }, { zoom: 2 }] });
});

test("기능을 알 수 없거나 설정이 거절돼도 오류를 내지 않는다", async () => {
  await expect(tuneCamera({} as MediaStreamTrack)).resolves.toBeUndefined();
  await expect(tuneCamera(track({ zoom: { max: 4 } }, vi.fn(async () => { throw new Error("x"); })))).resolves.toBeUndefined();
});

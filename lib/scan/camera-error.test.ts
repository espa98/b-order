import { expect, test } from "vitest";
import { cameraError } from "./camera-error";

test("카메라를 못 켜는 이유를 다음 행동과 함께 알려 준다", () => {
  expect(cameraError({ name: "NotAllowedError" })).toBe("카메라 권한이 없어요. 브라우저 설정에서 허용하거나 번호를 직접 입력해 주세요.");
  expect(cameraError(new TypeError("x"))).toBe("카메라를 켤 수 없어요. 번호를 직접 입력해 주세요.");
});

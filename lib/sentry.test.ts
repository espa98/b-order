import { describe, expect, it } from "vitest";
import { sentryOptions } from "./sentry";

describe("sentryOptions", () => {
  it("DSN이 없으면 Sentry를 켜지 않는다", () => {
    expect(sentryOptions(undefined)).toBeNull();
    expect(sentryOptions("")).toBeNull();
  });

  it("DSN이 있으면 개인정보 전송을 끈 설정을 만든다", () => {
    const options = sentryOptions("https://key@example.ingest.sentry.io/1");
    expect(options?.dataCollection.userInfo).toBe(false);
    expect(options?.dataCollection.httpBodies).toEqual([]);
  });
});

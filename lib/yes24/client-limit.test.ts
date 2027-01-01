import { expect, test, vi } from "vitest";
import { createYes24Client, Yes24Error } from "./client";

test("하루 한도를 넘으면 요청을 보내지 않고 예스24 오류로 알린다", async () => {
  const fetchImpl = vi.fn<typeof fetch>();
  const client = createYes24Client({ apiKey: "k", fetchImpl, allow: async () => false });

  await expect(client.search("과학")).rejects.toThrow(Yes24Error);
  expect(fetchImpl).not.toHaveBeenCalled();
});

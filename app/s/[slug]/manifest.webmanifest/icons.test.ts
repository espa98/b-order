import { readFileSync } from "node:fs";
import { expect, test, vi } from "vitest";
import { GET } from "./route";

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ rpc: async () => ({ data: [{ name: "데모서점" }], error: null }) }),
}));

/** PNG 머리(IHDR)의 가로x세로 */
const size = (src: string) => {
  const png = readFileSync(`public${src}`);
  return `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
};

test("설치에 필요한 아이콘(192·512·maskable)이 적힌 크기대로 있다", async () => {
  const response = await GET(new Request("http://localhost"), { params: Promise.resolve({ slug: "demo" }) });
  const { icons = [] } = (await response.json()) as { icons?: { src: string; sizes: string; purpose?: string }[] };

  expect(icons.map((i) => `${i.sizes} ${i.purpose ?? "any"}`)).toEqual(["192x192 any", "512x512 any", "512x512 maskable"]);
  for (const icon of icons) expect(size(icon.src)).toBe(icon.sizes);
});

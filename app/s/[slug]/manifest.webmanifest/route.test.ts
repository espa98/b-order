import { expect, test, vi } from "vitest";
import { GET } from "./route";

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (_name: string, { p_slug }: { p_slug: string }) => ({ data: p_slug === "demo" ? [{ name: "데모서점" }] : [], error: null }),
  }),
}));

const get = (slug: string) => GET(new Request(`http://localhost/s/${slug}/manifest.webmanifest`), { params: Promise.resolve({ slug }) });

test("설치하면 그 서점 이름으로 그 서점 화면이 열린다", async () => {
  const response = await get("demo");

  expect(response.headers.get("content-type")).toContain("application/manifest+json");
  expect(await response.json()).toMatchObject({
    name: "데모서점",
    id: "/s/demo",
    start_url: "/s/demo",
    scope: "/", // 로그인(/login)도 앱 안에서 열린다
    display: "standalone",
    lang: "ko",
  });
});

test("없는 서점은 404", async () => {
  expect((await get("nobody")).status).toBe(404);
});

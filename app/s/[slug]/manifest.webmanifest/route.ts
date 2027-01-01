// 서점별 웹 앱 manifest. 설치하면 그 서점 이름으로 그 서점 화면이 열린다. 공개 정보만 담는다.
import { createClient } from "@/lib/supabase/server";

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug.toLowerCase();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("public_store_profile", { p_slug: slug });
  if (error) return new Response(null, { status: 500 });
  const store = data?.[0];
  if (!store) return new Response(null, { status: 404 });

  return Response.json(
    {
      id: `/s/${slug}`,
      name: store.name,
      short_name: store.name,
      start_url: `/s/${slug}`,
      // 로그인(/login)도 앱 안에서 열리게 사이트 전체를 범위로 둔다
      scope: "/",
      display: "standalone",
      lang: "ko",
      background_color: "#f6f2ea",
      theme_color: "#f6f2ea",
      icons: [
        { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
        // 그림이 가운데 안전 영역 안에 있어 같은 파일을 마스크용으로도 쓴다
        { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    { headers: { "Content-Type": "application/manifest+json" } },
  );
}

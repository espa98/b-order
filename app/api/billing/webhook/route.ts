// 결제사 웹훅. 서명이 맞는 결제 이벤트만 반영한다. 같은 결제 ID는 DB가 한 번만 센다.
import { getProvider } from "@/lib/billing/provider";
import { applyPayment } from "@/lib/billing/server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const provider = await getProvider();
  if (!provider) return new Response(null, { status: 404 });
  // 서명은 원문 그대로의 본문으로 검증한다
  const event = provider.parseWebhook(await request.text(), request.headers);
  if (!event) return new Response(null, { status: 401 });
  try {
    await applyPayment(event, request.headers.get("origin") ?? undefined);
  } catch {
    // 결제사가 다시 보내도록 실패로 답한다
    return new Response(null, { status: 500 });
  }
  return new Response(null, { status: 200 });
}

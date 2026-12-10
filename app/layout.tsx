import type { Metadata } from "next";
import localFont from "next/font/local";
import { ToastProvider } from "@/components/toast";
// 시안의 서점 이름·페이지 제목용 명조(본문은 Pretendard). 빌드가 외부에서 글꼴을 받지 않게 패키지에 든 파일을 쓴다.
// 한글 글리프는 unicode-range로 나뉘어 있어 브라우저가 필요한 조각만 받는다.
import "@fontsource/noto-serif-kr/600.css";
import "@fontsource/noto-serif-kr/700.css";
import "./globals.css";

const pretendard = localFont({
  src: "../node_modules/pretendard/dist/web/variable/woff2/PretendardVariable.woff2",
  variable: "--font-pretendard",
  weight: "45 920",
  display: "swap",
});

export const metadata: Metadata = {
  title: "B-ORDER",
  description: "독립서점 주문 관리 서비스",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko" className={pretendard.variable}>
      <body className="font-sans antialiased">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}

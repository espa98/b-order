"use client";

// 카메라 바코드 스캔 버튼. 읽은 ISBN은 키보드 스캐너 입력과 같은 길로 넘긴다.
import { ScanBarcode } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Modal } from "@/components/modal";
import { Button } from "@/components/ui/button";
import { cameraError } from "@/lib/scan/camera-error";
import { startIsbnScan } from "@/lib/scan/session";

export function ScanButton({ onIsbn }: { onIsbn: (isbn: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="outline" aria-label="카메라로 바코드 찍기" className="min-h-11 min-w-11 shrink-0" onClick={() => setOpen(true)}>
        <ScanBarcode aria-hidden className="size-5" />
      </Button>
      {open && (
        <Modal title="바코드 찍기" description="책 뒤표지의 ISBN 바코드를 화면 가운데에 비춰 주세요." onClose={() => setOpen(false)}>
          <Camera onIsbn={(isbn) => { setOpen(false); onIsbn(isbn); }} />
        </Modal>
      )}
    </>
  );
}

/** 창이 열려 있는 동안만 카메라를 쓴다 */
function Camera({ onIsbn }: { onIsbn: (isbn: string) => void }) {
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const [error, setError] = useState("");
  const found = useRef(onIsbn);
  useEffect(() => { found.current = onIsbn; });

  useEffect(() => {
    if (!video) return;
    const session = startIsbnScan(
      async (onText) => {
        // 라이브러리는 창을 열 때만 받는다
        const { BrowserMultiFormatOneDReader } = await import("@zxing/browser");
        return new BrowserMultiFormatOneDReader().decodeFromConstraints(
          { audio: false, video: { facingMode: { ideal: "environment" } } },
          video,
          (result) => { if (result) onText(result.getText()); },
        );
      },
      (isbn) => found.current(isbn),
    );
    session.ready.catch((reason) => setError(cameraError(reason)));
    return session.stop;
  }, [video]);

  return (
    <>
      <video ref={setVideo} muted playsInline aria-label="카메라 화면" className="aspect-video w-full rounded-lg bg-black object-cover" />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </>
  );
}

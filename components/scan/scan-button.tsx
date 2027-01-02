"use client";

// 카메라 바코드 스캔 버튼. 읽은 ISBN은 키보드 스캐너 입력과 같은 길로 넘긴다.
import { ScanBarcode } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Modal } from "@/components/modal";
import { PhotoInput } from "@/components/scan/photo-input";
import { Button } from "@/components/ui/button";
import { cameraDecode } from "@/lib/scan/camera";
import { cameraError } from "@/lib/scan/camera-error";
import { startIsbnScan } from "@/lib/scan/session";

export function ScanButton({ onIsbn }: { onIsbn: (isbn: string) => void }) {
  const [open, setOpen] = useState(false);
  const done = (isbn: string) => { setOpen(false); onIsbn(isbn); };
  return (
    <>
      <Button type="button" variant="outline" aria-label="카메라로 바코드 찍기" className="min-h-11 min-w-11 shrink-0" onClick={() => setOpen(true)}>
        <ScanBarcode aria-hidden className="size-5" />
      </Button>
      {open && (
        <Modal title="바코드 찍기" description="책 뒤표지의 ISBN 바코드를 네모 안에 맞춰 주세요." onClose={() => setOpen(false)}>
          <Camera onIsbn={done} />
          <PhotoInput onIsbn={done} />
        </Modal>
      )}
    </>
  );
}

/** 창이 열려 있는 동안만 카메라를 쓴다 */
function Camera({ onIsbn }: { onIsbn: (isbn: string) => void }) {
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const found = useRef(onIsbn);
  useEffect(() => { found.current = onIsbn; });

  useEffect(() => {
    if (!video) return;
    const session = startIsbnScan(cameraDecode(video, setInfo), (isbn) => found.current(isbn));
    session.ready.catch((reason) => setError(cameraError(reason)));
    return session.stop;
  }, [video]);

  return (
    <>
      <div className="relative">
        <video ref={setVideo} muted playsInline aria-label="카메라 화면" className="aspect-video w-full rounded-lg bg-black object-cover" />
        {/* 이 틀 안만 읽는다. 크기는 lib/scan/region.ts의 GUIDE와 같아야 한다 */}
        <div aria-hidden className="pointer-events-none absolute top-[30%] left-[15%] h-[40%] w-[70%] rounded border-2 border-white shadow-[0_0_0_1px_black]" />
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {info && <p className="text-xs break-all text-muted-foreground">진단: {info}</p>}
    </>
  );
}

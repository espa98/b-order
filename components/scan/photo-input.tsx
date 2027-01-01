"use client";

// 실시간 영상이 흐린 휴대폰용: 기본 카메라(자동 초점)로 찍은 사진에서 ISBN을 읽는다.
import { useState } from "react";
import { isbnFromPhoto } from "@/lib/scan/photo";

export function PhotoInput({ onIsbn }: { onIsbn: (isbn: string) => void }) {
  const [message, setMessage] = useState("");

  async function read(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    setMessage("사진을 읽는 중…");
    const isbn = await isbnFromPhoto(file).catch(() => null);
    input.value = ""; // 같은 사진을 다시 골라도 읽게
    if (isbn) return onIsbn(isbn);
    setMessage("바코드를 읽지 못했어요. 바코드가 크고 선명하게 다시 찍어 주세요.");
  }

  return (
    <div className="flex flex-col gap-2">
      <label className="flex min-h-11 cursor-pointer items-center justify-center rounded-lg border bg-card px-3 text-sm font-medium focus-within:ring-3 focus-within:ring-ring/50">
        영상이 흐리면: 사진으로 읽기
        <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => void read(e.target)} />
      </label>
      {message && <p role="status" className="text-sm">{message}</p>}
    </div>
  );
}

export function cameraError(error: unknown) {
  return (error as { name?: string })?.name === "NotAllowedError"
    ? "카메라 권한이 없어요. 브라우저 설정에서 허용하거나 번호를 직접 입력해 주세요."
    : "카메라를 켤 수 없어요. 번호를 직접 입력해 주세요.";
}

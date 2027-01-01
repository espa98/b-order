/** 초점·확대를 지원하는 카메라에서만 켠다. 실패해도 스캔은 그대로 한다. */
export async function tuneCamera(track: MediaStreamTrack) {
  try {
    const can = (track.getCapabilities?.() ?? {}) as { focusMode?: string[]; zoom?: { max: number } };
    const advanced: object[] = [];
    if (can.focusMode?.includes("continuous")) advanced.push({ focusMode: "continuous" });
    if (can.zoom) advanced.push({ zoom: Math.min(2, can.zoom.max) });
    if (advanced.length) await track.applyConstraints({ advanced } as MediaTrackConstraints);
  } catch (error) {
    console.warn("카메라 초점·확대 설정 실패", error);
  }
}

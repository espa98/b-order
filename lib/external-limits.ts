// 공용 API 키의 하루 한도. 방문자가 일으키는 호출은 70%에서 멈춰 서점 멤버 몫을 남긴다(AI의 BR-06과 같은 비율).
const DAILY = { yes24: 20_000, library: 30_000 } as const;
const VISITOR_PERCENT = 70;

export type ExternalService = keyof typeof DAILY;
export const dailyLimit = (service: ExternalService, member: boolean) =>
  member ? DAILY[service] : (DAILY[service] * VISITOR_PERCENT) / 100;

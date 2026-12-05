// 요금제 한도(F-PLAN-01·02): 80%부터 대표에게 알린다. 초과 시 막는 일은 DB 함수가 한다.
export type Usage = {
  members: number; pendingInvites: number; maxMembers: number;
  books: number; maxBooks: number | null;
  aiPublic: number; aiMember: number; maxAi: number;
  yes24: number;
};

export const percent = (used: number, max: number | null) =>
  max && max > 0 ? Math.min(Math.round((used / max) * 100), 100) : 0;

/** 계정 수는 초대 때 세는 방식대로 대기 중 초대를 더한다 */
export function nearLimits(u: Usage) {
  return [
    { label: "계정 수", used: u.members + u.pendingInvites, max: u.maxMembers },
    { label: "등록 도서", used: u.books, max: u.maxBooks },
    { label: "이번 달 AI 사용", used: u.aiPublic + u.aiMember, max: u.maxAi },
  ].filter((x): x is { label: string; used: number; max: number } => !!x.max && x.used >= x.max * 0.8);
}

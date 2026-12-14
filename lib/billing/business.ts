// 사업자 정보(Q-05). 사업자등록번호는 숫자 10자리와 체크 숫자로 검사한다. DB 함수가 같은 규칙으로 다시 검사한다.

export const digitsOnly = (value: string) => value.replace(/\D/g, "");

/** 가중치 1,3,7,1,3,7,1,3,5 + (9번째 숫자×5÷10의 몫) */
export function isValidBusinessNo(value: string) {
  const d = digitsOnly(value);
  if (!/^\d{10}$/.test(value.replace(/-/g, "")) || d.length !== 10) return false;
  const weights = [1, 3, 7, 1, 3, 7, 1, 3, 5];
  const sum = weights.reduce((acc, w, i) => acc + Number(d[i]) * w, 0) + Math.floor((Number(d[8]) * 5) / 10);
  return (10 - (sum % 10)) % 10 === Number(d[9]);
}

/** 1234567891 → 123-45-67891 */
export const formatBusinessNo = (value: string) => {
  const d = digitsOnly(value);
  return d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 5)}-${d.slice(5)}` : value;
};


/** 입력 중 표시: 숫자만 남기고 000-00-00000으로 끊는다. 10자리를 넘으면 잘라내지 않고 그대로 두어 검사에 걸리게 한다. */
export const typeBusinessNo = (value: string) => {
  const d = digitsOnly(value);
  return d.length > 10 ? d : [d.slice(0, 3), d.slice(3, 5), d.slice(5)].filter(Boolean).join("-");
};

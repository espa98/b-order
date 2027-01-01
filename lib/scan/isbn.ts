/** 책 바코드(EAN-13)에서 ISBN만 받는다. 가격 부가기호·일반 상품·잘못 읽힌 값은 null. */
export function isbnFromBarcode(text: string) {
  if (!/^97[89]\d{10}$/.test(text)) return null;
  const sum = [...text].reduce((total, digit, i) => total + Number(digit) * (i % 2 ? 3 : 1), 0);
  return sum % 10 === 0 ? text : null;
}

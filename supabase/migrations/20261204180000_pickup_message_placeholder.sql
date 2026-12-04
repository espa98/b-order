-- 수령 안내 문구의 치환자를 요구사항 F-ORD-05의 {보관마감일}로 통일한다({보관기한}은 더 쓰지 않는다).
alter table stores alter column pickup_message_template
  set default '{고객명}님, 주문하신 {도서명} 수령 가능합니다. {보관마감일}까지 {서점명}에 방문해 주세요.';

-- 이미 만든 서점의 문구도 바꾼다(서점이 고쳐 쓴 나머지 글은 그대로)
update stores set pickup_message_template = replace(pickup_message_template, '{보관기한}', '{보관마감일}')
 where pickup_message_template like '%{보관기한}%';

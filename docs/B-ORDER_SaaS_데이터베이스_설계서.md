# B-ORDER 데이터베이스 설계서 (ERD 포함)

Dec 3, 2026 · @Gangdon Cho · v1.1

> **v1.1 (2026-12-05, 9단계 구현 반영):** `invitations.expired_at` 추가, 8장에 `cancel_ownership_transfer`·`store_member_names`·판매 통계 함수 추가와 설정·직원 함수의 검사 보강, 로고 저장소 정책(6.3), 예약 작업 구현 범위(9장). `B-ORDER_SaaS_DB_스키마.sql`은 초기 초안 그대로이며 이후 변경은 `supabase/migrations/`가 기준이다.
>
> **v1.2 초안 (2026-12-14):** 발주 테이블·함수(4.2.1, 8.2)와 매입처·서점·입고·반품의 열 추가. 1단계(매입처·서점 열, purchase_orders·purchase_order_items, 작성·확정·취소·발신 정보 함수)는 `20261214090000_purchase_orders.sql`로 구현했고, 나머지는 설계 초안이다.

> 기준: `B-ORDER_SaaS_기획서.md` v1.8(5장 데이터 설계), `B-ORDER_SaaS_PRD.md` v1.3, `B-ORDER_SaaS_기능별_요구사항_정의서.md` v1.0, `B-ORDER_SaaS_화면구조_설계서.md` v1.0, `B-ORDER_SaaS_사용자흐름_설계서.md` v1.0.
> 대상 DB: **Supabase PostgreSQL 16 (서울 리전)**. 함께 저장한 `B-ORDER_SaaS_DB_스키마.sql`이 이 문서의 테이블·제약·인덱스·RLS를 그대로 옮긴 초기 마이그레이션 초안이다(로컬 PostgreSQL 16에서 실행 검증).

---

## 1. 설계 원칙

| # | 원칙 | 근거 |
| --- | --- | --- |
| D-01 | 서점에 속한 모든 테이블에 `store_id uuid not null`과 RLS. RLS가 꺼진 서점 테이블은 배포 전 검사(6.4)로 막는다 | 기획 5.1-1, NFR 격리 |
| D-02 | 서점 소속 확인은 `is_store_member(store_id, roles)` 하나로 한다 | 기획 5.1-2 |
| D-03 | 재고 수량·주문 상태·멤버십은 **DB 함수로만** 바꾼다. 해당 테이블에는 insert/update/delete 정책을 만들지 않는다 | 기획 5.1-3 |
| D-04 | 주문번호, 도서 코드, 슬러그, 중복 제출 키는 unique 제약. **ISBN은 unique가 아니다** | BR-12 |
| D-05 | 재고 수량은 **음수 허용**, 하한 없음. 모든 변동은 도서 행 `FOR UPDATE` 안에서 처리하고 `stock_movements`에 남겨 "보유 = 이력 합계"를 유지 | BR-13, Q-20 |
| D-06 | 기본 키 `uuid`(gen_random_uuid), 시각 `timestamptz`, 금액 원 단위 `integer` | 기획 5.1-6 |
| D-07 | 서점 하위 테이블의 외래 키는 **(store_id, id) 복합 키**로 건다. 다른 서점의 도서·고객·주문을 참조하는 행이 DB에서 불가능해진다 | 격리 이중 안전장치 |
| D-08 | 이력성 테이블(`stock_movements`, `audit_logs`, `order_events`)은 수정·삭제 불가(트리거로 차단). 예외는 해지 서점의 보관 기간이 지난 행 삭제뿐(10.1) | 감사 |
| D-09 | 고정 값은 PostgreSQL enum. 화면 문구는 앱에서 매핑 | 기획 5.1-5 |
| D-10 | 방문자(anon)는 어떤 테이블도 select 불가. 공개 데이터는 `public_store_profile(slug)`(서점 랜딩)와 `public_plans()`(P-01 요금제) 두 함수뿐 | BR-04 |

---

## 2. 스키마 구성

| 스키마 | 용도 |
| --- | --- |
| `auth` | Supabase Auth 관리(`auth.users`). 직접 수정하지 않음 |
| `public` | 모든 서비스 테이블·함수 |
| `private` | 앱에서 노출하지 않는 내부 함수(트리거 함수, 번호 발급 등). PostgREST에 공개하지 않음 |

---

## 3. 열거형 (enum)

| enum | 값 | 쓰는 곳 |
| --- | --- | --- |
| `store_status` | trial, active, past_due, read_only, suspended, closed | stores.status |
| `member_role` | owner, staff | memberships, invitations |
| `member_status` | active, removed | memberships |
| `order_status` | received(접수), confirmed(확인), awaiting_stock(입고대기), ready(수령가능), completed(완료), canceled(취소), returned(반품) | orders.status |
| `order_channel` | phone, dm, visit, other | orders.channel |
| `payment_method` | cash, card, transfer, other | sales.payment_method |
| `movement_type` | receive, adjust, reserve, release, sale, sale_return | stock_movements.type |
| `adjust_reason` | stock_count(실사 차이), damage_loss(파손·분실), supplier_return(매입처 반품), receipt_error(입고 오류), other | stock_movements.adjust_reason |
| `content_channel` | instagram, facebook_blog, pop | contents.channel |
| `ai_kind` | search, content | ai_usage.kind |
| `subscription_status` | trialing, active, past_due, canceled | subscriptions.status |
| `invoice_status` | pending, paid, failed, refunded | invoices.status |
| `transfer_status` | pending, accepted, declined, canceled, expired | ownership_transfers.status |
| `po_status` (R4 초안) | draft(작성 중), ordered(발주), partial(일부 입고), completed(입고 완료), canceled(취소) | purchase_orders.status |
| `supplier_return_status` (R4 초안) | requested, accepted, partially_rejected, rejected | supplier_returns.status |
| `adjust_reason` 추가 (R4 초안) | return_rejected(반품 반려 복원) | stock_movements.adjust_reason |

> `store_status`에 `read_only`를 추가했다(기획 5.2는 past_due까지만). 결제 실패 유예가 끝난 상태(UF-18)를 구분하기 위해서다. 상태별 허용: trial·active 모두 허용, past_due 모두 허용+배너, read_only 읽기와 `complete_order`(수령가능 주문)만, suspended·closed 멤버 접근 불가·랜딩 준비 중.

---

## 4. 테이블 정의

표기: **PK** 기본 키, **FK** 외래 키, **UQ** unique, **NN** not null, 기본값은 `=`.

### 4.1 플랫폼·테넌트

#### profiles — 사용자 공통 정보
| 열 | 타입 | 제약 | 설명 |
| --- | --- | --- | --- |
| id | uuid | PK, FK auth.users(id) on delete cascade | 가입 시 트리거로 생성 |
| display_name | text | NN | 이름 |
| phone | text | | 연락처 |
| email | text | NN | auth.users.email 사본(초대 대조용) |
| created_at | timestamptz | NN = now() | |

#### platform_admins — 슈퍼유저 명단
| 열 | 타입 | 제약 | 설명 |
| --- | --- | --- | --- |
| user_id | uuid | PK, FK profiles | 화면에서 추가 불가(SQL로만) |
| created_at | timestamptz | NN = now() | |

#### plans — 요금제 (공용)
| 열 | 타입 | 제약 | 설명 |
| --- | --- | --- | --- |
| id | text | PK | 'pilot', 'basic', 'pro' 등 |
| name | text | NN | 표시 이름 |
| monthly_price | integer | NN = 0 | 원 |
| max_members | integer | NN | 대표 포함 계정 수 |
| max_books | integer | | null = 무제한 |
| max_ai_per_month | integer | NN | 서점 월 AI 한도(방문자 몫 70% 포함) |
| features | jsonb | NN = '{}' | 기능 스위치 |
| is_public | boolean | NN = true | 요금제 비교에 노출(pilot은 false) |

> 파일럿(BR-10): `pilot` 행은 pro와 같은 한도, 가격 0, 비공개.

#### stores — 서점(테넌트)과 서점 설정
| 열 | 타입 | 제약 | 설명 |
| --- | --- | --- | --- |
| id | uuid | PK | |
| name | text | NN | |
| slug | citext | NN, UQ, check `^[a-z0-9][a-z0-9-]{2,29}$`(text로 비교해 **소문자만 저장**) | 랜딩 주소. 조회는 대소문자 구분 없음 |
| status | store_status | NN = 'trial' | |
| plan_id | text | NN, FK plans | |
| trial_ends_at | timestamptz | | |
| address, phone, business_hours | text | | 매장 정보(E-01) |
| logo_url | text | | Supabase Storage 경로 |
| order_prefix | text | NN = 'OB', check `^[A-Z]{1,4}$` | 주문번호 접두어 |
| order_seq_date | date | | 주문번호 일련번호 기준일 |
| order_seq | integer | NN = 0 | 그날 일련번호(`OB-261203-001`) |
| book_seq | integer | NN = 0 | 도서 코드 일련번호(`OB-B000123`) |
| pickup_hold_days | integer | NN = 14, check 1~60 | 보관 일수 |
| pickup_message_template | text | NN | 수령 안내 문구 템플릿. 치환자 `{고객명}` `{도서명}` `{권수}` `{금액}` `{서점명}` `{영업시간}` `{보관마감일}`(F-ORD-05) |
| genres | text[] | NN = '{}' | 선호 장르 |
| support_access_until | timestamptz | | 지원 접근 허용 끝 시각(BR-08, 72시간) |
| suspended_reason | text | | 슈퍼유저 정지 사유 |
| status_before_suspend | store_status | | 정지 전 상태. 정지를 풀 때 되돌린다 |
| created_at | timestamptz | NN = now() | |
| closed_at | timestamptz | | 해지 시각 |

#### memberships — 서점 내 역할의 원본
| 열 | 타입 | 제약 | 설명 |
| --- | --- | --- | --- |
| id | uuid | PK | |
| store_id | uuid | NN, FK stores | |
| user_id | uuid | NN, FK profiles | |
| role | member_role | NN | |
| status | member_status | NN = 'active' | |
| invited_by | uuid | FK profiles | |
| created_at | timestamptz | NN = now() | |
| removed_at | timestamptz | | |

- **UQ `memberships_one_store_per_user`**: (user_id) where status='active' → 한 계정 = 한 서점 (BR-05, BR-06)
- **UQ `memberships_one_owner_per_store`**: (store_id) where role='owner' and status='active' → 서점당 대표 1명 (BR-03)

#### invitations — 직원(또는 파일럿 대표) 초대
| 열 | 타입 | 제약 | 설명 |
| --- | --- | --- | --- |
| id | uuid | PK | |
| store_id | uuid | NN, FK stores | |
| email | citext | NN | |
| role | member_role | NN = 'staff' | 파일럿 서점 생성 시에만 owner |
| token_hash | text | NN, UQ | SHA-256. 원문은 메일에만 |
| expires_at | timestamptz | NN | 7일 |
| accepted_at, canceled_at | timestamptz | | |
| expired_at | timestamptz | | 만료 처리(pg_cron)가 표시한 시각. 재발송하면 비운다. 만료 판정의 기준은 `expires_at` |
| invited_by | uuid | FK profiles | 파일럿은 슈퍼유저 |
| created_at | timestamptz | NN = now() | |

- UQ (store_id, email) where accepted_at is null and canceled_at is null → 같은 사람에게 대기 초대 1건

#### ownership_transfers — 대표 양도 요청 (UF-15)
| 열 | 타입 | 제약 | 설명 |
| --- | --- | --- | --- |
| id | uuid | PK | |
| store_id | uuid | NN, FK stores | |
| from_user_id, to_user_id | uuid | NN, FK profiles | |
| status | transfer_status | NN = 'pending' | |
| expires_at | timestamptz | NN | 7일 |
| decided_at | timestamptz | | |
| created_at | timestamptz | NN = now() | |

- UQ (store_id) where status='pending' → 진행 중 요청 1건

#### subscriptions / invoices — 구독·청구 (R3, 결제사 Q-04)
| 테이블 | 열 |
| --- | --- |
| subscriptions | id PK, store_id NN **UQ**, plan_id FK, status subscription_status, current_period_end, grace_until(유예 끝), billing_customer_key, canceled_at, updated_at |
| invoices | id PK, store_id NN, amount integer, period text(YYYY-MM), status invoice_status, paid_at, provider_payment_id **UQ**, created_at |

#### usage_counters — 월 사용량 집계
| 열 | 타입 | 제약 | 설명 |
| --- | --- | --- | --- |
| store_id | uuid | PK(store_id, month) | |
| month | text | check `^\d{4}-\d{2}$` | |
| order_count | integer | NN = 0 | |
| yes24_count | integer | NN = 0 | |
| library_count | integer | NN = 0 | 정보나루 호출 수 |
| ai_public_count | integer | NN = 0 | 방문자 AI (월 한도의 70%까지) |
| ai_member_count | integer | NN = 0 | 대표·직원 AI |

> 슈퍼유저 AI는 서점 한도에 넣지 않는다(BR-09). `ai_usage`에는 남기되 store_id를 null로 둔다.

#### platform_settings (1행) / notices / ranking_cache
| 테이블 | 열 |
| --- | --- |
| platform_settings | id boolean PK = true check(id), yes24_data_to_ai boolean = false, reserved_slugs text[], default_plan_id text FK plans = 'basic'(셀프 가입 체험의 한도), updated_at |
| notices | id PK, title, body, starts_at, ends_at, created_by, created_at — A-06 공지, 모든 서점 백오피스 배너 |
| external_errors | id bigint identity, service(yes24/library/ai/payment), detail(오류 코드 200자 이하), created_at — A-08. 서점·질문·개인정보는 남기지 않음 |
| ranking_cache | id PK, kind text(bestseller/steady/new/library/library_book), period text(daily/weekly/monthly), category text, payload jsonb, fetched_at, expires_at — UQ(kind, period, category). 예스24 순위 공용 캐시 6시간 |

### 4.2 도서·재고·매입처

#### books — 서점 도서
| 열 | 타입 | 제약 | 설명 |
| --- | --- | --- | --- |
| id | uuid | PK, UQ(store_id, id) | |
| store_id | uuid | NN, FK stores | |
| book_code | text | NN, **UQ(store_id, book_code)** | `OB-B000123` |
| isbn13 | text | check `^\d{13}$` 또는 null | **unique 아님**, 검색 인덱스 |
| variant_label | text | | 구분명(사인본·중고 등) |
| yes24_goods_no | text | | |
| title | text | NN | |
| author, publisher | text | | |
| list_price | integer | check ≥ 0 | 정가 |
| price | integer | NN, check ≥ 0 | **판매가**(멤버만) |
| avg_cost | integer | | 이동평균 매입가 |
| last_cost | integer | | 최근 매입가 |
| default_supplier_id | uuid | FK (store_id, id) suppliers | |
| on_hand_qty | integer | NN = 0, **하한 없음** | 보유(음수 = 입고 전 판매분) |
| reserved_qty | integer | NN = 0, check ≥ 0 | 예약 |
| available_qty | integer | generated `on_hand_qty - reserved_qty` stored | 가용 |
| negative_since | timestamptz | | 보유가 음수가 된 시각(7일 경고용, 0 이상 되면 null) |
| safety_stock | integer | NN = 0 | |
| tags | text[] | NN = '{}' | |
| memo | text | | 내부 메모 |
| is_active | boolean | NN = true | |
| import_batch | uuid | | CSV 일괄 등록으로 만든 도서의 파일 묶음. 입고 전표가 없으면 "입고 정리 대기" |
| import_qty | integer | check ≥ 0 | 파일에 적힌 재고수량. 입고 정리 화면의 수량 기본값일 뿐 재고가 아님 |
| created_by | uuid | FK profiles | |
| created_at, updated_at | timestamptz | NN | |

- 같은 ISBN이 이미 있으면 `create_book`이 `variant_label` 필수 검사(UF-13). DB 제약은 두지 않는다(기존 자료 이관 대비).
- 표지·소개 원문은 저장하지 않는다(예스24 약관). 표지는 요청 시 예스24 이미지 주소로 표시.

#### suppliers — 매입처
id PK, store_id NN, name NN, kind text(총판·출판사·기타), contact, phone, memo, is_active = true, created_at. UQ(store_id, name).

#### receipts / receipt_items — 입고 전표
| 테이블 | 열 | 제약 |
| --- | --- | --- |
| receipts | id, store_id, supplier_id, received_at date, invoice_no, memo, actor_id, created_at, idempotency_key uuid, **canceled_at, canceled_by, cancel_reason** | FK (store_id, supplier_id). UQ(store_id, idempotency_key) where not null (C-04: 같은 요청은 한 번만 입고). check (canceled_at is null) = (cancel_reason is null). 취소한 전표는 매입처별 집계(sales_by_supplier)·최근 매입가에서 뺀다 |
| receipt_items | id, store_id, receipt_id, book_id, qty integer check > 0, unit_cost integer, **list_price** integer(입고 시점 정가), **purchase_rate** numeric(4,1) check 0~100 | FK (store_id, receipt_id), (store_id, book_id). 단가 = 정가 × 매입율(원 단위 반올림), 매입금액 = 단가 × 수량 |

#### stock_lots — 매입율별 재고
| 열 | 타입 | 제약 | 설명 |
| --- | --- | --- | --- |
| id, store_id, book_id | uuid | FK (store_id, book_id) books | |
| purchase_rate | numeric(4,1) | check 0~100, null 허용 | null = 매입율 미정(매입율 없이 입고, 로트 도입 전 재고) |
| qty | integer | **음수 허용** | 그 매입율의 보유. books.on_hand_qty = 도서의 로트 qty 합계 |
| created_at, updated_at | timestamptz | | |

- UQ(store_id, book_id, purchase_rate) **nulls not distinct**. RLS select: `can_read_store(store_id)`. 쓰기는 재고 함수로만(규칙 2).
- 판매·조정에서 로트를 고르지 않으면: 수량이 0이 아닌 로트가 1개면 그 로트, 0개면 가장 최근 로트(없으면 미정 로트), **2개 이상이면 오류 `LOT_REQUIRED`**(사용자가 고른다).
- 고른 로트는 음수가 될 수 있고(BR-13), 같은 매입율 입고가 먼저 메운다. 판매 반품의 재입고는 그 주문에서 가장 많이 판 로트로 돌아간다.

#### stock_movements — 재고 변동 전체 이력 (수정·삭제 불가)

> 보유를 바꾼 이력(입고·조정·판매·반품 재입고)은 `lot_id`(FK (store_id, lot_id) stock_lots)로 어느 매입율 로트였는지 남긴다. 예약·해제는 도서 단위라 null.

| 열 | 타입 | 제약 | 설명 |
| --- | --- | --- | --- |
| id | uuid | PK, UQ(store_id, id) | |
| store_id, book_id | uuid | NN, FK (store_id, book_id) | |
| type | movement_type | NN | |
| qty_delta | integer | NN, check ≠ 0 | 보유 증감(예약·해제는 0이 아닌 예약 증감) |
| affects | text | NN, check in ('on_hand','reserved') | 어느 수량을 바꿨는지 |
| on_hand_after | integer | NN | 변동 후 보유 |
| adjust_reason | adjust_reason | type='adjust'일 때 NN | |
| supplier_id | uuid | FK suppliers | 매입처 반품 조정일 때 NN |
| order_id, receipt_id, return_id | uuid | FK | 출처 |
| memo | text | | |
| actor_id | uuid | NN, FK profiles | |
| created_at | timestamptz | NN = now() | |
| idempotency_key | uuid | UQ(store_id, idempotency_key) where not null | 재고 조정의 중복 제출 방지(C-04). 입고는 receipts의 키를 쓴다 |

- 검사: `sum(qty_delta) where affects='on_hand'` = `books.on_hand_qty` (pgTAP·야간 점검 쿼리)

#### supplier_returns / supplier_return_items — 매입처 반품 전표 (BR-13)
| 테이블 | 열 | 제약 |
| --- | --- | --- |
| supplier_returns | id, store_id, supplier_id, returned_at date, memo, actor_id, created_at | FK (store_id, supplier_id) |
| supplier_return_items | id, store_id, supplier_return_id, book_id, **adjust_movement_id**, qty > 0, unit_cost | **UQ(adjust_movement_id)** — 조정 1건은 전표 1번만. FK (store_id, adjust_movement_id) stock_movements |

- "반품 처리 대기"(K-08) = `stock_movements where type='adjust' and adjust_reason='supplier_return'` 중 `supplier_return_items`에 연결이 없는 행. 뷰 `v_pending_supplier_returns`로 제공.
- 수량 일치(조정 감소량 = 반품 수량)와 매입처 일치는 `create_supplier_return` 안에서 검사.

#### restock_watches — 입고 안내 대상
id, store_id, book_id, customer_id, notified_at, created_at. UQ(store_id, book_id, customer_id) where notified_at is null.

#### 4.2.1 발주 (R4 초안)

| 테이블 | 열 | 제약 |
| --- | --- | --- |
| purchase_orders | id, store_id, po_no, supplier_id, status po_status = 'draft', ordered_at date, expected_at date, memo(500자), canceled_at, cancel_reason, created_by, created_at, updated_at, idempotency_key uuid | UQ(store_id, id), UQ(store_id, po_no), UQ(store_id, idempotency_key), FK (store_id, supplier_id) |
| purchase_order_items | id, store_id, po_id, book_id, line_no, qty 1~100000, list_price(저장·확정 때의 정가), memo(200자). 결품 열(shortage_qty, shortage_reason)은 2단계 | UQ(store_id, id), UQ(po_id, book_id), FK (store_id, po_id), (store_id, book_id) |
| purchase_order_item_sources | store_id, po_item_id, order_item_id | PK(po_item_id, order_item_id), FK 모두 (store_id, …) 복합. 한 발주 줄이 여러 주문 품목을 채울 수 있다 |

- **입고 수량은 저장하지 않는다.** 취소되지 않은 전표의 `receipt_items.po_item_id` 합계로 계산해, 전표 취소와 어긋날 수 없게 한다. 상태만 저장하고 `private.refresh_po_status`가 다시 정한다.
- 발주는 재고를 바꾸지 않으므로 `stock_movements`를 남기지 않는다. 처리 이력은 `audit_logs`(K-16의 이력).
- 발주번호 일련은 `stores.po_seq_date`, `stores.po_seq`.

**기존 테이블 열 추가 (R4 초안)**

| 테이블 | 열 | 설명 |
| --- | --- | --- |
| suppliers | fax, email citext, business_no(체크 숫자 검사, null 허용), partner_code, address | 거래처 식별. contact = 담당자, phone = 전화 |
| stores | fax, po_seq_date, po_seq | |
| receipt_items | po_item_id FK(null 허용), statement_qty ≥ 0 | qty 검사를 `qty > 0 or (qty = 0 and statement_qty > 0)`로 완화. qty 0 줄은 재고 이력 없음 |
| receipts | diff_resolved_at, diff_resolved_by, diff_note | "확인 필요" = statement_qty ≠ qty인 줄이 있고 diff_resolved_at is null |
| supplier_returns | status supplier_return_status, settled_at, settled_by, settle_note | 이미 있는 행은 accepted로 채운다 |
| supplier_return_items | rejected_qty ≥ 0 (≤ qty) | 인정 수량 = qty − rejected_qty |

`order_items`의 supplier_id·purchase_ordered_at·expected_at·purchase_memo는 남겨 두고 더 쓰지 않는다(`set_order_item_purchase`는 새 마이그레이션에서 없앤다).

### 4.3 고객·주문·판매

#### customers — 고객 기록
| 열 | 타입 | 제약 | 설명 |
| --- | --- | --- | --- |
| id | uuid | PK, UQ(store_id, id) | |
| store_id | uuid | NN | |
| name | text | NN | |
| phone | text | | 표시용 |
| phone_normalized | text | | 숫자만. **UQ(store_id, phone_normalized) where merged_into is null** |
| email | citext | | |
| favorite_genres | text[] | NN = '{}' | |
| memo | text | | |
| marketing_opt_in | boolean | NN = false | |
| marketing_opt_in_at | timestamptz | | |
| merged_into | uuid | FK (store_id, id) customers | 병합된 고객 |
| total_orders, total_amount | integer | NN = 0 | 누적(완료 기준, 함수가 갱신) |
| last_order_at | timestamptz | | |
| created_at, updated_at | timestamptz | NN | |

#### orders — 주문
| 열 | 타입 | 제약 | 설명 |
| --- | --- | --- | --- |
| id | uuid | PK, UQ(store_id, id) | |
| store_id | uuid | NN | |
| order_no | text | NN, **UQ(store_id, order_no)** | |
| customer_id | uuid | NN, FK (store_id, customer_id) | |
| channel | order_channel | NN | |
| status | order_status | NN = 'received' | 함수로만 변경 |
| assignee_id | uuid | FK profiles | 담당자 |
| total_amount | integer | NN, ≥ 0 | |
| memo | text | | |
| idempotency_key | uuid | NN, **UQ(store_id, idempotency_key)** | 중복 제출 방지 |
| ready_at, completed_at, canceled_at, returned_at | timestamptz | | |
| cancel_reason | text | | |
| created_by | uuid | NN, FK profiles | |
| created_at, updated_at | timestamptz | NN | |

- 보관 초과 = `status='ready' and ready_at + stores.pickup_hold_days < now()` (뷰 `v_order_overview`의 계산 열)

#### order_items — 주문 품목
id, store_id, order_id, book_id(도서 코드로 고른 도서), quantity > 0, unit_price ≥ 0(주문 시점 고정), reserved_qty ≥ 0 (≤ quantity), supplier_id, purchase_ordered_at date, expected_at date, purchase_memo text(500자 이하, 발주 메모). FK는 모두 (store_id, …) 복합.

#### order_events — 주문 처리 이력 (수정·삭제 불가)
id, store_id, order_id, from_status, to_status, note, actor_id, created_at. O-03 타임라인 출처.

#### sales — 판매 (주문당 1건)
| 열 | 타입 | 제약 | 설명 |
| --- | --- | --- | --- |
| id | uuid | PK | |
| store_id, order_id | uuid | NN, **UQ(order_id)** | 완료 두 번 눌러도 1건 |
| amount | integer | NN | 판매 금액 |
| paid_amount | integer | | 받은 금액 |
| payment_method | payment_method | NN | |
| sold_at | timestamptz | NN = now() | |
| presale | boolean | NN = false | 입고 전 판매(음수 발생) 여부 |
| actor_id | uuid | NN | |

#### returns — 판매 반품 (대표)
id, store_id, sale_id, book_id, quantity > 0, restock_qty ≥ 0 (≤ quantity), refund_amount ≥ 0, reason NN, actor_id, created_at, idempotency_key uuid.

- `idempotency_key`: 반품의 중복 제출 방지(C-04). 한 요청이 품목 수만큼 행을 만들므로 unique가 아니라 (store_id, idempotency_key) 인덱스이고, `return_sale`이 같은 키를 검사한다.
- 환불 금액은 요청 전체에 하나: 첫 품목 행에 적고 나머지는 0 (합계가 환불액).

### 4.4 콘텐츠·AI·감사

| 테이블 | 열 | 비고 |
| --- | --- | --- |
| contents | id, store_id, book_id, channel content_channel, audience, tone, memo, body NN, ai_generated bool, author_id, created_at, updated_at | 서점 내부 전용 |
| ai_usage | id, store_id(**슈퍼유저는 null**), user_id(방문자 null), is_public bool, session_key, ip_hash, kind ai_kind, query_summary(앞 100자), cache_hit bool, created_at | 분·일 제한 집계: 방문자는 (ip_hash 또는 session_key, created_at), 멤버는 (user_id, created_at). 원문 질문은 저장하지 않음 |
| audit_logs | id bigint identity, store_id(플랫폼 작업은 null), actor_id, actor_is_admin bool, action text, target_table, target_id, detail jsonb, created_at | 서점 감사(E-03)·플랫폼 감사(A-08)·지원 접근 열람 기록(action='support_view'). 수정·삭제 불가 |

---

## 5. ERD

### 5.1 전체 관계 (요약)

```mermaid
erDiagram
    PROFILES ||--o| PLATFORM_ADMINS : "슈퍼유저"
    PROFILES ||--o| MEMBERSHIPS : "활성 1개"
    STORES ||--|{ MEMBERSHIPS : "대표 1 + 직원"
    PLANS ||--o{ STORES : ""
    STORES ||--o| SUBSCRIPTIONS : ""
    STORES ||--o{ INVOICES : ""
    STORES ||--o{ USAGE_COUNTERS : "월별"
    STORES ||--o{ INVITATIONS : ""
    STORES ||--o{ OWNERSHIP_TRANSFERS : ""
    STORES ||--o{ BOOKS : ""
    STORES ||--o{ SUPPLIERS : ""
    STORES ||--o{ CUSTOMERS : ""
    STORES ||--o{ ORDERS : ""
    STORES ||--o{ CONTENTS : ""
    STORES ||--o{ AI_USAGE : ""
    STORES ||--o{ AUDIT_LOGS : ""
```

### 5.2 도서·재고·매입처

```mermaid
erDiagram
    SUPPLIERS ||--o{ BOOKS : "기본 매입처"
    SUPPLIERS ||--o{ RECEIPTS : ""
    RECEIPTS ||--|{ RECEIPT_ITEMS : ""
    BOOKS ||--o{ RECEIPT_ITEMS : ""
    BOOKS ||--o{ STOCK_MOVEMENTS : "이력"
    RECEIPTS ||--o{ STOCK_MOVEMENTS : "receive"
    SUPPLIERS ||--o{ SUPPLIER_RETURNS : ""
    SUPPLIER_RETURNS ||--|{ SUPPLIER_RETURN_ITEMS : ""
    STOCK_MOVEMENTS ||--o| SUPPLIER_RETURN_ITEMS : "조정 1건 = 반품 1건"
    BOOKS ||--o{ RESTOCK_WATCHES : ""
    SUPPLIERS ||--o{ PURCHASE_ORDERS : "R4 초안"
    PURCHASE_ORDERS ||--|{ PURCHASE_ORDER_ITEMS : ""
    BOOKS ||--o{ PURCHASE_ORDER_ITEMS : ""
    PURCHASE_ORDER_ITEMS ||--o{ RECEIPT_ITEMS : "입고"
    PURCHASE_ORDER_ITEMS ||--o{ PURCHASE_ORDER_ITEM_SOURCES : ""
    ORDER_ITEMS ||--o{ PURCHASE_ORDER_ITEM_SOURCES : ""
    CUSTOMERS ||--o{ RESTOCK_WATCHES : ""

    BOOKS {
        uuid id PK
        uuid store_id FK
        text book_code "UQ(store_id, book_code)"
        text isbn13 "검색용, 중복 허용"
        text variant_label "구분명"
        int price "판매가"
        int list_price "정가"
        int on_hand_qty "음수 허용"
        int reserved_qty
        int available_qty "계산 열"
        int avg_cost
        int last_cost
    }
    STOCK_MOVEMENTS {
        uuid id PK
        uuid book_id FK
        movement_type type
        int qty_delta
        adjust_reason adjust_reason
        uuid supplier_id FK
        int on_hand_after
    }
    SUPPLIER_RETURN_ITEMS {
        uuid id PK
        uuid supplier_return_id FK
        uuid adjust_movement_id "UQ"
        int qty
        int unit_cost
    }
```

### 5.3 고객·주문·판매·콘텐츠

```mermaid
erDiagram
    CUSTOMERS ||--o{ ORDERS : ""
    CUSTOMERS |o--o{ CUSTOMERS : "병합"
    ORDERS ||--|{ ORDER_ITEMS : ""
    BOOKS ||--o{ ORDER_ITEMS : ""
    SUPPLIERS |o--o{ ORDER_ITEMS : "발주처"
    ORDERS ||--o{ ORDER_EVENTS : "처리 이력"
    ORDERS ||--o| SALES : "주문당 1건"
    SALES ||--o{ RETURNS : ""
    BOOKS ||--o{ RETURNS : ""
    ORDERS ||--o{ STOCK_MOVEMENTS : "reserve·sale"
    BOOKS ||--o{ CONTENTS : ""
    PROFILES ||--o{ ORDERS : "담당자"

    ORDERS {
        uuid id PK
        uuid store_id FK
        text order_no "UQ(store_id, order_no)"
        uuid customer_id FK
        order_channel channel
        order_status status "함수로만 변경"
        uuid idempotency_key "UQ(store_id, key)"
        int total_amount
    }
    ORDER_ITEMS {
        uuid id PK
        uuid order_id FK
        uuid book_id FK
        int quantity
        int unit_price "주문 시점 고정"
        int reserved_qty
    }
    SALES {
        uuid id PK
        uuid order_id "UQ"
        int amount
        payment_method payment_method
        bool presale "입고 전 판매"
    }
```

---

## 6. 보안 (RLS·권한)

### 6.1 역할

| DB 역할 | 누구 | 원칙 |
| --- | --- | --- |
| anon | 방문자 | 테이블 권한 없음. `public_store_profile`·`public_plans` 실행만 |
| authenticated | 로그인 사용자(대표·직원·슈퍼유저) | 테이블 **select만** RLS로. 쓰기는 `security definer` 함수 |
| service_role | 서버(웹훅·크론·가입·AI 사용량 판정·기록, AI 라우트의 플랫폼 설정 읽기, 예스24 캐시·사용량, 외부 서비스 오류 기록) | RLS 우회. 서버 코드에서만 사용, 브라우저에 노출 금지 |

### 6.2 도우미 함수

| 함수 | 반환 | 설명 |
| --- | --- | --- |
| `is_store_member(store, roles default {owner,staff})` | boolean | 활성 멤버십 확인. 서점 상태가 suspended·closed면 false |
| `is_platform_admin()` | boolean | platform_admins에 있는지 |
| `can_support_read(store)` | boolean | 슈퍼유저이고 `stores.support_access_until > now()` |
| `can_read_store(store)` | boolean | `is_store_member(store) or can_support_read(store)` — 모든 select 정책이 사용 |
| `store_is_writable(store)` | boolean | trial·active·past_due면 true. read_only는 false(완료 예외는 함수 안에서) |
| `public_store_profile(slug)` | name, logo_url, phone, is_open | anon에 공개. 슬러그는 대소문자 구분 없이 찾음 |
| `public_plans()` | id, name, monthly_price, max_members, max_books, max_ai_per_month | anon에 공개. 공개 요금제(`is_public`)만 |

### 6.3 테이블별 정책

| 테이블 | select | insert/update/delete |
| --- | --- | --- |
| stores | `can_read_store(id)` 또는 슈퍼유저 | 대표: 설정 열만 `update_store_settings` 함수. 슈퍼유저: 상태·요금제 함수 |
| memberships, invitations, ownership_transfers | 같은 서점 멤버(직원은 자기 행·멤버 목록), 슈퍼유저 | 함수만 |
| books, stock_lots, suppliers, receipts, receipt_items, stock_movements, supplier_returns(대표), supplier_return_items(대표), restock_watches | `can_read_store(store_id)` (반품 2종은 owner 또는 지원 읽기) | 함수만 (books의 메모·태그·판매가 등 비수량 열은 `update_book` 함수) |
| purchase_orders, purchase_order_items, purchase_order_item_sources (R4 초안) | `can_read_store(store_id)` (지원 접근 열람 화면은 아직 없음) | 함수만 |
| customers, orders, order_items, order_events, sales, returns | `can_read_store(store_id)` | 함수만 |
| contents | `can_read_store(store_id)` | 멤버 insert/update 정책 허용(수량·상태 없음), 삭제는 작성자 또는 대표. 작성·수정·삭제 모두 `store_is_writable`일 때만(read_only 서점은 읽기만) |
| audit_logs | 대표: 자기 서점, 슈퍼유저: 플랫폼 기록(슈퍼유저 조치, `store_id` 없는 기록, 정합성 알림)만, 서점 감사 기록은 지원 접근 허용 중에만 | 함수·트리거만 |
| external_errors | 슈퍼유저 | service_role(예스24·정보나루·AI 서버 모듈)만 |
| subscriptions, invoices | 대표 또는 슈퍼유저 | service_role(웹훅)만 |
| usage_counters | 멤버 또는 슈퍼유저 | 함수·service_role |
| ai_usage | 슈퍼유저만 | service_role(서버 라우트)만 |
| plans, notices | authenticated 전체 | 슈퍼유저 함수 |
| platform_settings | 슈퍼유저 | 슈퍼유저 함수 |
| ranking_cache | 없음(서버만) | service_role |

- **해제된 멤버의 이름**: `profiles`는 활성 멤버끼리만 보인다. 주문·재고·입고·반품·콘텐츠·감사 이력의 이름은 `store_member_names`로 읽는다(이름만, 이메일·연락처 제외).
- **로고 저장소**(Supabase Storage `store-logos`): 공개 버킷(랜딩 헤더에 표시), 2MB 이하 PNG·JPG·WEBP·GIF. 올리기·목록·삭제는 그 서점 대표만, 자기 `{store_id}/` 폴더에, 쓰기 가능한 서점일 때만. `stores.logo_url`에는 버킷 안 경로를 저장한다.
- **지원 접근 열람 기록**: 슈퍼유저 화면(A-09)은 서버 라우트에서 `log_support_view(store, screen)`를 먼저 호출한 뒤 조회한다. RLS는 "읽기 가능 여부"만 판단하고 기록은 앱 라우트가 책임진다(select 트리거는 PostgreSQL에 없음).

### 6.4 배포 전 자동 검사

```sql
-- store_id 열이 있는데 RLS가 꺼진 테이블이 있으면 실패
select c.relname from pg_class c
join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
join pg_attribute a on a.attrelid = c.oid and a.attname = 'store_id'
where c.relkind = 'r' and not c.relrowsecurity;
```

CI(pgTAP)에서 0행이어야 통과. 같은 검사로 "anon에 select 권한이 있는 테이블 0개"도 확인한다.

---

## 7. 인덱스

| 테이블 | 인덱스 | 쓰는 화면·기능 |
| --- | --- | --- |
| books | (store_id, isbn13) | 바코드·ISBN 검색, 같은 ISBN 확인 |
| books | gin (title gin_trgm_ops), gin (author gin_trgm_ops) | 제목·저자 부분 검색(L-02 멤버, K-01) |
| books | (store_id) where on_hand_qty < 0 | 미입고 판매 필터, 입고 등록 필요 |
| books | (store_id) where available_qty <= safety_stock and is_active | 재고 부족 카드 |
| stock_movements | (store_id, book_id, created_at desc) | K-03 재고 이력 |
| stock_movements | (store_id) where type='adjust' and adjust_reason='supplier_return' | 반품 처리 대기 |
| orders | (store_id, status, created_at desc) | O-01 상태 탭 |
| orders | (store_id, customer_id, created_at desc) | C-02 주문 이력 |
| orders | (store_id, assignee_id, status) | 내 주문 현황 요약 |
| orders | (store_id, ready_at) where status='ready' | 보관 초과 |
| order_items | (store_id, book_id) where reserved_qty < quantity | 입고 후 기다리는 주문(M-08) |
| customers | (store_id, phone_normalized), gin (name gin_trgm_ops) | 고객 검색 |
| sales | (store_id, sold_at) | 판매 통계 |
| receipts | (store_id, supplier_id, received_at) | 매입처별 통계 |
| purchase_orders (R4 초안) | (store_id, status, created_at desc), (store_id, supplier_id, ordered_at) | K-14 |
| purchase_order_items (R4 초안) | (store_id, book_id) | 미입고 발주 수량 |
| receipt_items (R4 초안) | (store_id, po_item_id) where po_item_id is not null | 입고 수량 계산 |
| ai_usage | (store_id, created_at), (ip_hash, created_at), (session_key, created_at), (user_id, created_at) | 분·일·월 제한 |
| audit_logs | (store_id, created_at desc) | E-03 |

확장: `pgcrypto`(gen_random_uuid, digest), `citext`, `pg_trgm`, `pg_cron`.

---

## 8. DB 함수 (쓰기 경로)

모든 함수는 `security definer`, `set search_path = public`(예외: 계산 필드 `is_low_stock`·`is_overdue`, 조회 함수 `search_orders`, 판매 통계 `sales_*`). 맨 앞에서 권한·서점 상태를 검사하고, 한 트랜잭션 안에서 처리하며 `audit_logs`를 남긴다. `stock_movements`는 재고 수량을 바꾸는 함수만, `order_events`는 주문 상태를 바꾸는 함수만 남긴다. 예를 들어 `create_book`·`update_book`·`create_supplier_return`은 수량이 바뀌지 않아 재고 이력이 없다(`qty_delta ≠ 0`).

| 함수 | 권한 | 잠금·검사 | 기능 ID |
| --- | --- | --- | --- |
| `create_store(name, slug, prefix)` | 가입 사용자(소속 없음) / 슈퍼유저(파일럿) | 슬러그 형식·예약어·중복, 접두어 2~4자. 가입자: 이메일 인증·활성 소속 없음 확인 → 상태 trial(30일), 요금제는 `default_plan_id`, 대표 멤버십, 체험 구독, 동의 시각을 감사 기록. 슈퍼유저: pilot 요금제의 active 서점(멤버·구독 없음) | F-JOIN-01, 02 |
| `check_store_slug(slug)` | 로그인 사용자 | 사용 가능 여부, 사유(INVALID·RESERVED·TAKEN), 쓸 수 있는 추천 2개 | F-JOIN-01 |
| `public_plans()` | anon·로그인 사용자 | 공개 요금제의 이름·가격·한도만 | P-01 |
| `admin_invite_owner(store, email)` | 슈퍼유저 | 대표가 없는 서점에만. 같은 이메일은 재발송, 다른 이메일이면 이전 초대 취소. 토큰 원문을 돌려주고 해시만 저장 | F-JOIN-02 |
| `admin_suspend_store` / `admin_unsuspend_store(store, reason)` | 슈퍼유저 | 사유 필수. 정지 전 상태를 저장했다가 되돌림 | F-ADM-02 |
| `admin_extend_trial(store, days, reason)` | 슈퍼유저 | 사유 필수, trial 서점만, 1~90일 | F-ADM-02 |
| `admin_change_plan(store, plan, reason)` | 슈퍼유저 | 사유 필수. pilot으로 바꾸면 trial·past_due·read_only를 active로 | F-ADM-02 |
| `admin_replace_owner(store, new_owner, reason)` | 슈퍼유저 | 사유 필수, 새 대표는 그 서점의 활성 직원, 이전 대표는 직원. 진행 중 양도 요청 취소 | F-ADM-02 |
| `admin_store_list()` / `admin_store_detail(store)` / `admin_usage()` / `admin_platform_usage()` / `admin_error_counts(days)` | 슈퍼유저 | 집계 숫자와 계정 정보만. 고객·주문 내용은 돌려주지 않음 | F-ADM-01~03, 08 |
| `admin_create_notice` / `admin_delete_notice` | 슈퍼유저 | 제목 100자·본문 1,000자, 노출 기간 | F-ADM-05 |
| `admin_update_settings` / `admin_update_plan` | 슈퍼유저 | 기본 요금제는 공개 요금제만. 변경 전후를 감사 기록 | F-ADM-06 |
| `update_store_settings(store, patch)` | 대표 | 허용 열만(name, logo_url, address, phone, business_hours, order_prefix, pickup_hold_days, pickup_message_template, genres). 접두어를 바꿀 때는 영문 대문자 2~4자(바꾼 뒤의 주문번호·도서 코드에 적용), 보관 일수 1~60, 로고는 자기 서점 폴더 경로만. 바뀐 열의 이전 값 → 새 값을 감사 기록 | F-STORE-02 |
| `invite_member(store, email)` / `accept_invitation(token)` / `cancel_invitation(invitation)` | 대표 / 초대받은 사람 | invite: 계정 수 한도(활성 멤버 + 대기 중 초대. 대기 = 미수락·미취소·미만료, 같은 이메일 재발송은 한 번만 셈). accept: 토큰 해시·만료, 인증된 이메일 일치, 다른 서점 소속 거절, 서점이 trial·active·past_due일 때만, UQ. 한도는 다시 검사하지 않음. invite는 토큰 원문을 돌려주고(앱 서버가 메일로만 보냄) 해시만 저장, 대기 초대가 있으면 토큰·만료를 갈아 끼움(재발송), 이미 이 서점 멤버면 거절, 다른 서점 소속이면 `other_store`로 알림 | F-STORE-03, 04 |
| `my_membership()` | 로그인 사용자 | 본인의 활성 소속(서점 id·슬러그·이름·역할·상태·내 이름). 정지·해지 서점도 돌려줌 | F-AUTH-01, 04 |
| `update_my_profile(name, phone)` | 로그인 사용자 | 본인 행의 이름(1~50자)·연락처(20자 이하)만 수정 | F-AUTH-05 |
| `remove_member(membership)` | 대표 | 대표 행 불가, 열린 주문 담당 → 대표(order_events 기록), 그 직원이 받을 양도 요청은 취소. 잠금 순서: 서점 → 주문 → 멤버십 | F-STORE-03 |
| `request_ownership_transfer(store, to_user)` / `respond_ownership_transfer(id, accept)` | 대표 / 받는 직원 | 받는 사람은 활성 직원, 진행 중 요청 1건, 7일 유효(만료된 pending은 새 요청 때 expired). 응답은 받는 직원만. 한 트랜잭션에서 owner→staff 먼저, staff→owner 다음(UQ 보존). 비밀번호 재확인은 서버 액션이 한다 | F-STORE-05 |
| `cancel_ownership_transfer(id)` | 대표 | pending 요청만 canceled | F-STORE-05 |
| `store_member_names(store)` | 멤버(지원 읽기 포함) | 해제된 멤버를 포함한 user_id·이름. 다른 서점은 0행 | F-STORE-07 외 이력 화면 |
| `sales_summary(store, from, to)` / `sales_by_period(…, unit)` / `sales_by_book` / `sales_by_channel` / `sales_by_supplier` | 호출자 권한(security invoker) | 서울 날짜 양끝 포함, jsonb 반환(1,000행 제한 회피). 순매출 = 판매(판매일) − 환불(환불일). 도서별 매출·마진은 환불 전(환불액이 도서별로 나뉘어 저장되지 않음). 매입처 반품은 RLS상 대표만 집계 | F-SALE-01, F-STORE-01 |
| `set_support_access(store, on)` | 대표 | now()+72h 또는 null. 읽기 전용 서점도 가능, 감사 기록 | F-STORE-06 |
| `create_book(store, …)` / `update_book(book, patch)` | 멤버 | create: 서점 행 잠금으로 book_seq 발급, 같은 ISBN(비활성 포함)이면 variant_label 필수, 도서 수 한도(활성 도서 기준). update: 제목·저자·판매가·구분명·안전 재고·기본 매입처·태그·메모·활성 여부만(수량 열 불가), 다시 활성화할 때 한도 검사 | F-BOOK-01, 02 |
| `record_library_call(slug)` | service_role | 정보나루 호출 수를 서점·월별로 1 늘림(`usage_counters.library_count`) | F-LAND-04 |
| `import_books(store, batch, books)` | 멤버 | CSV 일괄 등록: 최대 200건, 이미 있는 ISBN은 건너뜀, 판매가 = 정가, 재고 0, `create_book` 규칙(도서 코드·한도) 그대로, 같은 batch를 다시 보내면 새로 만들지 않음(멱등). 한 건이라도 어긋나면 전체 취소 | F-BOOK-09 |
| `save_supplier(store, data, supplier?)` | 멤버 | 매입처 등록·수정. 서점 안 같은 이름은 거절(UQ) | F-BOOK-04 |
| `set_supplier_active(supplier, active)` | 대표 | 매입처 비활성화·다시 사용 | F-BOOK-04 |
| `is_low_stock(books)` | 호출자 권한(security invoker) | 계산 필드: 가용 ≤ 안전 재고. K-01 "재고 부족" 필터(PostgREST는 두 열을 비교하지 못함) | F-BOOK-02 |
| `receive_stock(store, supplier, items[{book, qty, unit_cost?, purchase_rate?}], …)` | 멤버 | 도서 행 FOR UPDATE(book_id 순), 그 매입율 로트와 보유 증가(단가를 비우면 정가 × 매입율), receipt_items에 정가·매입율 저장, avg_cost = (max(보유,0)×avg + qty×cost)/(max(보유,0)+qty), last_cost, 기다리는 주문 후보 반환 | F-BOOK-05 |
| `reserve_for_order(order, items)` | 멤버 | 가용 > 0인 만큼만, 전량이면 confirmed | F-ORD-04 |
| `adjust_stock(book, delta, reason, supplier, memo, lot)` | 대표 | 사유 필수, supplier_return은 감소·매입처 필수, 음수 결과면 경고 반환. lot을 비우면 stock_lots 규칙(2개 이상이면 `LOT_REQUIRED`) | F-BOOK-06 |
| `cancel_receipt(receipt, reason)` | 대표 | 사유 필수(200자). 전표 행 잠금, 이미 취소면 `RECEIPT_CANCELED`. 도서 행 잠금(book_id 순) 후 그 전표의 입고 이력마다 같은 로트에서 빼고(로트 없으면 미정 로트, 음수 허용) adjust(receipt_error)·receipt_id 이력. last_cost를 취소되지 않은 마지막 입고로 다시 정함, avg_cost는 그대로. canceled_at·canceled_by·cancel_reason 기록, 감사 기록 | F-BOOK-05 |
| `create_supplier_return(store, supplier, items[{movement, unit_cost}], …)` | 대표 | 조정이 같은 매입처·supplier_return·미연결인지, 수량 = −qty_delta | F-BOOK-07 |
| `create_order(store, customer, items, channel, idem_key, …)` | 멤버 | 같은 키면 기존 주문 반환, 서점 행 잠금으로 order_no 발급, 도서 행 잠금 예약 | F-ORD-01 |
| `set_order_status(order, to, note)` | 멤버 | 주문 행 잠금, 허용 전이표 검사 | F-ORD-03 |
| `complete_order(order, method, paid, allow_negative, lots[{book, lot, qty}])` | 멤버 (read_only 서점도 ready 주문은 허용) | `sales.order_id` UQ. 고른 도서는 로트 수량 합 = 주문 수량(아니면 `LOT_QTY_MISMATCH`), 고르지 않은 도서는 stock_lots 규칙. 도서별로 **보유 − 다른 주문의 예약**이 주문 수량보다 적으면 부족. allow_negative 없이는 오류 코드 `NEEDS_PRESALE_CONFIRM`(상세: 도서별 보유, 판매 후 보유, 다른 주문 예약 수). 확인 후 판매해도 다른 주문의 예약은 유지(가용이 음수가 될 수 있음). `sales.presale`은 보유가 음수가 되는 판매만 true | F-ORD-05, 06 |
| `cancel_order(order, reason)` | 멤버 | 예약 해제 | F-ORD-07 |
| `return_sale(sale, items, refund, reason, idem_key)` | 대표 | 같은 키면 다시 처리하지 않음. 반품 수량 ≤ 판매 수량 − 기존 반품, 환불액 ≤ 판매 금액 − 기존 환불. 재입고 수량만 보유 증가, 전량 반품이면 returned. 고객 누적에서 환불액을 빼고 전량 반품이면 주문 수도 뺀다 | F-ORD-08 |
| `merge_customers(from, into)` | 대표 | 주문·입고 안내 이전, 누적 합산, from.merged_into 설정 | F-CUST-03 |
| `save_customer(store, data, customer?)` | 멤버 | 이름·연락처 필수. 연락처는 숫자만(8~12자리) 저장해 중복 검사(`DUPLICATE_PHONE`, 기존 고객 id·이름 반환). 마케팅 동의 시각은 새로 동의할 때만 기록. 감사 이력에 개인정보를 남기지 않음 | F-CUST-01 |
| `set_order_item_purchase(item, supplier, ordered_at, expected_at, memo)` | 멤버 | 입고대기 주문의 품목만. order_events에 기록 | F-ORD-03 |
| `set_order_assignee(order, assignee)` | 멤버 | 담당자는 그 서점의 활성 멤버(멤버십 행 FOR SHARE: 해제와 겹치지 않게). order_events에 기록 | F-ORD-03 |
| `add_restock_watch(book, customer)` / `mark_watch_notified(watch)` | 멤버 | 같은 도서·고객의 대기 건은 1건 / 안내 시각 기록 | F-CUST-05 |
| `search_orders(store, query)` | 호출자 권한(security invoker) | 주문번호·고객 이름·연락처 뒤 4자리·도서명·도서 코드. 상태·기간 등은 결과에 필터를 덧붙임 | F-ORD-02 |
| `is_overdue(orders)` | 호출자 권한(security invoker) | 계산 필드: 수령가능이고 ready_at + 보관 일수 < 지금 | F-ORD-02 |
| `check_ai_quota(slug, kind, user, ip_hash, session_key)` | service_role | 호출자 판정(슈퍼유저 / 그 서점 멤버 / 방문자) 후 월 한도, 방문자 몫 70%, 방문자 분 10회·일 100회(IP·세션 각각), 멤버 분 10회. 콘텐츠는 방문자 불가 | F-LAND-06 |
| `record_ai_usage(…, query, cache_hit)` | service_role | 서점 단위 잠금 안에서 다시 판정하고 ai_usage·usage_counters 기록. AI 호출 **전에** 부르므로 실패한 호출도 1회. 캐시 응답은 판정·횟수 제외. 슈퍼유저는 store_id null, 카운터 미증가 | F-LAND-06 |
| `log_support_view(store, screen)` | 슈퍼유저 | can_support_read 검사(아니면 `SUPPORT_NOT_ALLOWED`) 후 audit_logs. A-09가 화면마다 조회 전에 호출 | F-ADM-07 |
| `purge_closed_store(store)` | service_role | closed이고 closed_at 90일 경과 검사, 10.1 순서로 삭제 (구현: `20261206090000_billing.sql`) | F-PLAN-05 |

### 8.1 주문 상태 전이표 (set_order_status 검사)

| 현재 → | received | confirmed | awaiting_stock | ready | completed | canceled | returned |
| --- | --- | --- | --- | --- | --- | --- | --- |
| received | | ○ | ○ | | | ○ | |
| confirmed | | | | ○ | ○ (complete_order) | ○ | |
| awaiting_stock | | ○ | | ○ | ○ (complete_order, 입고 전 판매) | ○ | |
| ready | | | | | ○ (complete_order) | ○ | |
| completed | | | | | | | ○ (return_sale) |

`private.order_transition_allowed(from, to)` 함수 하나로 두고 pgTAP으로 표 전체를 검사한다.

---

### 8.2 발주 함수 (R4 초안)

모두 `security definer`, 상태 변경 전에 발주 행을 잠그고 `audit_logs`를 남긴다.

| 함수 | 권한 | 잠금·검사 | 기능 ID |
| --- | --- | --- | --- |
| `save_purchase_order(store, supplier, items[{book, qty, purchase_rate?, order_items?}], expected_at, memo, idem_key, po?)` | 멤버 | 쓰기 가능 서점, 작성 중만 수정, 품목 1~200, 같은 도서 1줄, 연결 주문 품목은 같은 서점·도서, 서점 행 잠금으로 번호 발급 | F-BOOK-11 |
| `confirm_purchase_order(po)` / `cancel_purchase_order(po, reason)` | 멤버 | 확정은 draft만. 취소는 draft 또는 입고 없는 ordered, 사유 필수 | F-BOOK-11 |
| `set_po_item_shortage(po_item, qty, reason)` | 멤버 | ordered·partial·completed, 입고 + 결품 ≤ 발주(초과 입고면 0) | F-BOOK-13 |
| `purchase_needs(store)` | 호출자 권한(security invoker) | F-BOOK-10의 필요 수량 계산 | F-BOOK-10 |
| `receive_stock` 변경 | 멤버 | items에 po_item·statement_qty 추가. po_item은 같은 서점·도서·매입처이고 ordered·partial·completed. 저장 후 발주 상태 갱신 | F-BOOK-05, 13 |
| `cancel_receipt` 변경 | 대표 | 연결된 발주 상태 갱신 | F-BOOK-13 |
| `resolve_receipt_diff(receipt, note)` | 멤버 | 메모 필수 | F-BOOK-05 |
| `settle_supplier_return(return, items[{item, rejected_qty}], note)` | 대표 | requested만 1번. 도서 행 잠금(book_id 순), 반려분을 원래 조정의 로트에 되돌리고 adjust(return_rejected) 이력 | F-BOOK-07 |
| `save_supplier` 변경 | 멤버 | 새 열 저장, 사업자번호 형식 검사 | F-BOOK-04 |

- `store_business_info`에 business_type(업태, 50자)·business_item(종목, 100자)을 더한다. `save_store_profile(store, patch?, business?)`는 `save_business_info`와 `update_store_settings`를 한 트랜잭션으로 부른다.
- `purchase_order_issuer(store)`(1단계, 멤버): 발주서의 '보내는 곳'(이름·주소·전화·팩스·상호·사업자등록번호·대표자명·업태·종목). 사업자 정보 표의 읽기 권한(대표)은 그대로 두고 이 함수만 멤버에게 준다.
- `purge_closed_store`에 발주 3개 테이블을 더한다(삭제 순서: sources → receipt_items의 연결 → items → purchase_orders).
- 새 테이블은 RLS·정책·pgTAP 격리 테스트를 같은 커밋에 넣는다.

## 9. 트리거·예약 작업

| 대상 | 트리거·작업 | 내용 |
| --- | --- | --- |
| auth.users insert | `on_auth_user_created` | profiles 행 생성 |
| stock_movements, audit_logs, order_events | before update/delete | 예외 발생(수정·삭제 불가). delete 예외는 10.1 |
| 서점 테이블 updated_at | before update | updated_at = now() |
| books on_hand_qty 변경 | 함수 안에서 처리 | 음수가 되면 negative_since 설정, 0 이상이면 null |
| pg_cron 매일 03:00 | 만료 처리 | 초대 `expired_at` 표시, 양도 요청 expired (구현: `private.expire_requests`). 지난 지원 접근 시각 null. 체험 종료 → past_due는 해당 기능 단계에서 추가 |
| pg_cron 매일 04:00 | 결제 유예 | grace_until 지난 past_due → read_only |
| Vercel 크론 매일 서울 02:00 (`/api/billing/cron`) | 정기 결제, 해지 서점 삭제 | 정기 결제 대상 결제 후, closed_at 90일 지난 서점의 로고 파일을 Storage API로 지우고 `purge_closed_store` 실행, 1년 지난 해지 서점의 audit_logs 삭제(`billing_purge_old_audit`). 로고 파일은 SQL로 지울 수 없어 pg_cron이 아니라 앱 크론이 맡는다 |
| pg_cron 매일 04:00 | 결제·해지 상태 전환 | 체험 종료 → past_due(결제 수단 없음, 청구 시작 스위치가 켜져 있을 때), 유예 종료 → read_only, 해지 예약 기간 종료 → closed (구현: `private.advance_billing`) |
| pg_cron 매시간 | ranking_cache 정리 | 오래된 행만 삭제(fetched_at이 7일 지난 행). 만료(6시간)됐어도 갱신 실패 때 보여 줄 이전 순위로 남긴다 |
| pg_cron 매일 05:00 | 정합성 점검 | 보유 ≠ 이력 합계, 예약 ≠ 품목 예약 합계인 도서를 audit_logs(action='integrity_alert')에 기록 (구현: `private.check_integrity`) |

> 시각은 서울 기준이다. pg_cron은 UTC로 등록한다(03:00 → `0 18 * * *`, 05:00 → `0 20 * * *`).

---

## 10. 데이터 보관·삭제

| 데이터 | 보관 |
| --- | --- |
| 해지 서점 | status=closed 후 90일 보관(확정, Q-09), 그 뒤 서점 업무 데이터 삭제(10.1). 대표 소속 해제도 이때. 서점 행은 남김. 감사 로그의 서점 기록은 1년 |
| 청구 기록 | subscriptions·invoices는 삭제하지 않음. 보관 기간은 법령 확인 후 확정(미결) |
| ai_usage | 13개월 후 삭제(월 집계는 usage_counters에 남음) |
| 고객 연락처 | 해지·삭제 요청 시 이름·연락처 비식별 처리, 주문·판매 금액은 유지 |
| 백업 | Supabase 일일 백업 + PITR(R3 유료 전 활성화) |

### 10.1 해지 서점 삭제 방식

> 구현: `20261206090000_billing.sql`. 초기 스키마 SQL에는 없다. 이력 보호 트리거(`private.forbid_change`)는 해지 후 보관 기간이 지난 서점의 삭제만 연다(audit_logs 1년, 나머지 90일).

- `stores` 행은 지우지 않는다. 감사 로그의 `store_id`가 유지되고, **슬러그는 재사용하지 않는다**(기존 QR·SNS 링크가 다른 서점으로 연결되지 않게).
- 남는 `stores` 행에서 address, phone, business_hours, logo_url을 비우고 로고 파일을 지운다. subscriptions의 billing_customer_key도 비운다.
- `purge_closed_store`는 `status='closed'`이고 `closed_at`이 90일 지난 서점만 한 트랜잭션으로 처리한다. 실행 권한은 `service_role`만.
- 삭제 순서(자식부터. 일부 외래 키에는 연쇄 삭제가 없다): restock_watches → contents → supplier_return_items → supplier_returns → stock_movements → returns → sales → order_events → order_items → orders → receipt_items → receipts → books → customers → suppliers → ai_usage → usage_counters → invitations → ownership_transfers → memberships
- 소속(대표 포함)은 90일 뒤 삭제 때 해제한다. 그 전에는 해당 계정이 다른 서점에 가입·합류할 수 없다.
- **확정(12단계):** `is_store_member`는 closed 서점이면 false라 RLS로는 대표가 보관 기간에 데이터를 읽을 수 없다. 대표의 내보내기는 전용 함수 `export_store_dataset`(security definer, 서점의 활성 대표만)와 라우트 `/s/{slug}/export`로 한다. 백오피스 경로(`/settings/…`) 밖에 둔다. 해지 서점 멤버는 미들웨어가 백오피스에서 돌려보내기 때문이다.
- 이력 보호 트리거의 예외: **update는 항상 차단.** `stock_movements`·`order_events`의 delete는 위 90일 조건인 서점만, `audit_logs`의 delete는 해지 서점의 생성 후 1년 지난 기록만 허용한다(플랫폼 기록은 삭제 불가).
- pgTAP: 조건 미달 서점은 삭제 거절, 조건 충족 서점은 위 테이블 0행·서점 행과 청구·감사 기록 유지, 다른 서점 데이터 불변, authenticated는 실행 불가.

---

## 11. 기획서 5장과 달라진 점

| 항목 | 기획서 v1.8 | 이 설계서 | 이유 |
| --- | --- | --- | --- |
| store_status | trial/active/past_due/suspended/closed | **read_only 추가** | 결제 실패 유예 종료 상태(UF-18) 구분 |
| 대표 양도 | 함수만 | **ownership_transfers 테이블** | 수락 대기·만료·거절(UF-15) 저장 필요 |
| 공지 | platform_settings.announcement | **notices 테이블** | 노출 기간, 여러 건(A-06) |
| 주문 이력 | audit_logs | **order_events 테이블** 추가 | O-03 타임라인 조회 성능 |
| 판매 | amount, sold_at | **payment_method, paid_amount, presale** 추가 | M-04, 입고 전 판매 표시 |
| 재고 이력 | type, qty, reason | **affects, on_hand_after, adjust_reason enum, supplier_id** | 매입처 반품 대기 판별, 이력 표시 |
| 사용량 | ai_count | **ai_public_count / ai_member_count** 분리 | 방문자 몫 70% 판정 |
| 도서 | — | **negative_since** | "입고 등록 필요(7일)" 카드 |
| 서점 번호 | order_seq | **order_seq_date, book_seq** | 날짜별 주문번호, 도서 코드 발급 |
| 외래 키 | 단일 | **(store_id, id) 복합** | 서점 간 참조 차단 |

기획서·PRD를 이 내용에 맞춰 고칠지는 다음 개정 때 함께 반영하면 된다.

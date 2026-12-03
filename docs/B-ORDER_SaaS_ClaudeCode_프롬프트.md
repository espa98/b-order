# B-ORDER Claude Code 단계별 개발 프롬프트

Dec 3, 2026 · @Gangdon Cho · v1.0

> 기준 문서: `B-ORDER_SaaS_기획서.md` v1.8, `B-ORDER_SaaS_PRD.md` v1.3, `B-ORDER_SaaS_기능별_요구사항_정의서.md`, `B-ORDER_SaaS_화면구조_설계서.md`, `B-ORDER_SaaS_사용자흐름_설계서.md`, `B-ORDER_SaaS_데이터베이스_설계서.md`, `B-ORDER_SaaS_DB_스키마.sql`.
> 스택: Next.js 15 App Router + TypeScript, Tailwind + shadcn/ui, React Hook Form + Zod, Supabase(PostgreSQL·Auth·RLS·pg_cron), Vercel, Resend, Gemini 2.5 Flash, 예스24 API, Sentry, Vitest·pgTAP·Playwright.

---

## 사용법

Claude Code는 저장소의 파일을 직접 읽으므로, Bolt 때처럼 기획 내용을 프롬프트에 길게 붙이지 않는다. **문서를 저장소에 넣고, 프롬프트는 "어느 문서의 어느 부분을 구현하라"고 가리키는 방식**으로 쓴다.

1. **준비(1회):** GitHub에 빈 저장소를 만들고 내려받은 뒤, 위 기준 문서 7개를 저장소의 `docs/` 폴더에 복사한다. 아래 0단계의 CLAUDE.md를 저장소 최상위에 `CLAUDE.md`로 저장한다.
2. **한 단계 = 한 세션:** 단계마다 Claude Code를 새로 시작하거나 `/clear`로 대화를 비운다. 이전 단계 대화가 남아 있으면 엉뚱한 기억으로 작업하기 쉽다.
3. **계획 먼저:** 단계 프롬프트를 보낼 때 계획 모드(Shift+Tab 두 번)로 시작하게 하면, 코드를 쓰기 전에 계획을 보여준다. 계획을 읽고 범위가 맞으면 승인한다.
4. **검증 후 커밋:** 단계 끝의 체크리스트를 직접 확인하고, 모두 통과하면 그 단계를 커밋·푸시한다(Claude Code에 "커밋하고 푸시해줘"). 실패하면 맨 아래 "수정 요청" 템플릿으로 그 항목만 고친다.
5. **한 메시지에 두 단계를 합치지 않는다.** 단계가 클수록 빠뜨리는 것이 늘어난다.

**준비물**

| 항목 | 필요한 단계 | 비고 |
| --- | --- | --- |
| GitHub 계정·저장소 | 1 | 비공개 저장소 |
| Supabase 프로젝트 2개(개발·운영), 서울 리전 | 1 | Windows에서 로컬 DB를 쓰려면 Docker Desktop. 어려우면 개발용 프로젝트로 대신 |
| Vercel 계정 | 1 | GitHub 연결 |
| 예스24 API 키(플랫폼 공용) | 4 | |
| Google Gemini API 키 | 8 | |
| Resend API 키, 보내는 도메인 | 3 | 초대·비밀번호 메일 |
| Cloudflare Turnstile 키 | 8 | 방문자 AI 봇 확인 |
| 결제사(토스페이먼츠 또는 포트원) | 12 | 미결 Q-04 확정 후 |

키는 프롬프트에 붙이지 말고 `.env.local`(로컬)과 Vercel 환경 변수에만 넣는다. `.env.local`은 커밋하지 않는다.

**테스트 계정(3단계에서 시드로 생성):** 슈퍼유저 1, 서점 A(대표A·직원A), 서점 B(대표B·직원B), 소속 없는 계정 1. 이후 모든 격리 검증은 이 계정으로 한다.

**단계 한눈에 보기**

| 단계 | 내용 | 릴리스 |
| --- | --- | --- |
| 0 | CLAUDE.md | — |
| 1 | 프로젝트 뼈대·배포 파이프라인 | R0 |
| 2 | DB 스키마·RLS·격리 테스트 | R0 |
| 3 | 인증·테넌트·공통 레이아웃 | R0 |
| 4 | 공개 랜딩·예스24·순위 | R1 |
| 5 | 도서·매입처·입고·재고 조정·매입처 반품 | R1 |
| 6 | 주문 DB 함수 | R1 |
| 7 | 주문·고객 화면 | R1 |
| 8 | AI 검색·콘텐츠·내 주문 현황 요약 | R1 |
| 9 | 대시보드·판매 통계·설정·직원·양도 | R1 |
| 10 | 슈퍼유저 콘솔·파일럿 서점 생성 | R1 |
| 11 | 셀프 가입·지원 접근·한도 | R2 |
| 12 | 구독 결제·읽기 전용·해지 | R3 |
| 13 | 출시 전 종합 검수 | R1·R2·R3 끝마다 |

---

## 0단계: CLAUDE.md

저장소 최상위에 아래 내용을 `CLAUDE.md`로 저장한다. Claude Code는 매 세션 시작 때 이 파일을 자동으로 읽는다. 작업하며 새로 정한 규칙은 이 파일에 덧붙인다.

````markdown
# B-ORDER

여러 독립서점이 함께 쓰는 멀티테넌트 SaaS 주문 관리 서비스. 사용자는 슈퍼유저(플랫폼 관리), 서점 대표(owner), 직원(staff)뿐이며 고객 계정은 없다(고객은 직원이 관리하는 기록). 서점 랜딩 `/s/{slug}`는 로그인 없이 누구나 쓰는 공개 화면이고, 로그인한 그 서점 멤버에게는 판매가·재고·주문·콘텐츠 기능이 더해진다.

## 기준 문서 (docs/)
- 기획서 `B-ORDER_SaaS_기획서.md`, PRD `B-ORDER_SaaS_PRD.md` (확정 규칙 BR-01~BR-13, 검수 S-01~S-17)
- 기능 요구사항 `B-ORDER_SaaS_기능별_요구사항_정의서.md` (F-xxx-nn, 공통 규칙 C-01~C-09, 메시지 E-*/W-NEG)
- 화면 `B-ORDER_SaaS_화면구조_설계서.md` (화면 ID P-/L-/B-/O-/K-/C-/N-/R-/E-/A-, 모달 M-)
- 흐름 `B-ORDER_SaaS_사용자흐름_설계서.md` (UF-01~UF-18)
- DB `B-ORDER_SaaS_데이터베이스_설계서.md`, 초기 SQL `B-ORDER_SaaS_DB_스키마.sql`
- 문서와 코드가 다르면 코드를 문서에 맞춘다. 문서가 틀렸다고 판단되면 고치지 말고 나에게 먼저 묻는다.

## 스택
Next.js 15 App Router + TypeScript(strict), Tailwind + shadcn/ui, React Hook Form + Zod, Supabase(@supabase/ssr), Vercel, Resend, Gemini 2.5 Flash, 예스24 API, Sentry. 테스트: Vitest(단위), pgTAP(DB·RLS), Playwright(E2E). 패키지 관리자 pnpm.

## 폴더
- `app/` 화면(라우트는 화면구조 설계서 1장 IA를 따른다), `components/`, `lib/`(서버 로직, `lib/yes24`, `lib/ai`, `lib/billing`), `lib/supabase/`(server·browser·admin 클라이언트)
- `supabase/migrations/` SQL 마이그레이션, `supabase/tests/` pgTAP, `supabase/seed.sql` 테스트 시드, `e2e/` Playwright

## 반드시 지킬 규칙
1. 서점 데이터 테이블에는 모두 `store_id`와 RLS. 새 테이블을 만들면 RLS와 정책, pgTAP 격리 테스트를 같은 커밋에 넣는다.
2. 재고 수량, 주문 상태, 멤버십은 DB 함수(security definer)로만 바꾼다. 앱 코드에서 해당 테이블에 직접 insert/update 하지 않는다.
3. service role 키는 `lib/supabase/admin.ts`에서만 만들고, 웹훅·크론·가입·방문자 AI 기록 라우트에서만 import 한다. 클라이언트 컴포넌트에서 절대 쓰지 않는다.
4. 방문자(비로그인) 응답에는 판매가·재고·메모·고객·주문 정보를 넣지 않는다. 숨기는 것이 아니라 서버가 아예 보내지 않는다.
5. 마이그레이션은 새 파일로만 추가한다. 이미 적용된 마이그레이션 파일은 수정하지 않는다.
6. ISBN은 unique가 아니다. 서점 안 도서는 도서 코드(book_code)로 구분하고, 여러 건이면 선택 창(M-01)을 띄운다.
7. 재고는 음수를 허용한다(하한 없음, 경고만). 예약은 가용 수량이 양수일 때만.
8. API 키·비밀값은 환경 변수로만. `.env.local`은 커밋 금지, `.env.example`에 이름만 적는다.
9. UI 문구는 한국어, 금액은 원 단위 천 단위 콤마, 시각은 Asia/Seoul. 오류 문구는 요구사항 정의서의 E-* 문구를 쓴다.
10. 모바일 375px에서 깨지지 않게. 입력에는 label, 터치 영역 44px 이상.

## 작업 방식
- 지시받은 단계 범위만 구현한다. 다음 단계 기능을 미리 만들지 않는다.
- 끝나기 전에 `pnpm typecheck`, `pnpm lint`, `pnpm test`, `supabase test db`를 돌려 모두 통과시킨다.
- 끝나면 "변경한 파일", "추가한 마이그레이션", "내가 직접 확인할 방법"을 짧게 정리한다.
- 커밋은 내가 요청할 때만 한다.
````

**검증**

- [x] 저장소 최상위에 `CLAUDE.md`, `docs/`에 기준 문서 7개가 있다.
- [ ] Claude Code에 "CLAUDE.md를 읽고 지켜야 할 규칙 10개를 한 줄씩 말해줘"라고 했을 때 정확히 답한다.

---

## 1단계: 프로젝트 뼈대와 배포 파이프라인 (R0)

```text
1단계: 프로젝트 뼈대를 만든다. 기능 화면은 만들지 않는다.

참고: CLAUDE.md, docs/B-ORDER_SaaS_기획서.md 4장(4.1 스택, 4.4 시스템 구조, 7.3 개발 방식).

할 일
1. pnpm으로 Next.js 15(App Router, TypeScript strict, ESLint) 프로젝트를 만들고 Tailwind와 shadcn/ui를 설정한다. 글꼴은 Pretendard(또는 Noto Sans KR).
2. 폴더 구조를 CLAUDE.md대로 만들고, lib/supabase에 server·browser·admin 클라이언트(@supabase/ssr)를 만든다. admin 클라이언트 파일 맨 위에 "server only" 가드를 건다.
3. Supabase CLI를 초기화(supabase init)하고, 로컬 개발 설정을 만든다.
4. .env.example에 필요한 변수 이름만 적는다(NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, YES24_API_KEY, GEMINI_API_KEY, RESEND_API_KEY, TURNSTILE_SECRET_KEY, NEXT_PUBLIC_TURNSTILE_SITE_KEY, SENTRY_DSN).
5. package.json 스크립트: dev, build, typecheck, lint, test(Vitest), test:e2e(Playwright, --trace off), db:types(supabase gen types → lib/supabase/database.types.ts).
6. GitHub Actions: PR마다 typecheck·lint·test, main 머지 시 supabase db push(운영 프로젝트, 시크릿 사용).
7. 첫 화면 "/"에는 "B-ORDER 준비 중" 한 줄과 로그인 링크만 둔다.
8. Sentry를 연결한다(DSN이 없으면 조용히 꺼짐).

하지 말 것: DB 테이블, 로그인, 화면 디자인.
끝나면 Vercel에 연결하는 방법을 단계별로 알려줘.
```

**검증**

- [ ] `pnpm dev`로 "/"가 열리고, `pnpm typecheck`·`pnpm lint`·`pnpm build`가 통과한다.
- [ ] Vercel 미리보기 주소에서 "/"가 열린다.
- [ ] `lib/supabase/admin.ts`를 클라이언트 컴포넌트에서 import하면 빌드가 실패한다.
- [ ] `.env.local`이 `.gitignore`에 있다.

---

## 2단계: DB 스키마, RLS, 격리 테스트 (R0)

```text
2단계: 데이터베이스를 만든다. 화면은 만들지 않는다.

참고: docs/B-ORDER_SaaS_데이터베이스_설계서.md 전체, docs/B-ORDER_SaaS_DB_스키마.sql.

할 일
1. docs/B-ORDER_SaaS_DB_스키마.sql을 supabase/migrations/<timestamp>_init.sql로 옮긴다. Supabase에는 auth 스키마, anon·authenticated 역할, auth.uid()가 이미 있으므로 그대로 쓴다. 문법이나 Supabase 환경 차이로 고쳐야 할 곳이 있으면 고친 내용을 목록으로 알려줘.
2. supabase/seed.sql: 요금제(pilot·basic·pro), 슈퍼유저 1, 서점 A·B(각 대표·직원), 소속 없는 계정 1, 서점마다 매입처 2·도서 5(같은 ISBN 일반본·사인본 1쌍 포함)·고객 3. 테스트 계정 비밀번호는 seed 안에서만 쓰는 값으로.
3. supabase/tests/에 pgTAP 테스트를 만든다.
   - rls_enabled: store_id가 있는 모든 public 테이블에 RLS가 켜져 있다(설계서 6.4 쿼리).
   - anon_no_select: anon에게 select 권한이 있는 테이블이 0개다.
   - isolation: 직원A로 서점 B의 모든 서점 테이블을 select하면 0행, 직원A로 서점 A는 보인다. 테이블 목록은 하드코딩하지 말고 store_id 열을 가진 테이블을 조회해 반복한다.
   - membership: 서점당 대표 2명, 한 계정 두 서점 소속이 unique 위반으로 막힌다.
   - cross_store_fk: 서점 B 주문 품목이 서점 A 도서를 참조하면 FK 오류.
   - immutable: stock_movements·audit_logs·order_events update/delete가 막힌다.
   - transition: private.order_transition_allowed가 설계서 8.1 표와 정확히 같다(허용 13개, 나머지 전부 불가).
   - support_access: 슈퍼유저는 support_access_until 전에는 0행, 허용 중엔 읽기 가능, 지난 뒤 0행.
4. pnpm db:types로 타입을 생성한다.

하지 말 것: 업무 DB 함수(create_order 등)는 5·6단계에서 만든다.
```

**검증**

- [ ] `supabase db reset` 후 `supabase test db`가 모두 통과한다.
- [ ] 직원A로 서점 B 데이터가 0행인 테스트가 있고, 테이블을 새로 추가해도 자동으로 검사된다.
- [ ] `lib/supabase/database.types.ts`가 생겼다.

---

## 3단계: 인증, 테넌트 진입, 공통 레이아웃 (R0)

```text
3단계: 로그인과 서점 진입, 백오피스 뼈대를 만든다.

참고: 요구사항 정의서 F-AUTH-01~05, F-STORE-03·04(초대 수락만), 화면구조 설계서 3장(레이아웃)·4장(공통 컴포넌트)·P-02, P-03, P-05, P-06, E-07, 사용자흐름 UF-03, UF-06.

할 일
1. P-02 로그인, P-03 비밀번호 재설정(Resend 메일), E-07 내 계정, 로그아웃. 5회 실패 시 대기 안내.
2. 로그인 후 분기(UF-03): 슈퍼유저 → /admin, 소속 서점 있음 → /s/{slug}, 없음 → P-06.
3. middleware로 세션 갱신. /s/{slug}/(백오피스 경로)는 그 서점 멤버만, 아니면 랜딩으로. 대표 전용 경로는 직원에게 E-PERM.
4. 서버 헬퍼 getStoreContext(slug): 서점, 내 역할, 서점 상태, 쓰기 가능 여부를 한 번에 돌려준다. 모든 백오피스 페이지가 이것을 쓴다.
5. 백오피스 레이아웃(화면구조 3.2): 사이드바, 상단 빠른 검색 자리(동작은 7단계), "+ 주문 등록" 버튼 자리, 공지·읽기 전용 배너 자리. 직원에게는 대표 전용 메뉴를 그리지 않는다. 태블릿 접힘, 휴대폰 하단 탭.
6. 공통 컴포넌트: Price, StockBadge, OrderStatus, BookCode, MaskedPhone, EmptyState, ConfirmDialog(M-07), Toast, ExternalErrorBanner.
7. 초대 수락 DB 함수 accept_invitation(token)과 P-05 화면(만료·사용됨·이메일 불일치·다른 서점 소속 분기). 초대 생성(invite_member)은 9단계지만, 테스트를 위해 seed에 초대 1건을 넣는다.
8. pgTAP: accept_invitation의 다른 서점 소속 거절, 만료 거절. Playwright: 직원A 로그인 → /s/store-a, 직원A가 /s/store-b/orders 접근 → 랜딩으로.

하지 말 것: 랜딩 검색, 도서·주문 화면 내용(빈 페이지 + 제목만).
```

**검증**

- [ ] 대표A·직원A·슈퍼유저·소속 없는 계정이 각각 올바른 곳으로 간다.
- [ ] 직원A에게 매입처 반품·설정(내 계정 제외) 메뉴가 안 보이고, 주소로 열어도 E-PERM.
- [ ] 다른 서점 소속 계정으로 초대 링크를 열면 수락이 거절된다.
- [ ] 375px 화면에서 하단 탭이 보인다.

---

## 4단계: 공개 랜딩, 예스24 검색, 베스트셀러 순위 (R1)

```text
4단계: 서점 랜딩을 만든다. 방문자와 멤버 모두 쓰는 화면이다.

참고: 요구사항 F-LAND-01, 02, 04(멤버 표시만), 05, 07(순위), 화면구조 L-01~L-05와 3.1, 사용자흐름 UF-01, 기획서 7.1 예스24 연동, PRD BR-04.

할 일
1. lib/yes24: 검색(제목·저자·출판사·ISBN), 상세, 순위(일별·월별·스테디·신간, 주별은 예스24 링크) 클라이언트. 서버에서만 호출, 타임아웃 5초, 실패 시 E-EXT. 호출마다 usage_counters.yes24_count 증가(service role 함수).
2. 순위는 ranking_cache(6시간)를 먼저 보고, 없거나 만료면 갱신. 갱신 실패면 이전 캐시 + 갱신 시각 표시.
3. L-01 랜딩, L-02 검색 결과, L-04 도서 상세, L-05 준비 중. public_store_profile(slug)로 서점 정보를 읽는다.
4. 방문자 모드: 정가만. 멤버 모드: 같은 화면에 판매가·StockBadge·도서 코드·구분명, 같은 ISBN 서점 도서 여러 건 펼침, "매장에 있는 책만" 필터, 예스24에 없는 서점 수기 도서도 결과에 포함. [주문][콘텐츠] 버튼은 자리만 두고 7·8단계에서 연결.
5. 방문자 응답 데이터 타입과 멤버 응답 데이터 타입을 분리해, 방문자용 타입에 price·stock 필드가 아예 없게 한다.
6. 표지·소개 원문은 DB에 저장하지 않는다. 출처 "예스24" 표시.
7. 테스트: 방문자 응답 JSON에 price·on_hand·reserved 키가 없다(Vitest). Playwright: 로그아웃 상태 검색 → 정가만, 직원A 로그인 → 판매가·재고. 예스24는 테스트에서 목(mock)으로 대체한다.

하지 말 것: AI 검색(8단계), 내 주문 현황 요약(8단계).
```

**검증 (PRD S-02, S-03)**

- [ ] 로그아웃 상태: 검색·순위·상세에서 정가만, 개발자 도구 네트워크 응답에도 판매가·재고 없음.
- [ ] 직원A: 판매가·재고·도서 코드가 보이고, 같은 ISBN 두 도서가 펼쳐 보인다.
- [ ] 정지 서점 랜딩은 "준비 중"만.
- [ ] 예스24 키를 틀리게 해도 멤버는 서점 도서 결과를 본다.

---

## 5단계: 도서, 매입처, 입고, 재고 조정, 매입처 반품 (R1)

```text
5단계: 도서·재고 기능과 DB 함수를 만든다.

참고: 요구사항 F-BOOK-01~08, 화면구조 K-01~K-09·M-01·M-08, 사용자흐름 UF-12·UF-13, 데이터베이스 설계서 4.2·8장(create_book, update_book, receive_stock, adjust_stock, create_supplier_return), PRD BR-12·BR-13.

할 일
1. 마이그레이션으로 DB 함수: create_book(서점 행 잠금으로 book_seq 발급, 같은 ISBN이면 variant_label 필수, 도서 한도), update_book(비수량 열만), receive_stock(도서 행 book_id 순 FOR UPDATE, 보유 증가로 음수 먼저 상쇄, 이동평균·최근 매입가, 기다리는 주문 후보 반환), adjust_stock(대표, 사유 필수, supplier_return은 감소·매입처 필수, 음수 결과면 경고 플래그), create_supplier_return(대표, 같은 매입처·미연결·수량 일치 검사). 모든 함수가 stock_movements와 audit_logs를 남기고 negative_since를 관리한다.
2. 화면: K-01 도서 목록(필터: 재고 부족·미입고 판매·입고 등록 필요·비활성), K-02 등록·수정(예스24 자동 채움, 같은 ISBN 안내 박스), K-03 상세(탭 4개), K-04·K-05 입고 전표(바코드 연속 입력, 저장 후 M-08은 6단계 함수가 생기면 연결 — 지금은 후보 목록만 표시), K-06 재고 조정 모달, K-07 매입처, K-08·K-09 매입처 반품(대표).
3. M-01 도서 선택 모달: ISBN·바코드로 여러 건이면 도서 코드·구분명·판매가·가용 재고로 고른다. 공용 컴포넌트로 만들어 7·8단계에서 재사용.
4. pgTAP: 보유 0에서 3권 입고 → 3, 보유 -1에서 3권 입고 → 2, 이동평균 계산, 매입처 반품 조정 → 대기 뷰에 나타남 → 전표 생성 → 사라짐, 재고는 한 번만 감소, 같은 조정 두 번 연결 불가, 직원은 adjust_stock 불가, 보유 = 이력 합계.

하지 말 것: 주문 관련 함수(6단계).
```

**검증 (PRD S-05b, S-05c)**

- [ ] 같은 ISBN 일반본·사인본이 다른 도서 코드로 등록되고, 바코드 스캔 시 M-01이 뜬다.
- [ ] 같은 도서를 매입처 A·B에서 입고하면 도서는 하나, K-03 매입처별 탭에 두 줄.
- [ ] 매입처 반품 2권: 조정 → 대기 → 전표, 재고는 2만 줄었다.
- [ ] 조정 결과가 음수면 경고 후 저장된다.

---

## 6단계: 주문 DB 함수 (R1)

```text
6단계: 주문·판매 DB 함수와 테스트만 만든다. 화면은 7단계.

참고: 데이터베이스 설계서 8장·8.1 전이표, 요구사항 F-ORD-01~08, 사용자흐름 4.1 상태도·UF-09~UF-11, PRD BR-11·BR-13.

할 일
1. create_order(같은 idempotency_key면 기존 주문 반환, 서점 행 잠금으로 날짜별 order_no 발급, 도서 행 잠금 후 가용 양수만큼 예약, 전량이면 confirmed 아니면 awaiting_stock, usage_counters.order_count 증가, order_events)
2. reserve_for_order, set_order_status(전이표 검사, ready면 ready_at), complete_order(payment_method·paid_amount·allow_negative, 보유 부족 시 allow_negative 없으면 오류 코드 NEEDS_PRESALE_CONFIRM, 있으면 음수로 차감·sales.presale = true, sales.order_id unique로 두 번 실행해도 1회, read_only 서점도 ready 주문은 허용, 고객 누적 갱신), cancel_order(예약 해제), return_sale(대표, 수량 한도, 재입고분만 보유 증가), merge_customers(대표).
3. receive_stock 결과의 기다리는 주문에 reserve_for_order를 이어 쓸 수 있게 서버 액션을 만든다.
4. 오류는 코드(예: INVALID_TRANSITION, NEEDS_PRESALE_CONFIRM, FORBIDDEN, STORE_READ_ONLY)로 던지고, lib/errors.ts에서 E-* 한국어 문구로 바꾼다.
5. pgTAP: 가용 1권에 두 세션 동시 create_order → 1건 confirmed 1건 awaiting_stock(dblink 또는 두 트랜잭션 시뮬레이션), complete_order 두 번 → 판매 1건, 보유 0에서 입고 전 판매 → -1 → 3권 입고 → 2, 취소 후 예약 0, 반품 후 보유 = 이력 합계, 직원 return_sale 거절, 잘못된 전이 거절, read_only 서점에서 create_order 거절·ready 주문 complete_order 허용.
```

**검증 (PRD S-05, S-05a, S-06, S-07)**

- [ ] `supabase test db` 전부 통과, 위 시나리오 테스트가 각각 있다.
- [ ] 정합성 점검 쿼리(보유 ≠ 이력 합계)가 0행.

---

## 7단계: 주문·고객 화면 (R1)

```text
7단계: 주문과 고객 화면을 만든다.

참고: 요구사항 F-ORD-01~08, F-CUST-01~05, 화면구조 O-01~O-03, C-01·C-02, M-02~M-06, 사용자흐름 UF-07~UF-11.

할 일
1. O-02 주문 등록(한 화면 3구역): 고객 검색·즉석 생성(M-02), 도서 검색(서점 도서 우선, 여러 건이면 M-01, 없으면 예스24 검색 후 간이 등록), 바코드 연속 스캔 수량 +1, 경로·담당자·메모. 제출 버튼은 클라이언트에서 idempotency_key(uuid)를 만들어 보낸다.
2. 랜딩 L-02·L-04의 [주문] 버튼과 상단 "+ 주문 등록"을 O-02로 연결(도서 미리 담김).
3. O-01 주문 목록(상태 탭 건수, 필터, 보관 초과 배지, 휴대폰 카드형), O-03 주문 상세(상태 버튼은 전이표대로, 품목 발주 정보 인라인 편집, 처리 이력 타임라인).
4. 모달: M-03 입고 전 판매 확인(NEEDS_PRESALE_CONFIRM 받으면 띄움), M-04 완료, M-05 판매 반품(대표), M-06 수령 안내 문구(템플릿 치환 + 복사), M-07 취소 확인.
5. K-05 입고 저장 후 M-08 기다리는 주문 예약 연결.
6. C-01 고객 목록, C-02 고객 상세(주문 이력, 입고 안내 대상, 대표 병합).
7. 상단 빠른 검색: 주문번호·도서 코드·ISBN·연락처 뒤 4자리 판별 후 이동.
8. Playwright: UF-07(랜딩 검색 → 주문 등록), UF-09(입고 → 예약 → 수령가능 → 완료), UF-10(입고 전 판매), 직원의 반품 버튼 없음.
```

**검증 (PRD S-04, S-06, S-07)**

- [ ] 상세에서 신규 손님·미등록 도서로 주문 1건이 등록된다.
- [ ] 등록 버튼을 빠르게 두 번 눌러도 주문 1건.
- [ ] 수령 안내 문구에 고객명·도서명·보관기한·서점명이 채워진다.
- [ ] 직원 화면에 반품 버튼이 없다.

---

## 8단계: AI 도서 검색, 콘텐츠 작성, 내 주문 현황 요약 (R1)

```text
8단계: AI 기능과 랜딩 요약을 만든다.

참고: 요구사항 F-LAND-03·04·06, F-CONT-01·02, 화면구조 L-03·N-01·N-02, 사용자흐름 UF-02·UF-14, 기획서 7.1A, PRD BR-07·BR-09·BR-10, 데이터베이스 설계서 4.4(ai_usage)·8장(check_ai_quota, record_ai_usage).

할 일
1. lib/ai: Gemini 2.5 Flash 클라이언트(서버 전용, 타임아웃, JSON 스키마 응답). AI 검색은 질문 → 조건 추출 → 예스24 검색 → 후보와 추천 이유. platform_settings.yes24_data_to_ai가 false면 예스24 응답 원문을 AI에 보내지 않는다.
2. 한도 판정 함수 check_ai_quota / record_ai_usage(service role 라우트에서만):
   - 방문자: IP 해시·세션별 분당 10회, 하루 100회, 서점 월 한도의 70%까지(ai_public_count), Turnstile 확인.
   - 대표·직원: 분당 10회만, 서점 월 한도 안(ai_member_count).
   - 슈퍼유저: 무제한, store_id null로 기록, 서점 한도 미포함.
   - 같은 서점·같은 질문 10분 캐시는 횟수 미포함(cache_hit).
3. L-03 AI 검색 결과(조건 칩, 후보 카드, 일반 검색으로 보기), 방문자·멤버 표시 차이는 4단계와 같다.
4. N-02 콘텐츠 작성(채널·대상·말투·메모 → 초안, POP 3안, 편집·복사·저장, 확인 경고 문구), N-01 목록. 랜딩·도서 상세의 [콘텐츠] 버튼 연결.
5. L-01 멤버 모드 "내 주문 현황" 요약(접수·입고대기·수령가능·오늘·보관초과, 대표는 서점 전체 한 줄 더). 카드 클릭 시 O-01 필터.
6. 테스트: 방문자 11번째/분 거절, 101번째/일 거절, 방문자 몫 70% 도달 후 직원 AI는 동작, 슈퍼유저 호출이 서점 카운터를 올리지 않음, AI 실패 시 일반 검색 버튼 표시.
```

**검증 (PRD S-08, S-09, S-10, S-11)**

- [ ] 요약 숫자가 주문 목록 필터 건수와 같다.
- [ ] 방문자 제한이 분·일·70% 기준으로 걸리고 일반 검색은 계속 된다.
- [ ] Gemini 키를 틀리게 해도 주문 등록·상태 변경·완료는 된다.

---

## 9단계: 대시보드, 판매 통계, 서점 설정, 직원·양도 (R1)

```text
9단계: 서점 운영에 필요한 나머지 화면을 만든다.

참고: 요구사항 F-STORE-01~03·05·07, F-SALE-01, 화면구조 B-01·R-01·E-01·E-02·E-03·E-07, 사용자흐름 UF-15·UF-16, 데이터베이스 설계서 8장(update_store_settings, invite_member, remove_member, request/respond_ownership_transfer).

할 일
1. B-01 대시보드: 숫자 카드 5개, 목록 카드(보관 초과, 재고 부족, 입고 등록 필요(음수 7일 초과), 반품 처리 대기(대표)).
2. R-01 판매 통계: 기간, 탭(기간별·도서별·경로별·매입처별), 판매·환불·순매출, 차트, CSV 내려받기(UTF-8 BOM, 엑셀에서 한글 깨짐 없음).
3. E-01 매장 정보(로고는 Supabase Storage, 수령 안내 템플릿 치환자 버튼과 미리보기), E-02 직원(초대·재발송·취소, 해제, 대표 양도), E-03 감사 이력.
4. DB 함수: invite_member(계정 수 한도: 활성 멤버 + 대기 중 초대, Resend 초대 메일), remove_member(대표 행 불가, 담당 주문 → 대표), request_ownership_transfer / respond_ownership_transfer(한 트랜잭션에서 owner → staff 먼저, staff → owner 다음, 대표 1명 유지), 양도 받는 직원 배너와 확인 모달.
5. pg_cron: 초대·양도 요청 만료 처리, 정합성 점검(설계서 9장).
6. pgTAP: 양도 중·후 대표 항상 1명, 직원A 해제 후 직원B가 다른 서점 초대 수락 가능(S-12), 직원은 invite_member 불가.
```

**검증 (PRD S-12, S-13)**

- [ ] 양도 수락 후 받은 사람은 대표 메뉴, 이전 대표는 직원 메뉴가 보인다.
- [ ] 판매 통계 CSV가 엑셀에서 한글로 열린다.

---

## 10단계: 슈퍼유저 콘솔과 파일럿 서점 생성 (R1)

```text
10단계: 슈퍼유저 콘솔의 R1 범위를 만든다.

참고: 요구사항 F-ADM-01~05·08, F-JOIN-02, 화면구조 3.3·A-01~A-04·A-06~A-08, 사용자흐름 UF-05.

할 일
1. /admin 레이아웃(구분되는 색의 "슈퍼유저" 띠), A-01 서점 목록, A-02 서점 상세(정지·해제·체험 연장·요금제 변경·대표 교체, 사유 필수, 플랫폼 감사 기록), A-03 파일럿 서점 생성(create_store + pilot 요금제 + 대표 초대 메일), A-04 사용량, A-06 공지(백오피스 배너 연결), A-07 플랫폼 설정, A-08 감사·오류.
2. 슈퍼유저는 서점의 고객·주문 상세를 볼 수 없다(지원 접근은 11단계). A-02에는 집계 숫자만.
3. Playwright: UF-05(파일럿 생성 → 대표 초대 수락 → 랜딩 멤버 모드).
```

**검증**

- [ ] 파일럿 서점의 한도가 프로와 같고 요금이 0원이다.
- [ ] 슈퍼유저 계정으로 서점 A의 고객 연락처가 보이지 않는다.
- [ ] **R1 끝: 13단계 종합 검수를 R1 범위로 실행한다.**

---

## 11단계: 셀프 가입, 지원 접근, 요금제 한도 (R2)

```text
11단계: 셀프 가입과 플랫폼 기능을 만든다.

참고: 요구사항 F-JOIN-01, F-STORE-06, F-ADM-07, F-PLAN-01~03, 화면구조 P-01·P-04·E-04·E-06·A-09, 사용자흐름 UF-04·UF-17.

할 일
1. P-01 서비스 소개·요금제, P-04 3단계 가입(이메일 인증, 슬러그 실시간 확인·예약어·추천, 주문번호 접두어 미리보기). 이미 서점 소속인 계정은 가입 불가.
2. B-01 첫 설정 체크리스트(매장 정보 → 도서 → 직원 → 첫 주문).
3. E-06 지원 접근(72시간 스위치, 남은 시간, 끄기, 조회 기록), A-09 지원 접근 열람(읽기 전용 렌더링, 고정 띠, log_support_view 먼저 호출).
4. 요금제 한도: 계정 수·도서 수·AI 월 한도 초과 시 해당 기능만 막고 주문 등록·인도는 항상 허용. E-04 사용량 막대.
5. 테스트: S-14(가입 → 첫 주문, 소속 계정 가입 불가), S-15(허용 전·중·72시간 후).
```

**검증 (PRD S-14, S-15)**

- [ ] 새 계정으로 가입부터 첫 주문까지 30분 안에 끝난다.
- [ ] 지원 접근 허용 중 슈퍼유저 조회가 E-06 기록에 남는다.
- [ ] **R2 끝: 13단계 종합 검수를 R2 범위로 실행한다.**

---

## 12단계: 구독 결제, 읽기 전용, 해지 (R3)

> 결제사(Q-04) 확정 후 진행한다. 아래 `<결제사>`를 토스페이먼츠 또는 포트원으로 바꿔 보낸다.

```text
12단계: <결제사> 정기 결제를 연동한다.

참고: 요구사항 F-PLAN-03~05, 화면구조 E-04·E-05·A-05, 사용자흐름 UF-18, 데이터베이스 설계서 4.1(subscriptions, invoices)·9장(pg_cron), PRD BR-11.

할 일
1. lib/billing: <결제사> 빌링키 발급, 정기 결제, 웹훅(서명 검증, service role, provider_payment_id unique로 중복 처리 방지).
2. 상태 흐름: 체험 종료 → past_due → grace_until까지 유예(배너) → read_only. read_only에서는 쓰기 버튼 비활성, 단 수령가능 주문 완료는 허용. 결제 성공 시 active.
3. E-04 요금제 변경·결제 수단·청구서, A-05 구독·청구, E-05 전체 데이터 내보내기(ZIP: 도서·주문·고객·판매 CSV)와 해지(보관 90일 안내).
4. 테스트: 웹훅 재전송 시 청구 1건, S-16(도서 한도 → 결제 실패 → 유예 → 읽기 전용), S-17(해지 후 내보내기에 다른 서점 데이터 없음).
```

**검증 (PRD S-16, S-17)**

- [ ] 결제사 테스트 모드에서 결제 실패 → 유예 → 읽기 전용 → 재결제 → 정상이 된다.
- [ ] 읽기 전용 서점에서 수령가능 주문을 완료할 수 있다.
- [ ] **R3 끝: 13단계 종합 검수를 전체 범위로 실행한다.**

---

## 13단계: 출시 전 종합 검수

R1·R2·R3이 끝날 때마다 보낸다.

```text
출시 전 종합 검수를 해줘. 코드를 고치기 전에 결과 보고부터 한다.

1. docs/B-ORDER_SaaS_PRD.md의 검수 시나리오 S-01~S-17 중 <이번 릴리스 범위>에 해당하는 것마다 자동 테스트(pgTAP 또는 Playwright)가 있는지 확인하고, 없으면 목록으로 알려줘.
2. pnpm typecheck, pnpm lint, pnpm test, supabase test db, pnpm test:e2e를 모두 돌리고 결과를 표로 보여줘.
3. 보안 점검: service role import 위치, 방문자 응답에 판매가·재고가 섞이는 경로, RLS 없는 서점 테이블, 클라이언트 번들에 들어간 비밀값, security definer 함수의 권한 검사 누락을 찾아줘.
4. 요구사항 정의서의 기능 ID 중 이번 범위인데 구현되지 않은 것을 목록으로.
5. 발견한 문제를 심각도(출시 차단 / 출시 후 수정 / 개선) 순으로 정리해줘. 고치는 것은 내가 고를게.
```

---

## 부록 A. 수정 요청 템플릿

```text
<단계 번호>단계 검증에서 아래 항목이 실패했어. 이 항목만 고쳐줘. 다른 기능은 건드리지 마.

- 실패 항목: <체크리스트 문장 그대로>
- 내가 한 동작: <어느 화면에서 무엇을 눌렀는지>
- 기대 결과: <문서 기준. 예: 요구사항 F-ORD-05, 사용자흐름 UF-10>
- 실제 결과: <화면에 보인 것, 오류 문구, 콘솔 로그>

먼저 원인을 설명하고, 고친 뒤 이 상황을 재현하는 테스트를 추가해줘.
```

## 부록 B. 꼬였을 때 복구

```text
지금 상태가 꼬였어. 코드를 바로 고치지 말고 먼저 상황을 정리해줘.

1. git status와 마지막으로 커밋된 단계를 알려줘.
2. 마지막 커밋 이후 바뀐 파일과, 각 변경이 어느 요청 때문이었는지.
3. 지금 실패하는 테스트와 그 원인 추정.
4. 선택지: (a) 마지막 커밋으로 되돌리고 이번 단계를 다시 하기, (b) 문제 부분만 고치기. 각각의 장단점과 추천.
내가 고르기 전에는 아무것도 되돌리지 마.
```

## 부록 C. 문서가 바뀌었을 때

```text
docs/의 <문서명>이 바뀌었어(바뀐 내용: <요약>). 이미 구현된 코드·마이그레이션·테스트 중 영향을 받는 곳을 찾아 목록으로 보여주고, 고칠 계획을 세워줘. 적용된 마이그레이션은 수정하지 말고 새 마이그레이션으로 고친다.
```

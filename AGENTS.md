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
Next.js 15 App Router + TypeScript(strict), Tailwind + shadcn/ui, React Hook Form + Zod, Supabase(@supabase/ssr), Vercel, Resend, Gemini 3.5 Flash-Lite, 예스24 API, Sentry. 테스트: Vitest(단위), pgTAP(DB·RLS), Playwright(E2E). 패키지 관리자 pnpm.

## 폴더
- `app/` 화면(라우트는 화면구조 설계서 1장 IA를 따른다), `components/`, `lib/`(서버 로직, `lib/yes24`, `lib/ai`, `lib/billing`), `lib/supabase/`(server·browser·admin 클라이언트)
- `supabase/migrations/` SQL 마이그레이션, `supabase/tests/` pgTAP, `supabase/seed.sql` 테스트 시드, `e2e/` Playwright

## 반드시 지킬 규칙
1. 서점 데이터 테이블에는 모두 `store_id`와 RLS. 새 테이블을 만들면 RLS와 정책, pgTAP 격리 테스트를 같은 커밋에 넣는다.
2. 재고 수량, 주문 상태, 멤버십은 DB 함수(security definer)로만 바꾼다. 앱 코드에서 해당 테이블에 직접 insert/update 하지 않는다.
3. service role 키는 `lib/supabase/admin.ts`에서만 만들고, 아래 목록의 코드에서만 import 한다. 클라이언트 컴포넌트에서 절대 쓰지 않는다. 목록을 바꾸는 변경은 이 규칙과 `lib/supabase/admin.ts` 머리 주석을 같은 커밋에서 고친다. 지금 import 하는 파일은 `grep -rn "supabase/admin" app lib`로 확인한다. (로컬 전용 e2e 테스트의 데이터 준비 코드는 제외)
   - 웹훅·크론·가입 라우트
   - `lib/ai/server.ts`: AI 사용량 판정·기록(`record_ai_usage`), 플랫폼 설정 읽기(`platform_settings.yes24_data_to_ai`, 읽기만)
   - `lib/data4library/server.ts`: 도서관 정보나루 인기대출 캐시·사용량(`ranking_cache` kind `library`, `record_library_call`, `take_external_call`). 호출 한도는 플랫폼 공용 키 1개로 1일 30,000건
   - `lib/yes24/server.ts`: 예스24 캐시·사용량(`ranking_cache`, `record_yes24_call`, `take_external_call`). 예스24 호출 한도는 플랫폼 공용 키 1개로 1일 20,000건
   - `lib/billing/server.ts`: 빌링키(`billing_secrets`), 결제 결과 기록·정기 결제 대상·해지 서점 삭제 함수. 웹훅·크론 라우트와 대표 확인을 마친 서버 액션만 호출
   - `app/invite/[token]/lookup.ts`: 비로그인 초대 화면용 조회. 토큰의 해시로 찾은 초대 한 건의 서점 이름·이메일·상태·역할만 돌려준다
   - 위 `lib/*/server.ts` 세 곳(ai·data4library·yes24)의 외부 서비스 오류 기록: `external_errors`에 서비스와 오류 코드만, 서점·질문·개인정보 없이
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
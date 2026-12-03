> 현재 배포: src/preview-server.js만 실행하며 DB 모듈을 import하지 않습니다. 서버 쓰기 API는 405로 차단합니다. 아래는 향후 운영용 서버 설계입니다. 현재 서버 데이터 저장 경로는 없습니다.

# 구조·데이터·권한 v1.0
## 구현 선택
Node.js 24 LTS 단일 웹 서버 + 브라우저 ES modules + PostgreSQL.
초기에는 프레임워크/빌드 의존성을 줄이고, 공개 링크의 서버 메타데이터·실제 DB 저장·인증/권한에 집중한다. 프론트와 API는 같은 도메인을 사용한다.
소스/문서/CI는 GitHub. 테스트는 GitHub Actions의 일시적인 PostgreSQL에서 실행. 사용자 로컬에서 다운로드/빌드하지 않는다.
Render는 GitHub 소스를 직접 가져가 배포한다. 유료 리소스는 비용을 확인하기 전 생성하지 않는다.
DB URL은 환경변수로만 제공. 메모리/파일 DB를 운영 DB로 대체하지 않는다. DB 미설정 시 준비 페이지를 표시하고 쓰기 기능을 막는다.

## 데이터
- users: uuid, handle(unique), nickname, bio, password_hash, recovery_hash, role(member/admin), suspended_at, created_at.
- sessions: token_hash(primary key), user_id, expires_at. 원문 토큰 저장 금지.
- games: slug, name, currency, unit, active.
- servers: id, game_id, name, active. 서버 그룹은 후속 별도 운영 데이터.
- listings: uuid, owner_id, game_id, server_id, kind(sell/buy), title, description, quantity(bigint), total_price(bigint), divisible, contact_url, status(active/closed/hidden), created_at, updated_at, expires_at.
- trades: uuid, listing_id, requester_id, owner_id, quantity, price(스냅샷), status(requested/accepted/completed/cancelled/disputed/void), owner_confirmed, requester_confirmed, created_at.
- favorites: user_id/listing_id 복합 PK.
- reports: uuid, reporter_id, listing_id 또는 trade_id, reason, detail, status(open/resolved/dismissed), resolution, resolved_by, timestamps.
- audit_logs: uuid, actor_id, action, target_id, detail, created_at. 관리자 처리/상태변경 기록.
- events: event_type, listing_id nullable, day, count. 개인정보·연락 링크·자유 텍스트 미저장.
공개 조회에서 password_hash/recovery_hash/session/report 상세를 SELECT하지 않는다.

## HTTP API
GET /api/meta, /api/listings, /api/listings/:id, /api/users/:handle
POST /api/auth/register, /login, /logout, /recover
GET /api/me, /api/me/listings, /api/me/favorites, /api/trades
PATCH /api/me, /api/listings/:id
POST /api/listings, /api/listings/:id/refresh, /api/listings/:id/trades
POST /api/trades/:id/action {action:accept|confirm|cancel|dispute}
POST /api/favorites/:id (toggle), /api/reports, /api/events
GET /api/admin/reports ; POST /api/admin/reports/:id/resolve
POST /api/admin/users/:id/suspend
GET /healthz (프로세스), /readyz (DB).
공개 API는 페이지 크기를 제한. 매물 검색 SQL은 바인드 변수 사용.

## 상태·동시성
requested → accepted → completed. requested/accepted → cancelled. accepted/completed → disputed.
수락은 매물 작성자만, 확인은 당사자만. requested에서 confirm 불가.
완료 처리: trade 행 잠금 → 양측 확인 → listing 행 잠금 → 잔여수량 검증 → 수량·총액 비례 차감 → 완료. 같은 요청 재시도는 idempotent.
개별 매물의 변경은 이전 요청의 스냅샷을 바꾸지 않는다. 다른 거래로 재고가 줄었으면 과잉 완료 차단.
분쟁은 공개 사실 판정과 구분. 완료 기록 변경은 운영 감사 로그와 함께 남긴다.

## 보안
scrypt + random salt, timing-safe comparison, HttpOnly/SameSite 쿠키, 운영 HTTPS에서 Secure.
인증/쓰기: 요청 Origin과 서버 호스트 검증. 로그인·가입·복구 요청 IP별 제한. 서버가 허용하는 프록시 체인만 사용.
비밀번호/쿠키/복구 코드를 로그에 출력하지 않는다. 16KiB JSON 본문 제한.
프로필·설명은 평문. DOM HTML 삽입 전 escaping. CSP, nosniff, frame-ancestors, no-referrer.
연락 링크는 https://open.kakao.com/o/... 만 허용. 리다이렉트 경유 링크·임의 스킴 금지. 링크 소유권을 검증했다고 표시하지 않는다.
서버 측 권한 검사. 계정 제한은 기존 세션에도 즉시 적용. 운영자는 역할을 사용자 수정 본문에서 신뢰하지 않는다.
공개 페이지는 인덱싱 허용, 개인정보/관리 화면은 noindex. robots 차단만을 접근 통제로 사용하지 않는다.
업로드는 초기 제외하므로 입금내역/신분증을 수집하지 않는다.

## 운영·배포
Render 무료 DB는 생성 후 30일 만료(2026-12-03 공식 문서 확인). 정식 고객 데이터를 장기 저장하는 기본값으로 사용하지 않는다.
render.yaml은 무료 베타 환경 구성과 만료 경고를 명시한다. 승인된 배포 계획으로만 적용.
CI: JS syntax → unit → PostgreSQL integration/API security → browser E2E(실제 DB) → cloud result 확인.
Playwright는 GitHub Actions 환경에서만 설치/실행. 이 채팅의 로컬 컴퓨터에서 설치하지 않는다.

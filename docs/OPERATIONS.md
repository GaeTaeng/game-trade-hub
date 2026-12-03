# 배포·운영 안내
## 환경변수
- DATABASE_URL: PostgreSQL 연결 문자열(플랫폼 비밀값). 저장소/대화/빌드 로그에 노출 금지.
- APP_ORIGIN: 실제 HTTPS 사이트 origin. Render에서는 RENDER_EXTERNAL_URL 자동값을 기본 사용.
- PUBLIC_BETA: true(초기). 정식 운영 조건 충족 전 false로 변경하지 않는다.
- OPERATOR_CONTACT: 공개할 운영 문의 채널. 예: 이 프로젝트의 GitHub Issues 주소. 비밀/개인 자료 제출처로 쓰지 않는다.
- ADS_ENABLED/ADSENSE_CLIENT/ADSENSE_SLOT: 광고망·도메인 승인과 고지·필요 동의 처리 확인 전 활성화 금지. 초기 false.
- TRUST_PROXY: 기본 미설정. 배포 프록시가 정규화한 가장 가까운 X-Forwarded-For 주소를 신뢰할 수 있다고 확인한 경우에만 1.

## 실행
npm install --omit=dev --ignore-scripts && npm start
Node.js 24 LTS. DB가 있으면 시작 시 마이그레이션을 트랜잭션/잠금으로 실행.
GET /readyz 로 DB 상태 확인. /healthz는 프로세스 상태만 확인.
DB 미설정은 읽기 전용 준비 화면이며 거래 사이트 오픈 완료가 아니다.

## 관리자
회원가입 후 PostgreSQL 운영 콘솔에서 대상 계정을 확인한 뒤 아래와 같은 파라미터화된 운영 변경으로 지정한다.
UPDATE users SET role='admin' WHERE id='<확인된 UUID>';
아이디만 보고 임의로 지정하지 않는다. HTTP 가입 본문에서 role 변경 불가.
초기 관리자 등록은 사용자 본인 계정 생성 후 권한 부여로 별도 완료해야 한다.

## 데이터·백업
정식 운영은 만료 없는 저장소, 공급자의 백업 정책과 실제 복구 테스트를 갖춘 뒤 시작.
무료 Render Postgres는 30일 뒤 만료되므로 제한 베타 용도로만 사용. 이용자에게 테스트용 데이터만 등록하도록 안내.
유료 리소스 생성·전환은 실제 요금 검토와 사용자 선택 이후 진행.
자동 재배포 이전 배포 SHA로 롤백 가능. DB 마이그레이션은 데이터 삭제 없는 추가 변경 우선.
운영 DB를 CI에 연결하지 않는다. 테스트는 임시 Postgres만 사용하며 테스트 파일은 TRUNCATE를 실행한다.

## 공개 전 남은 운영 항목
1. 운영자 본인 관리자 등록·동선 확인.
2. 공지에 운영 주체·연락처·보유/파기·클라우드 처리 정보를 확정 반영.
3. 게임 운영정책 및 중개·개인정보 관련 적용 의무 확인.
4. DB 백업/복구·용량·만료 확인.
5. 광고망 신청·승인(베타 오픈과 별개).

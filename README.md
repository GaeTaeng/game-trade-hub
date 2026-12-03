# 모아장터 · Game Trade Hub

[체험 사이트 열기](https://game-trade-hub-preview.onrender.com)

현재는 **DB 없이 둘러보는 서비스 제안 화면**입니다. 실제 거래 서비스 오픈 전 수요와 흐름을 검증합니다.

- 예시 매물 검색, 등록·수정, 가상 계정 전환, 프로필과 양측 확인 흐름 체험
- 입력은 현재 페이지의 임시 메모리에만 존재. 새로고침하면 초기화, 다른 방문자와 공유되지 않음
- 전용 서버는 GET/HEAD만 허용. DB·Google Sheets·실제 가입·거래·광고 미연결
- 계정당 게임·서버별 활성 매물 1개를 체험. 운영 연결 시 서버·저장소의 제약으로도 강제

## 문서
- [서비스 기획](docs/PRODUCT.md)
- [데이터·권한 설계](docs/ARCHITECTURE.md)
- [순서별 작업](docs/BACKLOG.md)
- [도배 방지·Google Sheets 활용](docs/ABUSE_PREVENTION.md)

## 실행 환경
사용자 로컬을 거치지 않고 GitHub에서 소스를 반영하고 GitHub Actions에서 검증합니다.
체험: Node.js 24에서 node src/preview-server.js. 의존성 설치·DB·비밀값 불필요.
향후 운영용 서버 코드는 보존하되 배포에 사용하지 않습니다. 별도 운영 연결 없이 실제 저장 기능을 열지 않습니다.

# 배포 관제 화면 계약

이 문서는 배포 관제의 원본 파일과 화면 표현의 책임을 정한다.
사용과 해석은 [관제 가이드](../../../docs/observability/DEPLOYMENT.md),
판정값은 [관측 최신성](../../../blue-green-deploy/docs/status.md#관측-최신성)을 따른다.

## 원본과 생성물

| 파일 | 책임 |
| --- | --- |
| [source/dashboard.json](https://github.com/woowacourse-teams/2026-jarihana/blob/c1520946143c049cdcce57734c85daf1f540f26d/infra/monitoring/grafana/deployment/source/dashboard.json) | V2 resource, 조건부 행, Canvas 도형과 연결, field 바인딩 |
| [source/colors.json](https://github.com/woowacourse-teams/2026-jarihana/blob/c1520946143c049cdcce57734c85daf1f540f26d/infra/monitoring/grafana/deployment/source/colors.json) | 화면 공통 색상 |
| [source/queries.json](https://github.com/woowacourse-teams/2026-jarihana/blob/c1520946143c049cdcce57734c85daf1f540f26d/infra/monitoring/grafana/deployment/source/queries.json) | 환경별 PromQL과 판정 조건 |
| [build-dashboard.mjs](https://github.com/woowacourse-teams/2026-jarihana/blob/c1520946143c049cdcce57734c85daf1f540f26d/infra/monitoring/grafana/deployment/build-dashboard.mjs) | 원본 참조를 해석하고 구조를 검증해 생성 |
| [queries.mjs](https://github.com/woowacourse-teams/2026-jarihana/blob/c1520946143c049cdcce57734c85daf1f540f26d/infra/monitoring/grafana/deployment/queries.mjs) | 패널과 PromQL 시험이 공유하는 쿼리 연결 |
| [생성 JSON](https://github.com/woowacourse-teams/2026-jarihana/blob/c1520946143c049cdcce57734c85daf1f540f26d/infra/monitoring/grafana/provisioning/dashboards/json/jarihana-deployment.json) | Grafana 파일 프로비저닝 결과 |

생성물을 직접 수정하지 않는다. 코드 링크는 [문서 기준 버전](../../../blue-green-deploy/docs/deployment.md#적용-버전)에 고정한다.
생성과 검증 명령은 [검증 가이드](../../../blue-green-deploy/docs/verification.md#배포-관제-원본)에 둔다.

## 화면 구조

environment는 단일 선택이며 PROD를 기본으로 저장한다. PROD와 DEV는 같은 드롭다운을 사용하는
조건부 RowsLayout으로 구성하고 미선택 환경을 숨긴다. 요약 카드는 단계, 요청 대상, 관측 호스트와 요청률을 표시한다.

PROD는 Nginx와 A/B 경로, DEV는 단일 앱 구성으로 표현한다.
호스트 이름과 단계는 지표 field에 바인딩하며 특정 서버 이름과 실행 상태를 화면에 고정하지 않는다.
정확한 geometry, 좌표와 field 연결은 dashboard.json을 따른다.

## 상태와 접근성

상태는 색과 텍스트로 함께 표시한다. 실제 phase와 같은 단계만 강조하고
실패, 롤백, 취소와 미확인을 완료로 표현하지 않는다. PROD 실제 수신 경로와 DEV 구성선을 구분한다.
조회 실패를 정상 값으로 대체하지 않는다. metric의 최신성과 source 성공은 queries.json의 조건을 따른다.
기존 화면은 Canvas 확대와 이동을 사용하는 데스크톱 화면이며 별도 모바일 배치는 정의하지 않는다.

## 실시간 흐름 시안

새 UID `jarihana-deployment-live`는 기존 화면과 함께 유지한다. 배포 제어에는 손대지 않는다.
기존 Grafana 기본 패널과 Canvas를 재사용하며 별도 React 앱이나 의존성을 추가하지 않는다.

- 첫 화면은 현재 단계, 실제 신규 요청 슬롯, 관측 경과, 제어 상태를 표시한다.
- 넓은 흐름 보드는 8단계와 각 단계의 목적을 표시한다. 단계는 journal로 강조하고 지나간
  단계를 실제 성공으로 추정하지 않는다. 프론트 단독 배포는 일부 단계를 건너뛸 수 있다.
- 큰 단계는 journal의 실제 단계와 허가를 읽는다. 세부 원은 실행 코드, 배포 run ID,
  15초 이내 heartbeat가 모두 확인된 작업만 켠다. 부모 큰 단계의 원을 자식 원이 공유하지 않는다.
- 계획의 앞 4개 원은 현재 GitHub Actions 실행의 실제 job/step 상태를 모니터링 runner가
  Actions API로 읽어 표시한다. 이후 원은 coordinator와 앱 배포 스크립트가 실행 지점에서 기록한다.
  계획 표시가 journal보다 먼저 시작할 수 있다. 유효한 상태를 읽지 못하면 원은 켜지지 않는다.
- 원은 현재 실행 중인 작업만 표시한다. 실행 완료 이력이나 전체 작업 성공을 나타내지 않는다.
  개별 shell 명령의 출력과 내부 진행률은 저장하지 않는다.
- 세부 작업이 없으면 coordinator 처리/작업 결과 확인으로 표시한다. 종료 단계는 진행 중으로 표시하지 않는다.
- HTTP 관찰 시간은 journal의 시작과 종료 시각으로 계산한다. 300초는 최소 관찰 조건이며
  전체 배포의 예상 완료 시간이나 성공률이 아니다. HTTP 관찰 종료 후 경과는 증가하지 않는다.
- scope는 프론트 단독, 백엔드 단독, 공동 배포, bootstrap을 구분한다.
- 상태 이력은 range query를 쓰고 관측 공백을 연결하지 않는다. 수집 간격보다 짧은 단계는 누락될 수 있다.

### 토큰과 재사용 요소

색상은 `source/colors.json`을 공유한다. 배경 background, 작업 면 node/detail, 본문 text,
보조문 muted, 현재 단계 blue, 정상 good, 경고 warning, 실패 bad, 미확인 unknown을 사용한다.
Canvas의 여백 단위는 8, 가로 폭은 1760, 표제 22, 단계 제목 26, 설명 22, 보조문 20이다.
단계 요소는 8개를 같은 생성 함수로 만들며 상태를 색과 텍스트로 함께 전달한다.
실제 현재 값은 native stat, 이력은 state-timeline, 상세 증거는 기존 table/timeseries로 재사용한다.
장식 모션은 없고 새 흐름 보드는 확대/이동을 끄고 Grafana 키보드 동작을 유지한다.

### 검증과 한계

데스크톱 운영자용 Canvas다. 작은 화면에서는 Grafana 패널 스택을 사용한다. 8개 열의 세부 텍스트는 데스크톱에서 읽는 것을 기준으로 한다.
상태 이력과 stat은 Grafana 테마를 따르며 Canvas는 기존의 고정 어두운 팔레트를 유지한다.
Grafana 자체의 번들, Lighthouse 점수와 화면 읽기 도구 동작은 이 저장소의 변경 범위가 아니다.
세부 원은 아직 설치되지 않은 collector나 배포 제어 release에서 켜지지 않는다.
서버 수집기와 승인된 control tag 적용 후 실제 실행에서 전 단계 관측을 별도로 검증한다.

큰 단계는 가로로 연결하고 각 단계의 세부 동작은 해당 열에서 아래로 내려간다.
계획, 후보 준비, 워커 반납, API 전환, 화면 게시, 워커 활성화, 5분 관측, 확정/종료 순서다.


### 세부 흐름 원 표시

세부 동작마다 독립 PromQL field를 둔다. 계획 원은 GitHub API의 in_progress step,
나머지 원은 셸의 실행 marker를 사용한다. run ID가 다르거나 marker가 15초보다 오래되면
원은 꺼진다. 종료 상태에서는 마지막 큰 단계만 유지하며 실행 중인 세부 원은 모두 꺼진다.


### 참조 세부 단계 복원

공동 배포 흐름은 `source/flow-stages.json`에서 관리한다. 큰 단계 순서와
세부 단계 수 6/5/4/4/3/3/3/6을 유지한다. 계획의 환경 검증, 범위 선택, digest 고정,
프론트 빌드/전달은 실제 Actions 경계에 맞춘다. Compose 검사는 실제 후보 준비 단계에 둔다.
세부 단계의 길이에 따라 열의 세로 연결선 길이를 계산한다. 세부 행 간격은 120,
본문 크기는 18, 본문 폭은 184, 본문 높이는 104, 흐름 보드 높이는 1080이다.
공동 배포 설명이라는 범위를 유지하고 단독 배포의 생략 규칙은 보드 범례로 알린다.


### 도식 고정

라이브 화면의 2번 흐름 보드와 5번 서비스 경로는 모두 panZoom=false, infinitePan=false로 저장한다.
두 옵션을 함께 꺼서 Canvas 내부 스크롤과 이동을 막는다. zoomToContent=true로 처음 표시할 때
패널에 맞추며 페이지 전체의 스크롤은 유지한다.

### 실행 상태 연결

모니터링 runner는 `actions:read` 권한의 현재 run token으로 `/actions/runs/{run_id}/attempts/1/jobs`
응답만 조회한다. 응답의 step 이름과 `in_progress` 상태를 8초 간격으로 읽고 ETag를 사용한다.
상태 응답은 로그, 출력과 비밀값을 저장하지 않는다. 읽기 실패, API 예산 경계, marker 디렉터리
부재는 배포를 막지 않고 세부 원을 끈다. 15초 초과 heartbeat는 dashboard 쿼리에서 거부한다.

Linux exporter와 `plan-observer`는 `/var/lib/jarihana-observability/substeps`를 공유한다.
textfile은 Alloy가 읽기 전용으로 scrape한다. 각 host의 marker 디렉터리는 해당 runner 소유,
디렉터리 0755, 공개 가능한 숫자 payload 0644여야 한다. token이나 명령 출력은 payload에 포함하지 않는다.

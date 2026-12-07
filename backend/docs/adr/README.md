# 백엔드 ADR 목록

백엔드 기술 결정과 변경 이력을 이 목록에 기록한다. 프론트엔드 결정은
[프론트엔드 ADR 목록](../../../frontend/docs/adr/README.md)에서 찾을 수 있다.
영역을 구분하고 다른 영역의 ADR을 참조하는 방법은 [저장소 컨벤션](../../../docs/repository-conventions.md)을
따른다. 백엔드 ADR의 작성과 번호 매기기는
[프로젝트 운영 컨벤션](../conventions/project-operations.md)의 "ADR 운영" 절에 있다.

## 기록된 결정

| 번호 | 제목 | 상태 | 날짜 | 대체 관계 |
| --- | --- | --- | --- | --- |
| 0001 | [GitHub OAuth 로그인의 세션과 토큰 전달 방식](0001-github-oauth-authentication.md) | 채택 | 2026-08-19 | 결정 4는 0002가, 결정 2는 0004가 대체 |
| 0002 | [Access Token의 형식과 전달 방식](0002-access-token-cookie.md) | 채택 | 2026-08-19 | 0001의 Bearer 헤더 결정을 대체 |
| 0003 | [DB 커서로 그룹 목록을 나눠 조회한다](0003-group-list-database-cursor-pagination.md) | 채택 | 2026-08-19 | |
| 0004 | [GitHub OAuth 인가를 시작하는 주체와 state 검증 방식](0004-oauth-authorization-ownership.md) | 채택 | 2026-08-20 | 0001 결정 2를 대체 |
| 0005 | [CSRF 토큰의 저장소와 전달 방식](0005-csrf-token-delivery.md) | 채택 | 2026-08-20 | 0002의 CSRF 관련 후속 작업을 결정 |
| 0006 | [로컬 개발 인증 우회의 제거](0006-remove-local-development-auth-bypass.md) | 채택 | 2026-08-24 | |
| 0007 | [`/api` 접두사를 백엔드 context-path로 받는다](0007-api-prefix-backend-context-path.md) | 채택 | 2026-08-24 | 0005에 쿠키 경로를 정한 결정 6 추가 |
| 0008 | [4인 병렬 개발을 위한 CQRS-lite 협업 경계](0008-cqrs-lite-collaboration-boundary.md) | 채택 | 2026-08-19 | |
| 0009 | [제한된 AWS 환경에서 단일 진입점과 단일 EC2를 사용한다](0009-aws-deployment-topology.md) | 채택 | 2026-08-25 | 0001, 0002, 0004, 0005의 후속 작업을 닫음 |
| 0010 | [단일 저장소에서 애플리케이션과 인프라 경계 분리](0010-monorepo-application-infrastructure-boundaries.md) | 채택 | 2026-08-19 | |
| 0011 | [운영 RDBMS로 PostgreSQL을 선택한다](0011-postgresql-rdbms-selection.md) | 채택 | 2026-08-26 | |
| 0012 | [데이터베이스 스키마를 저장소에서 관리한다](0012-database-schema-management.md) | 제안 | 2026-08-27 | 마이그레이션 도구 미확정. 채택되면 0011에서 남긴 스키마 관리 비용을 다룬다 |
| 0013 | [자동화 테스트의 PostgreSQL을 Testcontainers로 실행한다](0013-testcontainers-test-database.md) | 채택 | 2026-09-14 | 0012의 테스트 DB Docker Compose 재사용 결정을 대체 |
| 0014 | [초기 관찰 플랫폼으로 Amazon CloudWatch를 사용한다](0014-cloudwatch-observability-platform.md) | 채택 | 2026-09-23 | |
| 0015 | [dev와 prod를 별도 EC2로 나누고 데이터베이스는 RDS 한 대에서 계정으로 나눈다](0015-separate-ec2-and-shared-rds.md) | 제안 | 2026-10-05 | 채택되면 0009의 단일 EC2와 RDS 미채택 결정을 대체 |
| 0016 | [GitHub 호스팅 러너에서 백엔드 이미지를 빌드하고 GHCR에 올린다](0016-github-hosted-build-and-ghcr.md) | 제안 | 2026-10-08 | 채택되면 0015의 결정 4(서버마다 빌드)를 대체 |
| 0023 | [직전 성공 이미지와 설정을 함께 복구하고, 개발 점검을 통과한 이미지를 운영에 배포한다](0023-release-rollback-and-dev-verified-promotion.md) | 제안(합의 항목 결정, 구현 전) | 2026-10-15 | 채택되면 0016의 결정 4(롤백 범위)와 결정 5(운영 이미지 선택)를 바꾼다 |

로컬 인증 우회를 제거하고 API 접두사 처리 방식을 바꾸기까지의 과정은
[`/api` 접두사는 누가 떼는가](../retrospectives/api-prefix-troubleshooting.md)에서 확인할 수 있다.
백엔드 ADR 0006과 0007에 이르기까지의 회고다.

## 병합 대기 중인 ADR

| 번호 | 제목 | 상태 | 날짜 | 작업 브랜치 |
| --- | --- | --- | --- | --- |
| 0015 | [알림함에 소식을 저장하고 웹푸시는 별도로 전송한다](0015-web-push-and-notification-inbox.md) | 채택, 알림함, 구독, 푸시 전송, 화면 및 SW 구현 완료 | 2026-10-02 | `feat/web-push-notifications` |
| 0017 | [모임 달력 일정과 정기 규칙 이력을 분리한다](0017-group-calendar-event-and-history-model.md) | 채택, 모임 달력 구현 완료 | 2026-10-12 | `feat/group-calendar` |
| 0018 | [초대 합류 이력을 모집 신청과 분리한다](0018-separate-invitation-acceptance-history.md) | 채택, 저장 구조, 모집 집계, 발급 및 수신 구현 완료. 수락을 소속과 PENDING 승인에 연결 | 2026-10-11 | `feat/invitation` |
| 0019 | [공유 초대 토큰의 해시와 암호문을 저장한다](0019-encrypted-invitation-token-storage.md) | 채택, 발급, 재시도, 관리 상세에서의 링크 복원 구현 완료 | 2026-10-11 | `feat/invitation` |
| 0020 | [유일 제약과 낙관적 잠금으로 초대 합류 충돌을 처리한다](0020-optimistic-invitation-acceptance.md) | 채택, 병렬 합류, 충돌 재시도, 롤백과 DDL 검증 완료 | 2026-10-11 | `feat/invitation` |
| 0021 | [Flyway로 스키마를 초기화하고 변경 이력을 관리한다](0021-flyway-schema-baseline.md) | 제안, 구현과 실제 스키마 검증 완료, 첫 등록 및 배포 대기 | 2026-10-14 | `chore/flyway-baseline` |
| 0024 | [알림과 전송 대기를 한꺼번에 저장해 DB 왕복을 줄인다](0024-jpa-native-bulk-notification-inserts.md) | 채택, JPA 벌크 INSERT와 서버 워커 전환 검증 완료. 개선 전후 부하 측정 대기 | 2026-10-15 | `refactor/notification-bulk-insert` |
| 0025 | [인덱스로 푸시 전송 후보를 좁힌 뒤 조인한다](0025-push-claim-indexed-candidates.md) | 채택, 구현과 로컬 검증 완료. PR 검토와 dev 배포 대기 | 2026-10-16 | `fix/push-delivery-claim-index` |
| 0026 | [이미지의 연결, 조회, 삭제 기준을 정한다](0026-image-lifecycle-and-access.md) | 채택, Flyway V4 구현과 검증 완료. PR #405 develop 반영 대기 | 2026-10-14 | `feat/image-lifecycle` |
| 0027 | [동시 전송 건수를 제한해 푸시를 비동기로 처리한다](0027-bounded-async-push-delivery.md) | 제안, 구현과 로컬 검증 완료. PR 검토와 배포 후 성능 측정 예정 | 2026-10-21 | `feat/push-async-delivery` |
| 0028 | [모임 채팅은 개인 경로로 받고 DB 순번으로 복구한다](0028-durable-group-chat-and-postgres-notify.md) | 채택, 로컬 구현. 운영 적용 대기 | 2026-10-25 (보완 10-26) | `docs/chat-architecture-decisions` |
| 0030 | [계정 활성 상태로 채팅 푸시를 보류하고 상태는 UNLOGGED로 저장한다](0030-account-activity-and-unlogged-chat-push.md) | 채택, V23 UNLOGGED 전환과 로컬 검증 완료. 운영 미적용 | 2026-11-06 | `feat/account-active-chat-push` |
| 0031 | [Refresh Token을 갱신할 때마다 회전하고, 재사용되면 그 로그인을 폐기한다](0031-refresh-token-rotation-and-reuse-detection.md) | 제안, 구현 전 | 2026-11-03 | `docs/refresh-token-rotation-adr` |
| 0033 | [소속 공개 모임은 확인된 소속으로 판정하고 요청 앞단의 인터셉터와 목록 SQL 조건으로 숨긴다](0033-affiliation-group-visibility.md) | 제안, 구현과 통합 테스트 완료 / PR 검토 대기 | 2026-11-24 (보완 11-26) | `feat/crew-only-group` |

## 오목 실시간 통신

- [백엔드 ADR 0029: 오목 명령은 HTTP, 판 상태 알림은 SSE를 사용한다](0029-gomoku-http-and-sse.md), 채택, 2026-11-02.

## 번호를 다시 매긴 이력

2026-10-19에 최신 `develop`에서 푸시 선점 ADR에 0025를 사용하고 있어 이미지 수명주기 ADR의
번호를 0026으로 바꿨다.

| 옛 번호 | 새 번호 | 문서 |
| --- | --- | --- |
| 0025 (`feat/image-lifecycle`) | 0026 | [이미지 수명주기와 접근](0026-image-lifecycle-and-access.md) |

2026-10-14에는 이미지 수명주기 ADR 번호가 Flyway ADR 0021과 겹쳐 0025로 변경되었다.

| 옛 번호 | 당시 번호 | 문서 |
| --- | --- | --- |
| 0021 (`feat/image-lifecycle`) | 0025 | [이미지 수명주기와 접근](0026-image-lifecycle-and-access.md) |

2026-10-14에 Flyway ADR 번호가 먼저 병합된 초대 ADR과 겹쳐 변경했다.

| 옛 번호 | 현재 번호 | 문서 |
| --- | --- | --- |
| 0018 (`chore/flyway-baseline`) | 0021 | [Flyway 스키마 baseline](0021-flyway-schema-baseline.md) |

2026-10-12에 `develop`의 모임 달력 ADR 0017과 초대 브랜치의 번호가 겹쳐,
나중에 병합하는 초대 ADR과 저장소 안의 참조를 함께 다시 매겼다.

| 옛 번호 | 현재 번호 | 문서 |
| --- | --- | --- |
| 0017 (`feat/invitation`) | 0018 | [초대 합류 이력 분리](0018-separate-invitation-acceptance-history.md) |
| 0018 (`feat/invitation`) | 0019 | [공유 초대 토큰 암호화 저장](0019-encrypted-invitation-token-storage.md) |
| 0019 (`feat/invitation`) | 0020 | [초대 수락 동시성 처리](0020-optimistic-invitation-acceptance.md) |

2026-09-14에 겹치거나 비어 있던 번호를 한꺼번에 정리했다. 옛 번호로 된 PR 본문이나 외부 문서를
읽을 때는 아래 표로 현재 번호를 찾는다.

| 옛 번호 | 현재 번호 | 문서 |
| --- | --- | --- |
| 0002 | 0003 | 그룹 목록 조회의 DB 커서 페이지네이션 (Access Token ADR과 번호 중복) |
| 0003 | 0004 | GitHub OAuth 인가 시작의 소유와 state 검증 |
| 0004 | 0005 | CSRF 토큰의 저장소와 전달 방식 |
| 0005 | 0006 | 로컬 개발 인증 우회의 제거 |
| 0006 | 0007 | `/api` 접두사를 백엔드 context-path로 받는다 |
| 0006 | 0008 | 4인 병렬 개발을 위한 CQRS-lite 협업 경계 (`/api` 접두사 ADR과 번호 중복) |
| 0007 | 0010 | 단일 저장소에서 애플리케이션과 인프라 경계 분리 |
| 0008 | 0009 | 제한된 AWS 환경에서 단일 진입점과 단일 EC2를 사용한다 |
| 0009 | 0011 | 운영 RDBMS로 PostgreSQL을 선택한다 |
| 0012 | 0012 | 데이터베이스 스키마를 저장소에서 관리한다 (0010, 0011이 비어 있던 동안의 번호) |

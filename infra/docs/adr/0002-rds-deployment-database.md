# ADR 0002. 개발과 운영 환경에서 RDS PostgreSQL을 사용한다

- 상태: 채택. 2026-10-12에 최신 develop을 통합하면서 운영 RDS 구성에 맞춰 개정했다.
- 날짜: 2026-10-05
- 범위: 개발 및 운영 RDS와 앱 호스트의 분리. 로컬 개발과 자동화 테스트는 제외한다.
- 대체 관계: [백엔드 ADR 0009](../../../backend/docs/adr/0009-aws-deployment-topology.md)의 dev/prod 호스트 공유 결정을 대체한다. prod Compose PostgreSQL 유지 결정은 최신 develop 기준과 실제 운영 DB 확인으로 대체한다.
- 관련 문서: [실행 가이드](../observability/OPERATIONS.md#db-연결-준비), [모니터링 아키텍처](../observability/ARCHITECTURE.md), [백엔드 README](../../../backend/README.md#배포-환경-설정)

## 배경

공유 개발 환경은 운영과 별도의 EC2 및 러너를 사용한다. 개발과 운영 DB는 모두 RDS PostgreSQL에서
실행하므로 앱 컨테이너를 교체하거나 내릴 때 함께 중단되지 않는다. 이전 문서에는 운영 Compose의
PostgreSQL과 `postgres-data` 볼륨을 유지한다고 적었다. 개정 당시 develop의 운영 Compose에서는
이미 RDS 접속값을 사용했고, 실제 운영 DB가 RDS의 `jarihana_prod`라는 점도 확인했다.

## 결정

dev와 prod 배포 워크플로는 `RDS_URL`, `DB_USERNAME`, `DB_PASSWORD`를 받아 각각
`jdbc:postgresql://<RDS_URL>:5432/jarihana_dev?sslmode=require`,
`jdbc:postgresql://<RDS_URL>:5432/jarihana_prod?sslmode=require`로 접속한다.
배포 설정에는 `RDS_CA_BUNDLE_PATH`나 CA 파일 마운트가 필요하지 않다. 배포에 앞서 RDS
엔드포인트, 보안 그룹, 데이터베이스, 사용자, 스키마, 권한을 준비한다.

운영 배포에서 `jarihana-prod` 러너는 develop 배포가 GHCR에 올린 이미지 중 백엔드 트리 태그에
해당하는 이미지를 받는다. 그다음 `jarihana-prod` Compose 프로젝트의 백엔드와 Alloy 컨테이너를
교체한다. 배포 후 `infra/scripts/verify-backend.sh prod`를 실행하고, 점검에 실패하면 직전에
성공한 배포의 태그로 되돌린다.

Alloy의 DB 직접 검사는 `POSTGRES_MONITOR_DSN`으로 RDS에 접속한다. 장기 운영에서는 앱 DB 계정과
분리한 `pg_monitor` 전용 계정을 권장한다. 현재 저장소에는 DSN 전달 경로만 있으며, 사용자가 전달한
앱 계정 기반 DSN의 실제 접속과 `pg_monitor` 권한은 아직 검증하지 않았다. dev 예시는
`postgresql://postgres_monitor:<encoded-password>@<rds-endpoint>:5432/jarihana_dev?sslmode=require&connect_timeout=3`,
prod 예시는
`postgresql://postgres_monitor:<encoded-password>@<rds-endpoint>:5432/jarihana_prod?sslmode=require&connect_timeout=3`이다.
관리자 계정을 모니터링 DSN에 넣지 않는다.

스키마 정책은 기존 `ddl-auto: validate`를 유지한다. 로컬 개발과 테스트 PostgreSQL은 기존 설정을 유지한다.

## 감수하는 점

dev와 prod에서 RDS에 연결하려면 DNS, 네트워크, 보안 그룹, DB 계정이 모두 준비돼야 한다. DB를
앱 EC2 밖에서 실행하므로 Compose의 상태 점검만으로 DB가 연결 가능한지는 알 수 없다. 배포 후
앱의 상태, Actuator의 DB 연결 검사, Alloy PostgreSQL exporter의 수집을 각각 확인한다.

EC2 unix exporter는 앱 호스트를 관측한다. Hikari 지표는 앱 연결 풀 상태이므로 DB의 CPU,
디스크, 락, 쿼리 상태를 대신하지 않는다. PostgreSQL exporter로 직접 연결 상태와 기본 통계를
수집하지만 DB 자원 전반의 대시보드와 전용 알림까지 구현한 것은 아니다.

## 검토한 대안

| 대안 | 이번 선택 |
| --- | --- |
| dev와 prod 모두 RDS로 통일 | 선택. 최신 develop과 실제 운영 DB 확인이 이 방향이다 |
| prod Compose PostgreSQL 유지 | 최신 develop의 prod Compose와 실제 운영 DB가 RDS라서 폐기한다 |
| 앱 EC2의 PostgreSQL 컨테이너를 dev에도 유지 | 공유 개발 DB를 앱 컨테이너 생명주기에서 분리하려는 요구와 맞지 않는다 |
| RDS CA 파일을 필수 마운트로 둔다 | 현재 dev/prod 접속 계약은 `sslmode=require`이며 워크플로, Compose에서 CA 파일을 요구하지 않는다 |
| 모니터링 DSN에 앱 관리자 계정을 재사용 | DB 관측 권한과 앱 쓰기 권한을 분리하지 못한다 |

## 전환과 완료 기준

dev와 prod RDS 연결, 모니터링 전용 계정 권한과 스키마 준비 상태는 배포 전후에 각각 확인한다.
실제 API와 DB 작업, 로그, 메트릭 수신까지 확인한다.

이번 변경에서는 실제 AWS RDS 생성, 데이터 이관, 계정 권한 검증을 수행하지 않았다.
당시 기존 EC2의 CloudWatch Agent 제거와 AWS 자원 정리는 별도 작업으로 남겼다.
배포 전에 알림 규칙, 외부 감시, 백업 복원을 확인해야 한다.

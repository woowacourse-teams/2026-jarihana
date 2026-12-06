# ADR 0021. Flyway로 스키마를 초기화하고 변경 이력을 관리한다

- 상태: 제안. 구현을 마쳤고 개발 및 운영 DB의 스키마를 대조했다. 격리된 복원 DB에서 검증했으며,
  실제 DB 등록과 첫 배포는 대기 중이다.
- 날짜: 2026-10-14
- 관련 결정: [백엔드 ADR 0012](0012-database-schema-management.md),
  [백엔드 ADR 0013](0013-testcontainers-test-database.md)
- 운영 절차: [Flyway baseline 도입과 배포 검증](../operations/flyway-baseline.md)

## 배경

기존 수동 SQL에는 데이터베이스를 처음부터 만들 기준 스키마가 없고, 어떤 SQL이 적용됐는지도
기록하지 않는다. 로컬의 Hibernate update와 테스트의 create-drop은 엔티티를 바탕으로 스키마를
만들므로 운영에 적용할 SQL이 빠져도 이를 발견하기 어렵다.

2026-10-14에 실제 dev와 prod DB를 읽기 전용으로 조회해 두 스키마가 같음을 확인했다. 실제
덤프에 맞춰 초안에서 빠진 enum 검사 제약을 추가하고 제약 이름을 바로잡았다.

## 결정안과 구현

- Spring Boot 4.1.0 Flyway starter와 PostgreSQL 모듈을 사용한다.
- `src/main/resources/db/migration/V1__baseline.sql`로 빈 PostgreSQL 17에 현재 스키마와
  Spring Session 테이블을 생성한다. 출처는 dev/prod PostgreSQL 17.11의 실제 schema-only 덤프이며 소유자와 권한은 제외한다.
- 모든 환경에서 Flyway를 실행한 뒤 Hibernate로 스키마를 검증한다. Spring Session의 별도
  초기화는 끈다.
- 기존 DB는 실제 스키마를 대조한 뒤에만 버전 1을 기준선(baseline)으로 등록한다. 자동 등록은
  기본적으로 끄고 최초 도입 환경에서만 일시적으로 허용한다.
- PR CI와 dev 이미지 빌드에서 같은 마이그레이션으로 전체 테스트를 실행한다.
- 기존 날짜별 SQL은 기록과 데이터 백필을 위해 보존하며 새 스키마 변경은 V2 이후로 관리한다.

## 검토한 대안

| 대안 | 판단 |
| --- | --- |
| 수동 SQL 유지 | 적용 이력과 빈 DB 재현, 마이그레이션 누락 검증을 해결하지 못한다 |
| Hibernate update 유지 | 운영용 SQL 누락을 로컬과 테스트에서 발견하지 못한다 |
| Liquibase | 이번 범위에서는 SQL 버전 파일로 충분하며 추가 changelog 체계의 실익이 적다 |
| 모든 DB를 자동 baseline | 오래되거나 다른 DB도 최신 상태로 인정할 수 있어 기본값으로 사용하지 않는다 |

## 이점과 비용

배포 전에 빈 DB를 초기화하고 엔티티 매핑을 검증할 수 있다. DB에는 마이그레이션 적용 이력과
체크섬이 남는다. 이미지 빌드에는 PostgreSQL 테스트 시간이 추가된다. 기존 로컬 DB는 최신
스키마와 대조하거나 다시 만들고, 이후 엔티티를 변경할 때는 마이그레이션을 작성한다.
Hibernate 검증 범위에 없는 인덱스와 제약은 SQL을 비교하거나 별도 테스트로 확인한다.

## 후속 작업

- 실제 스키마 추출, V1 대조, 배포 계정의 CREATE 권한 및 테이블 소유권 확인과 격리 복원 DB 기동 검증을 완료했다.
- 복구 가능한 백업을 확인하고 검증한 스키마 상태에서 첫 baseline 등록과 dev/prod 배포를 진행한다.
- 첫 도입 성공 후 자동 baseline 설정을 끄고 채택 상태 및 백엔드 ADR 0012의 후속 작업을 갱신한다.
- 이번 검증은 확인한 스키마 시점의 호환성을 검증하며 미래 SQL, 데이터 충돌과 잠금 실패까지 보장하지 않는다.

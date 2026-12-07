# ADR 0025. 인덱스로 푸시 전송 후보를 좁힌 뒤 조인한다

- 상태: **채택. 구현과 로컬 검증을 마쳤으며 PR 검토와 dev 배포를 기다리고 있다.**
- 날짜: 2026-10-16
- 결정 범위: 푸시 워커의 `claimNextRow` 쿼리와 동시 실행 및 실행 계획 검증
- 관련 결정: [백엔드 ADR 0015 (알림함과 웹푸시 분리)](0015-web-push-and-notification-inbox.md),
  [백엔드 ADR 0024 (JPA 벌크 INSERT와 워커 저장소 전환)](0024-jpa-native-bulk-notification-inserts.md)
- 구현과 검증: [PR #428](https://github.com/woowacourse-teams/2026-jarihana/pull/428), [백엔드 ADR 목록](README.md)

## 배경과 문제

dev에서 푸시 워커가 DB 연결 하나를 오랫동안 점유하는 느린 쿼리가 반복됐다. `pg_stat_activity`에서
선점 쿼리가 약 **19.5초째 실행 중**인 것을 확인했다. `wait_event`는 `DataFileRead`였고, 쿼리를
막는 PID는 목록에 없었다. JVM의 `scheduling-1` 스레드도 `claimNextRow`의 JDBC 응답을 기다리고
있었다. 관측한 병목은 선점 쿼리의 데이터 읽기였다. 연결 누수나 잠금 경합을 판단하기에는 관측 자료가 부족했다.

당시 `notification_deliveries`의 `n_live_tup`은 약 **288만**, `notifications`는 약 **289만**이었다.
이는 PostgreSQL 통계 추정치다. `notification_deliveries`의 `pg_stats`에서 `PENDING` 비율은 약 99.56%였다.

기존 쿼리는 다음 순서로 전송 작업 한 건을 선점했다.

1. 전송 시각이 지난 `PENDING` 또는 `RETRY`와 선점 기한이 만료된 `IN_FLIGHT`의 조건을 `OR`로 묶는다.
2. `notifications`와 `push_subscriptions`를 조인해 다음 상태를 정한다.
3. `next_attempt_at`, `id` 순서로 정렬하고 `FOR UPDATE SKIP LOCKED LIMIT 1`을 적용한다.
4. 선택한 전송 기록을 `UPDATE ... RETURNING`으로 갱신한다.

기존에는 두 부분 인덱스가 있었다.

| 인덱스 | 키 | 적용 조건 |
| --- | --- | --- |
| `idx_notification_deliveries_due` | `(next_attempt_at, id)` | `status IN ('PENDING', 'RETRY')` |
| `idx_notification_deliveries_expired_lease` | `(locked_until, id)` | `status = 'IN_FLIGHT'` |

실제 dev의 기존 쿼리에 `EXPLAIN`을 실행했더니 후보를 고를 때
`Seq Scan → Hash Join → Sort → LockRows → Limit` 순서를 택했다. 마지막 UPDATE는 기본 키
인덱스를 사용했다. 그 전에 **전송 기록과 알림을 대량으로 읽고 정렬한 뒤 한 건을 고르는 비용**이
컸다. 기존 부분 인덱스와 `LIMIT 1`로는 이 단계의 비용을 줄이지 못했다.

워커의 `fixedDelay=1000`은 이전부터 쓰던 설정이다. 쿼리가 길어지면 연결을 오래 점유하며, 다음
조회에서도 같은 비용이 발생할 수 있다. 조회 주기, 모니터링 플러그인 제거, JPA 전환이 이번 현상을
일으켰는지는 확인하지 못했다.

## 결정

**JPA 네이티브 쿼리에서 전송 시각이 지난 후보와 선점 기한이 만료된 후보를 각각 최대 한 건
고른다. 그중 최종 한 건만 알림 및 구독과 조인한다.** 스키마를 변경하지 않고 기존 부분 인덱스를 사용한다.

| 단계 | 처리 |
| --- | --- |
| `due_candidate` | `PENDING`/`RETRY`에서 `next_attempt_at <= :now`인 후보를 `(next_attempt_at, id)` 순서로 선택한다. `FOR UPDATE OF d SKIP LOCKED LIMIT 1`을 적용한다 |
| `expired_candidate` | `IN_FLIGHT`에서 `locked_until <= :now`인 후보를 같은 순서로 선택한다. `FOR UPDATE OF d SKIP LOCKED LIMIT 1`을 적용한다 |
| `selected_candidate` | 두 후보를 `UNION ALL`로 모으고 `(next_attempt_at, id)` 순서로 최종 한 건을 선택한다 |
| 조인과 갱신 | 최종 후보만 `notifications`와 `push_subscriptions`에 조인한다. 다음 상태를 정한 뒤 `UPDATE ... RETURNING`으로 선점한다 |

후보를 제한하는 세 CTE에는 `MATERIALIZED`를 명시한다. 각 분기에서 첫 후보를 뽑고 그중 앞선
행을 고르면 두 분기를 합쳐도 기존의 `(next_attempt_at, id)` 순서가 유지된다. 선점 기한이 만료된
작업도 일반 전송 후보와 같은 기준으로 비교한다.

각 분기에서 `LIMIT`을 적용하기 전에 `SKIP LOCKED`로 잠긴 행을 건너뛴다. 다른 트랜잭션이 첫
행을 잠갔더라도 뒤의 후보를 찾을 수 있다. 동시 실행 중에는 잠긴 작업보다 뒤에 있던 작업이 먼저
선점될 수 있다.

## 선택 이유와 검토한 대안

기존 부분 인덱스에 맞게 `OR` 조건을 나눠 후보를 먼저 줄인다. 선점은 단일 SQL에서 원자적으로
처리하며 기존 전송 정책을 유지한다. 후보를 한 건으로 좁힌 뒤 기본 키로 조회해 조인한다.

| 대안 | 판단 |
| --- | --- |
| **분기별 candidate 제한 후 JOIN** | **채택.** 기존 인덱스, JPA 네이티브 쿼리를 활용하며 선택 순서와 atomic UPDATE를 유지한다 |
| 인덱스만 추가 | 이미 due, expired lease용 인덱스가 있다. 이번 실행계획에서 확인한 JOIN, Sort 이전의 candidate 제한 문제를 먼저 해결한다 |
| connection pool 확대 | 동시에 수행할 수 있는 작업은 늘지만, claim 한 번의 read, Sort 비용은 줄지 않는다 |
| 조회 간격 늘리기 | 조회 빈도는 줄지만 개별 쿼리의 실행 시간과 DB 연결 점유 시간은 줄지 않는다 |
| 테스트 데이터 정리 | 대기 작업의 양을 줄일 수 있다. 데이터가 다시 늘면 같은 쿼리에서 병목이 재발할 수 있다 |
| 애플리케이션에서 SELECT 후 UPDATE | 행 잠금과 트랜잭션을 별도로 관리해야 한다. 현재는 SQL 한 문장으로 원자적으로 선점할 수 있다 |
| 메시지 큐 도입 | 데이터 모델과 운영 범위가 커진다. 먼저 현재 DB 큐의 선점 쿼리를 개선한다 |

## 유지하는 정책과 감수하는 비용

- `CANCELLED`, `FAILED`, `IN_FLIGHT`를 판정하는 기준과 시도 횟수를 올리는 규칙을 유지한다.
  선점 토큰과 기한, 재시도 및 만료 작업 복구도 기존 정책을 따른다.
- 선점은 기존의 짧은 트랜잭션에서 처리하고, 외부 푸시 요청은 그 트랜잭션이 끝난 뒤 보낸다.
- 두 분기에 모두 후보가 있으면 **최대 두 전송 행을 잠그고 그중 한 행만 UPDATE**한다. 선택하지
  않은 행도 트랜잭션이 끝날 때까지 잠겨 있어 여러 워커가 동시에 실행할 때 추가 경합이 생길 수 있다.
- 만료된 선점을 찾는 인덱스는 `(locked_until, id)` 순서다. 선택 순서인 `(next_attempt_at, id)`와
  달라 이 분기에서는 정렬이 남을 수 있다. 선점 기한이 만료된 `IN_FLIGHT` 행이 많이 쌓이면
  실행 비용을 별도로 측정하고 인덱스를 검토한다.
- PostgreSQL CTE, 부분 인덱스, `SKIP LOCKED`에 대한 의존성이 커지고 쿼리가 복잡해진다.
  인덱스 스캔 여부는 데이터 분포와 통계에 따라 달라질 수 있다.

## 검증 결과

### 동작과 실행 계획

- 저장소의 실제 `@Query`로 2만 건을 테스트해 기존 전송 시각 인덱스와 알림 기본 키 조회를 확인했다.
  기존 쿼리는 같은 검증을 통과하지 못했다. `EXPLAIN` 뒤에는 전송 행의 수가 유지되는지 확인한다.
- `PENDING`, `RETRY`, 선점 기한이 만료된 `IN_FLIGHT`가 섞여 있을 때의 선택 순서와 시각이 같은
  작업의 ID 순서를 검증했다. 다음 전송 시각이 오지 않았거나 선점 기한이 남은 작업은 제외한다.
- 세 상태 각각에서 `SKIP LOCKED`, 동시 선점, 롤백, 이전 선점 결과가 최신 상태를 덮지 않는 동작을
  회귀 테스트로 확인했다.
- 최신 `develop` 반영 후 `cd backend && ./gradlew test --no-daemon --console=plain`을 실행했다.
  **테스트 스위트 103개와 테스트 851개가 통과했고, 실패, 오류, 생략은 0건이었다.**
- 실제 dev 데이터에서는 `EXPLAIN`으로만 수정 쿼리의 계획을 확인했다. 두 부분 인덱스를 사용해
  후보를 좁힌 뒤 기본 키로 조회했다.

### 로컬 대량 데이터 비교

PostgreSQL 17에서 같은 합성 데이터로 두 쿼리를 비교했다. 전송 기록과 알림은 각각 2,883,146건,
구독은 1,006건이었다. 전송 기록의 약 99.56%는 `PENDING`이었고, 선점 기한이 지난 `IN_FLIGHT`
행은 없었다. `shared_buffers=90MB`와 `work_mem=4MB`로 실행하고, 기본 키와 관련 인덱스를
구성했다. 일부 외래 키와 추가 유일 제약을 생략했다.

`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)`으로 실제 UPDATE를 실행한 뒤 매번 ROLLBACK했다.
개선 전후 쿼리를 번갈아 세 번씩 측정했고, 실행 사이에 캐시를 비우지 않았다.

| 항목 | 개선 전 | 개선 후 |
| --- | --- | --- |
| 실행 시간(각 3회) | 6,906.295 / 3,157.775 / 3,070.818 ms | 116.127 / 0.266 / 0.264 ms |
| 실행 시간 중앙값 | 3,157.775 ms | 0.266 ms |
| 후보 선택 과정 | 대량 Seq Scan, Hash Join, external merge Sort | 전송 시각 인덱스에서 1행, 만료 선점 인덱스에서 0행을 읽은 뒤 최종 후보 선택 |
| 실행당 임시 블록 쓰기 | 85,757 | 0 |

이 수치는 합성 데이터와 측정 당시 캐시 상태에서 얻은 로컬 결과다. **dev RDS의 실제 지연 시간은
배포 후 별도로 측정한다.**

## 적용 상태와 후속 확인

2026-10-16 기준 구현은 [PR #428](https://github.com/woowacourse-teams/2026-jarihana/pull/428)에서
검토 중이다. 조사 중에 dev 워커를 중지했으며 수정 쿼리는 아직 dev에 배포하지 않았다.

병합과 배포 후 워커를 다시 시작할 때 선점 지연, DB 연결 사용량과 대기량, 데이터 읽기, 실제 실행
계획을 확인한다. 여러 워커가 동시에 후보 행을 잠그는 영향과 선점 기한이 만료된 대기 작업의 양도
함께 확인한다. 테스트 구독과 누적 전송 작업은 별도의 운영 작업에서 정리한다.

## 구현 위치

- [PushDeliveryWorkRepository](../../src/main/java/com/project/jarihana/notificationdelivery/command/repository/PushDeliveryWorkRepository.java)
- [PushDeliveryWorkRepositoryTest](../../src/test/java/com/project/jarihana/notificationdelivery/PushDeliveryWorkRepositoryTest.java)
- [PushDeliveryConcurrencyTest](../../src/test/java/com/project/jarihana/notificationdelivery/PushDeliveryConcurrencyTest.java)

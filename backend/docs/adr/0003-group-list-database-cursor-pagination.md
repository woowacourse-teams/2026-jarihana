# ADR 0003. DB 커서로 그룹 목록을 나눠 조회한다

- 상태: 채택
- 날짜: 2026-08-19
- 관련 문서: [영속성 컨벤션](../conventions/persistence.md), [아키텍처 컨벤션](../conventions/architecture.md), [그룹 API 엔드포인트 설계](../context/api/endpoints/README.md)

## 배경

`GET /api/groups`는 무한 스크롤을 위해 `cursor`, `size`, `nextCursor`, `hasNext`를
사용한다. 초기 방식은 Repository에서 `findAll()`로 그룹을 전부 읽고, Service에서 조건에 맞는
그룹을 골라 페이지를 나눈다. 그룹이 많아지면 매번 전체를 읽는 비용이 커진다.

- DB는 응답에 필요하지 않은 데이터까지 애플리케이션으로 보낸다.
- 전체 목록이 커질수록 애플리케이션의 메모리 사용량과 GC 부담도 늘어난다.
- `size`가 작아도 전체 조회 비용은 줄어들지 않는다.
- 여러 사용자가 동시에 요청하면 같은 전체 목록 조회를 반복한다.

## 결정

1. DB 쿼리에서 커서 조건과 그룹 목록 필터를 적용한다. 필터는 상태, 유형, 키워드, 가입 관계,
   구성원 역할, 모집 여부를 포함한다.
2. 정렬 기준은 `createdAt DESC, id DESC`로 고정한다.
3. 커서는 현재 페이지의 마지막 행을 가리키는 불투명 문자열이다.
   Service가 커서를 해석해 `createdAt`과 `id`를 Repository에 조회 조건으로 전달한다.
4. Repository는 다음 조건으로 커서 이후의 행만 조회한다.

   ```sql
   created_at < :cursorCreatedAt
   OR (created_at = :cursorCreatedAt AND id < :cursorId)
   ```

5. 현재 요청의 `size`로 `Pageable.ofSize(size)`를 만들어 DB `LIMIT`을 적용한다. 커서가 조회
   시작점을 정하므로 `Pageable`의 페이지 번호는 매번 0을 사용한다.
6. 무한 스크롤에는 전체 개수보다 다음 페이지가 있는지가 필요하다. `Page` 대신 `Slice`를
   반환하고, 개수 집계 쿼리 없이 `hasNext`를 제공한다.
7. DB에서 그룹 목록의 범위를 먼저 줄인다. 그 페이지에 있는 그룹의 구성원, 활성 모집, 승인 신청
   집계를 한꺼번에 조회해 `GroupListProjection`을 만든다.

## 구현 책임

- `GroupJpaRepository`는 필터, 커서, 정렬을 적용해 `Slice<Group>`을 조회한다.
- `JpaGroupListRepository`는 해당 페이지의 관련 데이터를 일괄 조회해 `Slice<GroupListProjection>`으로 변환한다.
- `GroupQueryService`는 요청을 검증하고 인증된 회원 ID를 확인한다. 커서를 인코딩하거나 디코딩하고,
  조회 결과를 응답 형식으로 변환한다.

## 검토한 대안

| 대안 | 장점 | 채택하지 않은 이유 |
| --- | --- | --- |
| 전체 조회 후 Service에서 필터, 페이지네이션 | 구현이 단순하다 | 데이터 증가에 따라 조회, 메모리 비용이 선형으로 증가한다 |
| `Page`와 offset 페이지네이션 | Spring Data JPA 기본 기능을 바로 사용할 수 있다 | 무한 스크롤에 필요하지 않은 count 쿼리와 offset 누적 비용이 생긴다 |
| `Slice`만 사용하고 커서 조건은 적용하지 않음 | 구현이 쉽다 | 매 요청이 첫 데이터부터 다시 읽어 중복 조회가 발생한다 |
| 모든 연관 데이터를 하나의 조인 쿼리로 조회 | Repository 호출 수가 적다 | 구성원 컬렉션 조인으로 행이 중복되고 집계, 페이지 조립이 복잡해진다 |

## 결과

- DB가 필터와 커서 조건을 적용해 요청한 크기의 그룹 페이지를 애플리케이션에 전달한다.
- 전체 개수를 세는 쿼리 없이 `hasNext`를 제공한다.
- 페이지에 포함된 그룹의 연관 데이터만 조회한다.
- 커서 조건이 정렬 기준과 같으므로 페이지를 넘겨도 순서가 일관된다.

## 후속 작업

- 실제 운영 데이터 규모에 맞춰 `status`, `type`, `created_at`, `id` 및 관계 조회
  조건의 인덱스를 검토한다.
- 실행 SQL과 실행 계획을 확인해 키워드 검색 성능을 검토한다.
- 인증 회원 Provider가 연결되면 가입 관계, 역할 조건의 실행 계획을 다시 확인한다.

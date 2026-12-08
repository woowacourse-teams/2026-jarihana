# 크루 캐릭터 추천과 기존 회원 적용

V63~V65와 새 아바타 렌더러가 적용된 환경에서 먼저 가짜 자료로 절차를 확인한다. 운영 명단과 캐릭터를 대조해 확정된 매핑만 입력한다. GitHub 숫자 ID와 외형이 들어간 파일은 비공개 작업 공간에 보관한다.

## 가입 추천 조합 적재

입력은 BOM 없는 UTF-8 NDJSON이다. 한 줄에 문자열 `github_id`, 스튜디오 `character_id`, [회원 아바타 API 형식](../context/api/endpoints/member-avatar.md)의 `appearance`를 담은 JSON 객체 하나를 넣는다. `appearance`에는 기본 파츠까지 포함한다. 허용 파츠와 세부 설정은 현재 배포할 회원 아바타 계약으로 검사한 자료를 사용한다. SQL은 JSON 구조, 필드 길이, 명단 존재 여부, 매핑 중복을 검사한다. 닉네임·GitHub 로그인 이름은 입력에서 제외한다.

```bash
# 입력 수와 새로 추가하거나 외형을 갱신할 수를 확인한다.
psql -X "$DATABASE_URL" -f backend/db/operations/crew-avatar-presets-import.sql < "$PRESETS_NDJSON"

# 검수한 매핑을 같은 입력으로 등록한다.
psql -X "$DATABASE_URL" -v apply=true \
  -f backend/db/operations/crew-avatar-presets-import.sql < "$PRESETS_NDJSON"
```

같은 계정과 캐릭터의 외형만 다시 적재할 수 있다. 이미 등록된 캐릭터를 다른 계정으로 연결하거나 같은 계정에 다른 캐릭터를 연결하면 전체 적재를 거절한다. 입력에서 빠진 기존 추천은 유지한다.

## 기존 회원에 한 번 적용

추천이 등록된 GitHub 숫자 ID와 가입 계정의 GitHub 숫자 ID가 일치하는 활성 회원이 대상이다. 회원 타입은 조회 조건에 사용하지 않는다. 캠페인 이름에는 영문 소문자, 숫자, 하이픈, 밑줄을 쓰고 매번 같은 실행에 같은 이름을 사용한다. 파일을 복사해 실행할 때는 같은 디렉터리의 `crew-avatar-options.sql`, `crew-avatar-write.sql`도 함께 둔다.

```bash
# 적용 대상, 기존 아바타를 가진 대상, 아직 활성 가입 계정이 없는 추천 수를 확인한다.
psql -X "$DATABASE_URL" -v campaign=crew-avatars-2026 \
  -f backend/db/operations/crew-avatar-apply.sql

# 적용 대상 확정 후 실행한다.
psql -X "$DATABASE_URL" -v campaign=crew-avatars-2026 -v apply=true \
  -f backend/db/operations/crew-avatar-apply.sql
```

실제 적용은 회원별 이전 외형과 적용한 외형을 `crew_avatar_assignment`에 기록한다. 이전 아바타가 없었던 경우도 기록한다. 백업과 아바타 저장은 같은 트랜잭션에서 수행하며, 회원이 설정을 저장할 때 쓰는 회원 행 잠금을 사용한다. 잠금 대기에 실패하면 전체를 되돌린다. 적용이 끝난 캠페인은 다시 실행해도 동일 회원이나 나중에 가입한 회원을 변경하지 않는다. 대상이 0명인 실행은 캠페인을 기록하지 않는다.

## 복원

```bash
# 되돌릴 대상 수와 가입 해지 또는 이후 편집 등으로 건너뛸 수를 확인한다.
psql -X "$DATABASE_URL" -v campaign=crew-avatars-2026 \
  -f backend/db/operations/crew-avatar-rollback.sql

psql -X "$DATABASE_URL" -v campaign=crew-avatars-2026 -v apply=true \
  -f backend/db/operations/crew-avatar-rollback.sql
```

현재 외형과 수정 시각이 캠페인 적용 직후와 같은 활성 회원만 복원한다. 기존 행이 있었으면 백업을 복원하고 없었으면 적용 시 만든 행을 지운다. 사용자가 이후 변경·삭제한 아바타는 유지한다. 복원한 캠페인은 닫히며, 가입 추천에 쓰는 `crew_avatar_preset`도 그대로 유지한다.

`CrewAvatarOperationsTest`는 PostgreSQL 17에서 실제 `psql`로 적재·적용·복원, 실행 전 변경 없음, 중복 실행, 이후 가입·수정 보존을 검증한다.

# 크루 캐릭터 추천과 기존 회원 적용

운영 백엔드가 배포 중 처음 시작할 때 Flyway V66이 등록 대상 72명의 GitHub 숫자 ID와 캐릭터 외형을 SQL에 있는 값으로 읽는다. 운영 DB인 `jarihana_prod`에서 추천 조합을 등록하고, 계정이 일치하는 활성 회원의 기존 아바타를 백업한 뒤 새 아바타를 저장한다. 아직 가입하지 않은 크루에게는 추천만 등록한다.

추천 등록, 백업, 적용은 하나의 트랜잭션이다. 매핑의 GitHub 숫자 ID가 운영 크루 명단에 없거나 저장에 실패하면 전체를 되돌린다. 정상 배포 이후에는 Flyway 이력으로 재적용을 방지한다. 로컬과 개발 DB에는 운영 매핑을 넣지 않는다.

Blue-Green 배포에서는 후보 백엔드의 기동 시점에 공유 DB가 변경된다. 트래픽을 이전 백엔드로 다시 보내도 DB 적용 기록은 유지된다.

## 복원

이전 아바타로 돌려야 할 때 아래 SQL로 영향 범위를 조회하고 복원한다. 현재 외형과 수정 시각이 캠페인 적용 직후와 같은 활성 회원만 복원한다. 이후 사용자가 변경하거나 삭제한 아바타와 가입 추천 목록은 유지된다.

```bash
psql -X "$DATABASE_URL" -v campaign=crew-avatars-2026 \
  -f backend/db/operations/crew-avatar-rollback.sql

psql -X "$DATABASE_URL" -v campaign=crew-avatars-2026 -v apply=true \
  -f backend/db/operations/crew-avatar-rollback.sql
```

# 크루 캐릭터 추천과 기존 회원 적용

운영 백엔드가 배포 중 처음 시작할 때 Flyway V66이 비공개 매핑을 읽는다. 추천 조합을 등록한 뒤 GitHub 숫자 ID가 일치하는 활성 회원의 기존 아바타를 백업하고 새 아바타를 저장한다. 가입하지 않은 크루에게는 추천만 등록한다. 셋 중 하나라도 실패하면 전부 되돌리고 새 백엔드의 기동이 실패한다. 이후 재배포에서는 Flyway 이력으로 재적용을 방지한다.

최초 운영 배포 전 GitHub Actions `prod` 환경의 비밀값 `CREW_AVATAR_PRESETS_GZIP`에 검수한 UTF-8 NDJSON을 gzip으로 압축하고 줄바꿈 없이 Base64로 인코딩한 값을 설정한다. 한 줄은 문자열 `github_id`, 스튜디오 `character_id`, [회원 아바타 API 형식](../context/api/endpoints/member-avatar.md)의 `appearance`를 담는다. 운영 DB에 등록된 명단을 기준으로 매핑한다. V66을 이미 실행한 운영 DB에서 앱을 다시 기동하는 데는 비밀값이 필요하지 않다. 로컬과 개발은 운영 매핑 없이 기본 스키마를 검증한다.

Blue-Green 배포에서는 후보 백엔드의 기동 시점에 공유 DB가 변경된다. 트래픽을 이전 백엔드로 다시 보내도 DB 적용 기록은 유지된다.

## 복원

이전 아바타로 돌려야 할 때 아래 SQL로 영향 범위를 조회하고 복원한다. 현재 외형과 수정 시각이 캠페인 적용 직후와 같은 활성 회원만 복원한다. 이후 사용자가 변경하거나 삭제한 아바타와 가입 추천 목록은 유지된다.

```bash
psql -X "$DATABASE_URL" -v campaign=crew-avatars-2026 \
  -f backend/db/operations/crew-avatar-rollback.sql

psql -X "$DATABASE_URL" -v campaign=crew-avatars-2026 -v apply=true \
  -f backend/db/operations/crew-avatar-rollback.sql
```

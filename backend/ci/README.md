# 백엔드 테스트 분할 시간표

ShardPilot은 `test-durations.tsv`에서 테스트 클래스별 실행 시간(초)을 읽는다. 한 CI의 모든 그룹은 같은 커밋의 시간표를 사용한다. 처음 추가된 클래스는 다음 시간표에 기록될 때까지 클래스 이름의 해시로 배정된다.

초기 시간표는 [GitHub CI 실행 47569758519](https://github.com/woowacourse-teams/2026-jarihana/actions/runs/47569758519)에서 수집했다. 갱신할 때는 성공한 PR 또는 수동 CI 한 건의 모든 `shard-history-*` 아티팩트를 같은 디렉터리에 받는다. `SHARDS`에는 해당 실행에서 실제로 완료된 백엔드 그룹 수를 지정한다. 저장소 루트에서 다음과 같이 후보를 만든 뒤 차이를 검토해 반영한다.

```bash
reports=$(mktemp -d)
gh run download "$RUN_ID" --pattern 'shard-history-*' --dir "$reports"
python3 .github/scripts/shard-history.py "$reports" --shards "$SHARDS" > "$reports/durations.tsv" &&
  cp "$reports/durations.tsv" backend/ci/test-durations.tsv
```

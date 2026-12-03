# 중앙 배포 수집기 운영

배포 Nginx EC2의 중앙 수집기는 배포 저널, 실제 요청 경로, EC2와 완료 요청 수를 관측한다.
배포 단계 실행과 Nginx 전환, worker 제어는 [배포 제어기](../../blue-green-deploy/docs/architecture.md)가 담당한다.
앱 A/B의 Alloy 구성은 [서버 구성](../../blue-green-deploy/docs/server-setup/README.md#앱-alloy와-조회-경로)을 따른다.

## 수집 경로와 구성

```text
Nginx EC2의 systemd timer
  -> collect.sh -> deployment.prom
  -> 같은 EC2의 textfile 전용 Alloy
  -> 모니터링 EC2의 사설 Nginx -> Prometheus -> Grafana

계획 앞 4개 원은 모니터링 EC2의 `plan-observer` Actions job이 같은 run의 jobs API를 읽어
`substeps` textfile에 기록한다. 후속 단계 marker는 Nginx coordinator와 앱 runner가 각자의
호스트 textfile에 기록하고 Alloy가 Prometheus로 보낸다.
```

이 수집기는 앱 A/B의 전체 앱 Alloy, 모니터링 EC2의 호스트 Alloy와 별도다.
배포 설정과 저널, Nginx와 EC2는 읽기만 하고 관측 결과와 요청 수 cursor는 수집기 전용 디렉터리에 기록한다.
수집 성공이 배포 성공을 승인하거나 복구를 실행하지는 않는다.
한 번의 수집 결과는 같은 디렉터리의 임시 파일에서 완성한 뒤 rename으로 교체한다.
이 경계는 일부만 갱신된 파일을 읽는 일을 막지만 Prometheus 전송과 Grafana 평가 전체의 원자성을 뜻하지 않는다.

| 구성 | 운영 경로와 계약 |
| --- | --- |
| timer/service | `jarihana-observability@prod.timer`, `jarihana-observability@prod.service` |
| 기본 unit | `/etc/systemd/system/jarihana-observability@.timer`, `jarihana-observability@.service` |
| prod timer override | `/etc/systemd/system/jarihana-observability@prod.timer.d/30-second-interval.conf` |
| 실행 | `jarihana-coordinator` 계정, `collect.sh prod`, oneshot, 제한 시간 110초 |
| 수집기 설치 파일 | `/opt/jarihana-observability/infra/monitoring/deployment/`의 `collect.sh`, `journal.sh`, `details.sh`, `traffic.sh` |
| 공통 helper 복사본 | `/opt/jarihana-observability/infra/scripts/deploy/actions/{common,cloud,nginx}.sh` |
| 입력 | `/etc/jarihana-deploy/prod/coordinator.json`, `/var/lib/jarihana-deploy/prod/state.json`, 로컬 Nginx probe와 access log |
| 출력 | `/var/lib/jarihana-observability/prod/textfile/deployment.prom` |
| 세부 실행 marker | `/var/lib/jarihana-observability/substeps/prod-*.prom` |
| Alloy 설정과 Compose | 수집기 설치 디렉터리의 `config.alloy`, `docker-compose.yml`, `prod.env` |
| Alloy 컨테이너 | `jarihana-observability-prod-alloy-1`, `grafana/alloy:v1.20.1`, `restart: unless-stopped` |
| 리소스 한도 | 메모리 128 MiB, CPU 0.5 |
| 관리 주소 | 호스트 loopback `127.0.0.1:12347`에서 컨테이너의 12345로 연결 |
| WAL | `jarihana-observability-prod_alloy-data` named volume을 `/var/lib/alloy/data`에 mount |

Alloy는 textfile collector만 활성화한다. 설정과 textfile 디렉터리는 read-only mount이며
Docker socket은 mount하지 않는다. 전송 대상은 `PROMETHEUS_REMOTE_WRITE_URL`로 지정한
사설 monitoring gateway의 `/prometheus/api/v1/write`다. 공개 Grafana 주소를 전송 대상으로 사용하지 않는다.

컨테이너 이름만으로 호스트를 식별하지 않는다. 다른 EC2에 같은 이름의 컨테이너가 있을 수 있으므로
접속한 호스트와 config, textfile, WAL의 실제 mount를 함께 확인한다.

## 실행 주기와 권한

기본 timer 파일의 `OnUnitInactiveSec=5s` 위에 prod 전용 drop-in이 적용된다.
drop-in은 기존 `OnUnitInactiveSec` 값을 비운 뒤 `30s`를 지정한다.
기본 unit 파일만 읽고 운영 수집 주기를 5초로 판단하지 않는다.

| 설정 | 값과 의미 |
| --- | --- |
| `OnBootSec` | 부팅 후 5초 |
| prod의 `OnUnitInactiveSec` | 직전 수집이 끝난 뒤 30초 대기 |
| `AccuracySec` | 1초 |
| Alloy scrape | 5초 간격, timeout 4초 |

실제 수집 간격에는 스크립트 실행 시간이 더해진다. Alloy가 5초마다 파일을 읽어도
파일 내용이 5초마다 갱신되는 것은 아니다. timer의 active/waiting과 oneshot service의
inactive/dead, 종료 코드 0은 실행 사이의 정상 대기 상태일 수 있다.
서비스 종료 결과와 다음 실행, 파일 안의 관측 시각을 함께 확인한다.

수집기 전용 prod 디렉터리는 `jarihana-coordinator` 소유 0750,
textfile 디렉터리는 0755, 출력 파일은 0644다. `substeps` 디렉터리는 계획 observer가 실행되는
monitoring runner 소유 0755로 만들고 숫자 marker는 0644로 쓴다. coordinator와 앱 호스트의 같은
경로도 각 호스트의 해당 runner 소유여야 실행 marker를 기록한다. `.code`, `.owner`, `.lock`은
runner만 읽고 쓴다. `prod.env`는 root 소유 0600으로 유지한다.
실행 계정에는 보호된 coordinator 설정과 저널 읽기, 필요한 Docker 조회와
EC2 DescribeInstances, 사설 monitoring gateway 접근이 필요하다.

## 관측값 해석

- A/B와 host_id, instance_id의 매핑은 검증한 coordinator topology에서 가져온다.
- Nginx 경로는 로컬 `/__deployment`의 슬롯, 예상 upstream, 실제 upstream과 API 성공 응답을 함께 검사한다.
  저널의 전환 의도나 양쪽 앱의 healthy 상태만으로 활성 경로를 정하지 않는다.
- `jarihana_nginx_active_slot`은 A=1, B=2, unknown=-1이다.
  `jarihana_nginx_route`는 선택된 슬롯이 1, 다른 슬롯이 0, 관측 실패는 -1이다.
- phase는 idle=0, PREPARING=1, HANDOFF=2, SWITCHING=3, OBSERVING=4, SEALED=5,
  COMPLETE=6, ROLLING_BACK=7, ROLLED_BACK=8, NEEDS_ATTENTION=9이며 검증 실패는 -1이다.
  `lease_valid`는 phase와 별도로 해석한다.
  진행 중인 배포의 lease가 유효하지 않으면 phase=-1이다. COMPLETE, ROLLED_BACK과 NEEDS_ATTENTION은
  오래된 heartbeat 때문에 phase를 unknown으로 덮어쓰지 않는다.
- `old_workers_drained`는 같은 Nginx 컨테이너와 generation에서 이전 PID/starttick이 사라져야 1이다.
  이전 worker가 있으면 0, ticket 부재나 재시작 등으로 판단할 수 없으면 -1이다.
- 완료 요청 수는 실제 upstream access log를 누적하며 `/__deployment` probe는 제외한다.
  컨테이너나 A/B 매핑이 바뀌면 counter가 초기화될 수 있다. 로그 유실 구간의 전체 요청 수를 보장하지 않는다.
  파싱 실패나 처리 상한 초과를 요청 수 0으로 해석하지 않는다.

`jarihana_deployment_collector_timestamp_seconds`는 실제 수집 시작 시각이다.
오래된 textfile을 Alloy가 계속 읽으면 scrape 시각만 새로워질 수 있다.
`source_success`와 성공 때만 갱신되는 `source_observed_timestamp_seconds`도 함께 본다.
config, journal, nginx, ec2_A/B, nginx_drain과 traffic은 독립된 source다.
한 source의 성공을 전체 수집 성공으로 해석하지 않는다.

저장소의 수정된 수집기는 prod의 `mode=deploy`, `frontend_only=true`, `old==target` 저널을 허용한다.
backend-only와 공동 배포는 기존처럼 서로 다른 A/B를 요구한다. 두 only 플래그가 동시에 true이거나
boolean이 아니면 거부하며, 기존 환경, topology, 소스 SHA 형식과 lease 검증을 유지한다.
frontend-only에서 Nginx reload ticket이 없으면 연결 정리 값은 -1이다.

롤백 중이거나 완료된 상태, 또는 `http_recovered=true`인 상태는 `rollback_drain_ticket`을 관측한다.
복구 후 NEEDS_ATTENTION도 같은 ticket을 유지한다. 롤백 ticket이 없거나 잘못됐으면 -1이며,
최초 전환의 `drain_ticket`으로 대신 성공을 표시하지 않는다. 일반 전환은 기존 ticket을 사용한다.

운영 설치본에도 위 두 관측 수정이 반영되어 있다. 원본 병합과 서버 적용은 별도 절차이므로,
갱신할 때 설치 파일의 해시와 실제 textfile, Prometheus 수신을 함께 확인한다.
실제 API 경로와 프론트 상태는 [상태 확인](../../blue-green-deploy/docs/status.md)에서 별도로 대조한다.
격리된 저널 검증은 실제 서비스의 프론트 배포나 롤백 실행 검증과 구분한다.

## 읽기 전용 확인

아래 명령은 배포 Nginx 호스트에서 실행한다. 보호 파일과 컨테이너 환경 전체를 출력하지 않는다.

```sh
systemctl cat --no-pager jarihana-observability@prod.timer
systemctl show --no-pager jarihana-observability@prod.timer \
  -p ActiveState -p UnitFileState -p DropInPaths -p TimersMonotonic
systemctl show --no-pager jarihana-observability@prod.service \
  -p User -p Group -p ExecStart -p TimeoutStartUSec -p ExecMainStatus
stat /var/lib/jarihana-observability/prod/textfile/deployment.prom
docker inspect --format '{{.Config.Image}} {{.State.Running}}' \
  jarihana-observability-prod-alloy-1
docker inspect --format '{{range .Mounts}}{{println .Type .Source .Destination .RW}}{{end}}' \
  jarihana-observability-prod-alloy-1
curl --fail http://127.0.0.1:12347/-/ready
```

필요한 파일 조회와 Docker 접근은 해당 서버의 허용된 관리자 권한으로 수행한다.
Prometheus에서는 다음 지표를 실제 경로와 앱 health에 대조한다.

```promql
jarihana_nginx_route{environment="prod"}
time() - jarihana_deployment_collector_timestamp_seconds{environment="prod"}
jarihana_deployment_source_success{environment="prod",source="nginx"}
time() - jarihana_deployment_source_observed_timestamp_seconds{environment="prod",source="nginx"}
```

화면과 알림의 유효 시간은 [관측 최신성](../../blue-green-deploy/docs/status.md#관측-최신성)을 따른다.
위 실행 주기와 소비자의 유효 시간은 서로 다른 설정이다.
수신된 job/instance 라벨은 실제 series로 확인하며 scrape 설정의 job_name만으로 단정하지 않는다.

## 요청 수 수집 실패와 복구

`source="traffic"`가 0이면 요청 수를 0으로 해석하지 않는다. 처리 상한은 한 번에 4 MiB,
20,000줄이며 Docker 조회 실패, access log 파싱 실패나 상한 초과 때는 cursor와 누적값을
그대로 보존한다. 같은 구간을 재시도하므로 원인이 남아 있으면 자동으로 복구되지 않을 수 있다.
공백이 들어간 디코딩 URI는 정상 경로로 처리하며, 형식이 깨진 access log는 조용히 버리지 않는다.

1. timer를 멈추고 진행 중인 service가 끝났는지 확인한다. 수집기 전용
   `/var/lib/jarihana-observability/prod/collector.lock`을 잡아 수동 실행과도 경합하지 않게 한다.
2. 해당 컨테이너의 로그 형식, 조회 오류와 처리량을 조사한다. 잘못된 파서나 처리 상한의
   조정이 필요하면 검토한 수정본을 먼저 설치한다. 최근 30초 구간도 상한을 넘는다면
   상태 초기화만으로 해결되지 않는다. 배포 저널과 Nginx 설정은 수정하지 않는다.
3. 원인 해결 후 재시도한다. 누적 구간을 포기해야 한다면 운영자가 누락을 인지한 뒤
   잠금을 유지한 상태에서 `nginx-traffic.json`을 보호된 백업 디렉터리로 옮긴다.
   다음 수집은 현재 시각에서 2초를 뺀 시점 직전 30초만 새로 집계한다.
   기존 누적 counter는 초기화되며 버린 구간은 복원되지 않는다. 자동 초기화는 하지 않는다.
4. 잠금을 해제하고 수집기만 재실행한 뒤 timer를 다시 시작한다.
   `source="traffic"` 성공, 관측 시각과 A/B counter의 새 값 및 Prometheus 수신을 확인한다.
   복구 전후의 `rate`/`increase`는 누락된 구간의 전체 요청 수를 보장하지 않는다.

## 관리 원본과 재구성

호스트 계정, 보호된 coordinator 설정과 Docker 권한은
[Nginx 호스트 구성](../../blue-green-deploy/docs/server-setup/coordinator.md)에서 먼저 준비한다.
아래 배치 명령은 새 서버의 관리자 Bash용이며, 빈 서버 전체 실행은 미검증이다.
기존 설치본을 갱신할 때는 [갱신의 경계](#갱신의-경계)와 백업/복원 계획을 먼저 확인한다.

[수집기 원본](../../monitoring/deployment/README.md)은 운영 설치본의 파일을 보존한다.
저장소의 `infra/` 경로를 설치 경로 `/opt/jarihana-observability/` 아래에 그대로 유지한다.
수집기는 `infra/scripts/deploy/actions/`의 helper 복사본을 참조한다.
이 복사본은 수집기 설치 버전에 속하며, `infra/blue-green-deploy/scripts/actions/`의 현재 배포 제어기와
섞어 교체하지 않는다. 수집기가 호출하는 helper는 설정 검증, 경로와 EC2 상태, Nginx worker 조회다.

systemd 원본은 `infra/monitoring/deployment/systemd/`에서 `/etc/systemd/system/`으로 대응한다.
기본 timer와 prod drop-in을 함께 준비해야 30초 대기를 재현할 수 있다.
`prod.env`의 값은 보호된 운영 설정에서 관리하며 저장소에 올리지 않는다.
이 원본에는 설치기가 없으므로 아래는 관리자 재구성 절차이며 이번 PR에서 실행한 작업은 아니다.

1. 기존 파일, 수집기 상태와 WAL을 보존하고 timer/service의 진행 중 실행 여부를 확인한다.
   `/var/lib/jarihana-observability/substeps`를 만들고 monitoring Actions runner에 소유권을 준다.
2. 위 매핑에 따라 수집 스크립트 3개, helper 3개, Alloy/Compose와 systemd 파일을 준비한다.
   설치 디렉터리는 root 소유 0755, 수집 스크립트는 0755, helper와 비밀값 없는 설정은 0644로 유지한다.
3. 기존 실행 계정과 coordinator 읽기 권한을 확인하고, 위 표의 상태 디렉터리 권한과 root 소유 0600의
   `prod.env`를 복원한다. 이 파일에는 `DEPLOYMENT_ENVIRONMENT=prod`, 기존 private remote write 주소와
   `ALLOY_ADMIN_PORT=12347`을 지정한다. 새 계정이나 IAM 권한을 임의로 부여하지 않는다.
4. 전용 Compose의 Alloy validate를 수행하고, 기존 named volume을 유지한 채 수집기 unit과
   prod timer, 전용 Alloy만 관리한다. 앱과 배포 제어기를 재시작하지 않는다.
5. 위 읽기 전용 명령과 실제 Prometheus 관측 시각으로 수집 결과를 확인한다.

### 새 서버의 원본 배치

중앙 수집기는 Actions와 독립된 설치형 도구다. 중앙 수집기와 helper를 포함하는
별도의 승인 commit을 선택한다. 저장소에 형상 관리한 코드를 쓰며 feature 브랜치의 설치기나
현재 배포 제어기 helper를 임의로 섞지 않는다.

```bash
set -euo pipefail
test "$(id -u)" -eq 0
umask 077
INPUT_DIR=/root/jarihana-reconstruction
install -d -o root -g root -m 0700 "$INPUT_DIR"
read -r -p '중앙 수집기 원본을 포함하는 승인 commit SHA: ' COLLECTOR_SHA
[[ $COLLECTOR_SHA =~ ^[a-f0-9]{40}$ ]]
COLLECTOR_SOURCE="$INPUT_DIR/collector-$COLLECTOR_SHA"
test ! -e "$COLLECTOR_SOURCE"
git init "$COLLECTOR_SOURCE"
git -C "$COLLECTOR_SOURCE" remote add origin https://github.com/woowacourse-teams/2026-jarihana.git
git -C "$COLLECTOR_SOURCE" fetch --depth=1 origin "$COLLECTOR_SHA"
git -C "$COLLECTOR_SOURCE" checkout --detach "$COLLECTOR_SHA"
test "$(git -C "$COLLECTOR_SOURCE" rev-parse HEAD)" = "$COLLECTOR_SHA"
test -f "$COLLECTOR_SOURCE/infra/monitoring/deployment/collect.sh"
DEST=/opt/jarihana-observability
test ! -e "$DEST/infra/monitoring/deployment/collect.sh"
install -d -o root -g root -m 0755 "$DEST/infra/monitoring/deployment" "$DEST/infra/scripts/deploy/actions"
for file in collect.sh journal.sh traffic.sh; do
  install -o root -g root -m 0755 "$COLLECTOR_SOURCE/infra/monitoring/deployment/$file" "$DEST/infra/monitoring/deployment/$file"
done
for file in common.sh cloud.sh nginx.sh; do
  install -o root -g root -m 0644 "$COLLECTOR_SOURCE/infra/scripts/deploy/actions/$file" "$DEST/infra/scripts/deploy/actions/$file"
done
for file in config.alloy docker-compose.yml; do
  install -o root -g root -m 0644 "$COLLECTOR_SOURCE/infra/monitoring/deployment/$file" "$DEST/infra/monitoring/deployment/$file"
done
install -d -o root -g root -m 0755 /var/lib/jarihana-observability
install -d -o jarihana-coordinator -g jarihana-coordinator -m 0750 /var/lib/jarihana-observability/prod
install -d -o jarihana-coordinator -g jarihana-coordinator -m 0755 /var/lib/jarihana-observability/prod/textfile
for unit in jarihana-observability@.service jarihana-observability@.timer; do
  install -o root -g root -m 0644 "$COLLECTOR_SOURCE/infra/monitoring/deployment/systemd/$unit" "/etc/systemd/system/$unit"
done
install -d -o root -g root -m 0755 /etc/systemd/system/jarihana-observability@prod.timer.d
install -o root -g root -m 0644 \
  "$COLLECTOR_SOURCE/infra/monitoring/deployment/systemd/jarihana-observability@prod.timer.d/30-second-interval.conf" \
  /etc/systemd/system/jarihana-observability@prod.timer.d/30-second-interval.conf
```

관리자가 `INPUT_DIR/collector-prod.env`에 다음 키와 실제 값을 준비한다. 기존 환경이면 보호 원본을 복원한다.
remote write의 실제 값이나 비밀 정보를 터미널에 표시하지 않는다.

```dotenv
DEPLOYMENT_ENVIRONMENT=prod
ALLOY_ADMIN_PORT=12347
PROMETHEUS_REMOTE_WRITE_URL=REPLACE_ME
```

앱의 WAL은 이 volume과 별개다. 여기의 volume 이름은 Compose 프로젝트로 결정되며,
복원할 때는 같은 이름과 실제 데이터, UID/GID를 준비한다. 가동 중 WAL을 단순 복사해 복원으로 간주하지 않는다.

```bash
test -f "$INPUT_DIR/collector-prod.env"
if grep -q REPLACE_ME "$INPUT_DIR/collector-prod.env"; then exit 1; fi
install -o root -g root -m 0600 "$INPUT_DIR/collector-prod.env" "$DEST/infra/monitoring/deployment/prod.env"
CENTRAL_WAL=jarihana-observability-prod_alloy-data
read -r -p '새 환경의 빈 WAL이면 new, 기존 WAL 복원이면 restore: ' WAL_MODE
case "$WAL_MODE" in
  new) if docker volume inspect "$CENTRAL_WAL" >/dev/null 2>&1; then exit 1; fi ;;
  restore) docker volume inspect "$CENTRAL_WAL" >/dev/null ;;
  *) exit 1 ;;
esac
collector_compose=(docker compose --env-file "$DEST/infra/monitoring/deployment/prod.env" \
  -p jarihana-observability-prod -f "$DEST/infra/monitoring/deployment/docker-compose.yml")
"${collector_compose[@]}" config --quiet
# new이면 다음 run에서 Compose가 named volume을 만든다. restore는 실제 데이터 복원 후에만 진행한다.
"${collector_compose[@]}" run --rm --no-deps alloy validate /etc/alloy/config.alloy
"${collector_compose[@]}" up -d alloy
systemctl daemon-reload
systemctl start jarihana-observability@prod.service
systemctl enable --now jarihana-observability@prod.timer
systemctl show --no-pager jarihana-observability@prod.service -p User -p ExecStart -p ExecMainStatus
systemctl show --no-pager jarihana-observability@prod.timer -p ActiveState -p TimersMonotonic -p DropInPaths
```

복원 시 수집기 전용 상태와 traffic cursor도 일관된 백업에서 복원한다. 다른 Nginx 컨테이너나
topology의 cursor를 그대로 정상 데이터로 취급하지 않는다. textfile 복원은 새 관측이 아니다.
마지막으로 [읽기 전용 확인](#읽기-전용-확인)에서 실제 source별 성공과 최신성을 확인한다.
bootstrap 전이나 reload ticket이 없는 상태의 unknown을 service exit 0만 보고 성공으로 바꾸지 않는다.

## 갱신의 경계

중앙 수집기는 앱 Alloy Compose나 Monitoring Deploy만으로 복원되지 않는다.
재구성하려면 수집 스크립트, 실제 참조 경로의 helper, 전용 Compose/Alloy와 env,
기본 service/timer와 prod drop-in을 검토한 설치 원본으로 함께 준비해야 한다.
운영 복사본의 helper 경로는 현재 배포 제어 패키지의 저장소 경로와 다르므로 경로를 함께 대조한다.
패키지 경로 변경이나 Git 병합만으로 기존 서버의 복사본이 갱신되지는 않는다.

기존 설치 버전, 파일 소유권과 읽기 권한, DescribeInstances 권한, 사설 gateway 연결,
부팅 시 시작 설정과 WAL mount를 확인한다. timer 기본값과 prod override를 함께 복원하고,
활성 WAL을 새 빈 볼륨으로 바꾸거나 다른 호스트의 textfile을 읽게 만들지 않는다.
원본과 배포 저널, 수집기 전용 상태 및 WAL을 보존한 뒤 수집기만의 갱신 범위를 검토한다.
상태가 불확실하면 [수동 조사](../../blue-green-deploy/docs/recovery.md#수동-조사)를 따른다.

### 기존 설치본의 제어태그 제거 대응

이전 수집기는 설정의 `topology.control`과 저널의 `control_sha`를 요구한다.
제어태그를 제거할 때는 [최초 전환](../../blue-green-deploy/docs/release-sha.md) 유지보수 중에
수집 스크립트와 helper 6개를 같은 검토된 소스로 갱신한다. main 병합이나 앱 배포가 이 설치본을 갱신하지 않는다.
이번 갱신에는 Alloy 이미지, Compose, `prod.env`, WAL, traffic cursor와 systemd 주기 변경이 필요하지 않다.

아래는 최초 전환 1단계에서 배포 잠금과 수집기 잠금을 확보한 **같은 Nginx 서버 관리자 Bash**에서 실행한다.
이 절에서는 잠금을 다시 열거나 해제하지 않는다. 앱과 Nginx 컨테이너는 계속 실행한다.
서버 설정/저널 백업은 최초 전환 절차에서 별도로 보존한다. 진행 중인 배포나 수집 실행이 있으면 먼저 끝날 때까지 기다린다.

```bash
set -euo pipefail
test "$(id -u)" -eq 0
umask 077
read -r -p '검토한 수집기 소스 checkout의 절대 경로: ' COLLECTOR_SOURCE
[[ $COLLECTOR_SOURCE == /* ]]
test -f "$COLLECTOR_SOURCE/infra/monitoring/deployment/journal.sh"
DEST=/opt/jarihana-observability
files=(infra/monitoring/deployment/{collect,journal,traffic}.sh
       infra/scripts/deploy/actions/{common,cloud,nginx}.sh)
for file in "${files[@]}"; do
  test -f "$DEST/$file"
  bash -n "$COLLECTOR_SOURCE/$file"
done
systemctl stop jarihana-observability@prod.timer
if systemctl is-active --quiet jarihana-observability@prod.service; then
  echo '수집 실행이 끝난 뒤 다시 진행하세요.' >&2
  exit 1
fi
COLLECTOR_BACKUP=$(mktemp -d /root/jarihana-collector-backup.XXXXXX)
tar -C "$DEST" -cpf "$COLLECTOR_BACKUP/scripts.tar" "${files[@]}"
for file in "${files[@]}"; do
  mode=0644
  [[ $file != infra/monitoring/deployment/* ]] || mode=0755
  install -o root -g root -m "$mode" "$COLLECTOR_SOURCE/$file" "$DEST/$file"
  cmp -- "$COLLECTOR_SOURCE/$file" "$DEST/$file"
done
```

중간 교체가 실패하면 타이머를 멈추고 수집기 잠금을 유지한 상태로
`tar -C "$DEST" -xpf "$COLLECTOR_BACKUP/scripts.tar"`로 6개 파일을 함께 복원한다.
서버 설정/저널을 구형 형식으로 복구할 때도 이 백업과 같은 세대로 맞춘다.
새 설정/저널을 구형 수집기로 읽히는 혼합 상태에서 운영을 재개하지 않는다.

설정과 배포 기록 전환, watchdog 갱신까지 끝나면 최초 전환 4단계에 따라 잠금을 해제한 뒤 다음 확인을 수행한다.

```bash
systemctl start jarihana-observability@prod.service
systemctl show --no-pager jarihana-observability@prod.service -p ExecMainStatus
grep -Fx 'jarihana_deployment_source_success{environment="prod",source="config"} 1' \
  /var/lib/jarihana-observability/prod/textfile/deployment.prom
grep -Fx 'jarihana_deployment_source_success{environment="prod",source="journal"} 1' \
  /var/lib/jarihana-observability/prod/textfile/deployment.prom
```

종료 코드뿐 아니라 위 두 source 성공과 [관측 시각](#관측값-해석), 실제 경로와 Prometheus 수신을 확인한다.
모든 최초 전환 확인이 끝난 뒤 기존에 실행 중이던 수집 타이머를
`systemctl start jarihana-observability@prod.timer`로 재개한다. 그 뒤 main 머지로 새 배포를 시작한다.

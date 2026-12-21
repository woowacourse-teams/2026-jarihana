# 아지트 멀티플레이 실행 구성

신규 EC2에서 Spring realtime 컨테이너 하나를 개발과 운영이 함께 사용한다. CloudFront가 브라우저의 WSS를 받고 `/ws/realtime`을 EC2의 HTTP 8080으로 전달한다. realtime은 입장 토큰의 서명과 발급자를 확인하고, 해당 환경의 PostgreSQL과 방에 연결한다. 같은 모임 ID를 쓰더라도 개발과 운영의 방 상태는 분리된다.

| 환경 | 토큰 발급자 | 읽기 설정 |
| --- | --- | --- |
| 개발 | `jarihana-api-dev` | `REALTIME_DEV_TOKEN_KEY`, `REALTIME_DEV_DB_JDBC_URL`, `REALTIME_DEV_DB_USERNAME`, `REALTIME_DEV_DB_PASSWORD` |
| 운영 | `jarihana-api-prod` | `REALTIME_PROD_TOKEN_KEY`, `REALTIME_PROD_DB_JDBC_URL`, `REALTIME_PROD_DB_USERNAME`, `REALTIME_PROD_DB_PASSWORD` |

## 공용 컨테이너 배포

[Realtime Deploy](../../.github/workflows/realtime-deploy.yml)는 서버 테스트와 아지트 DB 마이그레이션 변경에서 Gradle·두 DB WebSocket·Alloy 검증을 실행한다. 서버 실행 코드나 배포 설정이 바뀐 develop push와 develop 수동 실행에서 ARM64 이미지를 발행한다. 배포 잡은 개발과 운영이 함께 쓰는 컨테이너를 교체한다. 워크플로 파일이 기본 브랜치인 `main`에 반영된 후에는 Actions에서 `develop`을 선택해 수동으로 실행할 수 있다. PR에서는 GitHub 호스팅 러너에서 검증만 실행한다.

- 준비 잡 두 개와 배포 잡은 `jarihana-realtime` 라벨의 Linux ARM64 러너 한 대에서 실행한다. 러너 서비스 계정으로 Docker와 Compose를 실행할 수 있어야 한다.
- 준비 잡은 기존 GitHub `dev`·`prod` Environment에서 `RDS_URL`, `DB_USERNAME`, `DB_PASSWORD`, `FRONTEND_ORIGIN`, `ACCESS_TOKEN_SECRET`을 읽는다. 환경별 JDBC 주소와 입장 키를 계산해 배포 잡에 전달한다. 배포 잡은 두 Origin을 합쳐 `REALTIME_ALLOWED_ORIGINS`로 설정한다.
- CloudFront에 EC2 원본을 `HTTP only`, 포트 `8080`, 빈 Origin path로 등록한다. Behavior 경로는 `/ws/realtime`, 캐시 정책은 `CachingDisabled`로 지정한다. Origin request policy에서 `Origin`, `Sec-WebSocket-Key`, `Sec-WebSocket-Version`을 전달한다.

- 기존 API 배포의 GitHub `dev`와 `prod` Environment에 각각 `REALTIME_WEBSOCKET_URL`을 지정한다. 두 환경에 같은 WSS 주소를 줄 수 있다. API는 입장 조건을 만족하는 요청에 토큰을 발급한다. 브라우저 연결에는 공용 컨테이너와 CloudFront 경로가 필요하다. 운영 API는 realtime Compose 오버레이가 포함된 배포 제어 태그를 사용한다. [운영 배포 절차](../blue-green-deploy/docs/deployment.md)

서버는 정확히 `/ws/realtime`에 연결을 받는다. `/ws/realtime/*`만 등록하면 끝에 `/`가 없는 이 주소와 일치하지 않으므로 정확한 경로의 Behavior가 필요하다. 기존 프론트 배포의 CDN 사전 검사는 정확한 경로와 기존 wildcard 경로를 모두 허용하지만, 이 검사를 통과했다고 실제 WebSocket 연결까지 확인한 것은 아니다.

배포 잡은 새 이미지의 `--check-blueprints`로 두 환경의 도면, 기본 배치, 가구·소품 카탈로그와 조회 권한을 검사한다. 이 검사가 실패하면 실행 중인 서버는 계속 요청을 처리한다. 성공하면 이미지 digest로 Compose를 갱신하고 EC2에서 `http://127.0.0.1:8080/healthz`를 확인한다. 이 점검에는 개발과 운영 양쪽 PostgreSQL의 연결과 조회 권한이 포함된다. 실패하면 현재 Actions 설정으로 마지막 성공 이미지, Compose와 Alloy 설정을 복원한다. 첫 배포에는 복원 기록이 없다.

공용 realtime 서버는 개발·운영 DB 모두에서 `space_blueprint_geometry` 뷰로 방 도면을 읽는다. 공용 서버를 배포하기 전에 백엔드가 두 DB에 Flyway V60을 적용해야 한다. 배포 검사는 두 DB의 뷰와 조회 권한을 확인한다.

준비 잡은 설정을 EC2의 메모리 파일시스템 `/dev/shm`에 실행 번호와 시도 번호별로 저장한다. 배포 잡이 끝날 때 삭제하며, 강제 종료로 남은 설정은 다음 준비 잡이 1시간 경과 후 정리한다. 재시도할 때는 **Re-run all jobs**를 선택해 이번 시도의 설정을 다시 준비한다.

## 공용 EC2에서 화면 공유 켜기

`REALTIME_LIVEKIT_ENABLED=true`로 배포하면 기존 realtime EC2에서 Spring, Alloy와 함께 LiveKit이 실행된다. Spring은 Docker 네트워크에서 `http://livekit:7880`으로 관리 API를 호출하고, LiveKit은 같은 네트워크에서 `http://realtime:8080/internal/livekit/webhooks`로 서명된 이벤트를 보낸다. 개발과 운영 브라우저는 같은 LiveKit에 접속하며 서버가 미디어 방 이름에 환경을 포함한다.

| AWS 리소스 | 필요한 설정 |
| --- | --- |
| 기존 realtime EC2 | EC2에서 TCP `80`과 `443`이 비어 있어야 한다. `80`은 CloudFront에서 HTTP 요청을 받는다. `443`은 브라우저가 공인 IPv4로 접속하는 WebRTC ICE/TCP 포트다. 현재 보안 그룹의 허용 규칙과 호스트 방화벽에서 두 경로가 통과하는지 확인한다. |
| 기존 `jarihana.com` CloudFront | Spring의 TCP `8080` 원본 도메인을 재사용해 LiveKit용 `HTTP only`, TCP `80`, 빈 Origin path 원본을 추가한다. `/rtc`와 `/rtc/*` 두 Behavior를 지정해 새 원본으로 전달한다. HTTPS를 사용하며 캐시 정책은 `CachingDisabled`로 지정한다. 원본 요청 정책은 모든 쿼리 문자열과 `Origin`, `Sec-WebSocket-Key`, `Sec-WebSocket-Version`, `Sec-WebSocket-Protocol`, `Sec-WebSocket-Extensions` 헤더를 전달하도록 지정한다. 쿠키는 전달하지 않는다. |

브라우저는 `wss://jarihana.com` 아래의 `/rtc` 경로에서 시그널링하고 EC2 공인 IPv4의 TCP `443`으로 LiveKit SFU에 직접 연결한다. CloudFront의 HTTPS `443`은 별도의 엔드포인트다. LiveKit은 이 구성에서 ICE/TCP를 제공하며 TURN은 꺼져 있다. 기존 `/ws/realtime`은 CloudFront와 Spring의 TCP `8080` 경로를 계속 사용한다. [LiveKit 포트 안내](https://docs.livekit.io/transport/self-hosting/ports-firewall/) · [CloudFront WebSocket 설정](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/distribution-working-with.websockets.html)

AWS 경로를 준비한 뒤 GitHub **Settings → Secrets and variables → Actions**의 저장소 범위에 다음 값을 등록한다.

| 종류 | 이름 | 값 |
| --- | --- | --- |
| Variable | `LIVEKIT_PUBLIC_HOST` | `jarihana.com` |
| Variable | `LIVEKIT_PUBLIC_IP` | realtime EC2의 공인 IPv4 |
| Secret | `LIVEKIT_API_SECRET` | `openssl rand -hex 32`로 생성한 64자리 16진수 키 |
| Variable | `REALTIME_LIVEKIT_ENABLED` | 위 설정을 마친 뒤 `true` |
| Variable | `LIVEKIT_NEARBY_MEDIA_ENABLED` | 게스트를 포함한 근거리 웹캠·마이크 대화에 `true`. 기본값은 `false`이며 개발·운영 공용 설정이다. |

값을 등록한 뒤 `develop`의 **Realtime Deploy**를 실행한다. 이 배포는 개발·운영이 공유하는 realtime 컨테이너를 교체한다. CloudFront 배포 상태가 완료되면 화면 공유를 쓸 환경에 백엔드 Flyway V52가 적용되었는지 확인한다. 두 개의 다른 외부 네트워크에서 발표·시청을 검증하면서 브라우저가 CloudFront를 통해 시그널링하고 EC2의 TCP `443`을 미디어 연결에 사용하는지 확인한다. 같은 조건에서 기존 realtime의 CPU·메모리·네트워크 사용량도 확인한다.

배포 검사는 Spring과 LiveKit의 로컬 HTTP 응답을 확인하고, 실패하면 마지막 성공 이미지와 Compose·LiveKit 설정을 복원한다. 스냅샷은 그때의 Docker 설정 파일을 보관하며 Actions 변수와 비밀값은 배포 시점의 값을 사용한다. LiveKit을 끄려면 `REALTIME_LIVEKIT_ENABLED=false`로 재배포하고, LiveKit 사용 상태로 복원할 가능성이 있는 동안에는 도메인·IP·비밀값을 유지한다.

## 로컬 빌드와 설정 확인

1. JDK 21·Node 24·Docker를 준비한다.
2. `realtime/`에서 `./gradlew test bootJar`를 실행한다. 이미지 빌드 방법과 앱의 제한값은 [realtime README](../../realtime/README.md)를 따른다.
3. [예제 설정](.env.example)을 로컬 설정 파일로 복사하고 검증용 값과 이미지 digest를 입력한다.
4. 저장소 루트에서 `docker compose --env-file <설정파일> -f infra/realtime/compose.yaml config --quiet`로 확인한다.
5. `bash infra/realtime/verify-livekit-compose.sh`로 선택 배포 Compose, 실제 LiveKit 컨테이너의 관리 API 인증과 TCP 연결을 확인한다. 로컬의 TCP `80`과 `443`이 비어 있어야 한다.

브라우저와 CloudFront 사이에서 TLS를 처리하고 CloudFront에서 EC2까지는 평문 HTTP를 사용한다. EC2 보안 그룹의 TCP 8080 소스를 CloudFront origin-facing 관리형 접두사 목록으로 제한한다. Compose가 EC2의 8080을 컨테이너의 8080에 연결한다.

## 모니터링

같은 Compose의 Alloy가 Actuator 지표를 5초마다, 앱 헬스와 호스트·Alloy 지표를 10초마다 수집한다. Docker에서 공용 realtime 컨테이너의 stdout·stderr를 읽는다. 지표와 로그는 기존 저장소 변수 `MONITORING_BIND_ADDRESS`로 지정된 모니터링 EC2의 사설 주소 `:8080`으로 보낸다. 모니터링 EC2 보안 그룹의 TCP 8080 인바운드에 realtime EC2 보안 그룹을 허용한다. Actuator 관리 포트 `8081`과 Alloy 관리 포트 `12345`는 realtime EC2의 loopback에만 열려 있다.

Grafana의 **Jarihana → 자리하나 · 아지트 실시간**에서 개발·운영의 방과 접속자 지표, 입장 결과, DB 풀, 공용 서버 자원과 로그를 확인한다. 로그와 호스트 지표는 공용 컨테이너·EC2 기준이다. 대시보드는 기존 Monitoring Deploy가 `develop`의 변경을 배포할 때 등록한다.

배포 후 EC2에서 `curl -fsS http://127.0.0.1:12345/-/ready`로 Alloy를 확인한다. Grafana에서는 Prometheus의 `up{job="jarihana-realtime"}`, `probe_success{job="jarihana-realtime-health"}`가 모두 1인지 확인하고 Loki에서 `{job="jarihana-realtime"}`로 컨테이너 로그를 조회한다. 공용 WebSocket 경로는 브라우저 Origin을 넣어 별도로 확인한다.

### 아지트 방별 현재 접속 현황

Grafana의 기본 조직에서 **아지트 운영 → 자리하나 · 아지트 방별 접속 현황**을 열면 환경과 방 ID별 접속 인원 및 닉네임을 15초마다 조회한다. 방 ID는 모임 주소의 `/groups/{id}`에 해당한다. 예를 들어 크리스마스 아지트는 `prod`와 방 ID `40`으로 찾는다. 접속자가 0명인 방은 표에 표시되지 않는다.

조회는 공용 realtime 서버의 메모리에서 현재 연결을 읽는다. Grafana의 별도 데이터 소스가 Prometheus 즉시 조회 응답 형식을 사용하며, Alloy 수집 설정과 Prometheus 서버 설정은 그대로 사용한다. 닉네임은 기존 Prometheus나 Loki에 전송하지 않는다.

1. realtime EC2의 TCP `8080` 인바운드에 모니터링 EC2 보안 그룹을 추가한다. CloudFront에 조회 경로를 등록하지 않는다.
2. 저장소 변수 `REALTIME_PRESENCE_URL`에 `http://<realtime EC2 사설 주소>:8080/internal/room-presence`를 넣는다. realtime은 기존 저장소 변수 `MONITORING_BIND_ADDRESS`와 요청의 실제 연결 IP가 일치할 때만 응답한다.
3. **Realtime Deploy**, **Monitoring Deploy**를 실행한다. Grafana 기본 조직에 접근할 수 있는 사용자는 대시보드와 데이터 소스를 사용할 수 있다.
4. 아지트에 입장한 뒤 대시보드에 인원과 닉네임이 나타나는지 확인한다. 해당 방에서 나간 뒤 새로 고치면 인원이 줄고, 마지막 참가자가 나가면 행이 사라져야 한다.

## PostgreSQL 연결

`RDS_URL`에 등록된 호스트의 5432 포트로 연결한다. 개발은 `jarihana_dev`, 운영은 `jarihana_prod`를 사용하며 기존 API의 DB 계정으로 접속한다. PostgreSQL이 RDS라면 DB 보안 그룹의 TCP 5432 인바운드 소스를 realtime EC2의 보안 그룹으로 지정하고, EC2에서 DB의 사설 엔드포인트를 쓸 수 있는지 확인한다. 가구·아바타 저장과 스키마 변경은 기존 백엔드가 담당한다.

전용 계정은 기존 입장·도면 조회 권한과 함께 `space_blueprint_geometry`, `space_blueprint_movement`, `space_runtime_migration.version`, `space_furniture_catalog_migration.version`, `space_portable_item_catalog_migration.version`, `space_portable_item_catalog(kind, definition)`, `space_furniture_catalog(kind, definition, placeable, display_order, min_room_version)`, `space_blueprint_runtime(template_key, blueprint_version, spawn, default_room)`을 읽을 수 있어야 한다.

새 realtime 전용 DB 계정에는 `member_avatar.details` 조회 권한을 포함한다. [V63 마이그레이션](../../backend/src/main/resources/db/migration/V63__member_avatar_details.sql)은 `member_avatar.member_id`와 `member_avatar.hair`에 조회 권한이 있는 기존 전용 계정에 이 권한을 부여한다. 아바타가 입장 메시지에 담기는 방식은 [실시간 계약](../../realtime/docs/clubhouse-realtime-contract-v1.md#서버-상태)을 따른다.

DB의 좌석과 상판 칸 수는 `seat_anchor_count`와 `surface_anchor_count` 범위에서 조정할 수 있다. 이 상한은 프론트 모델의 `seatModelAnchors.json`과 `propSurfaceAnchors.json`에 정의된 좌표 수를 기준으로 한다. 수납 용량은 화면 좌표와 별도로 관리한다.

이미 이전 입장 토큰 형식으로 서비스 중이라면 API의 발급 방식과 realtime의 검증 방식이 모두 전환된 뒤 새 토큰으로 접속할 수 있다. 전환 시간을 잡고 기존 환경값을 보관한다. 이전 컨테이너로 돌아갈 경우 해당 API의 토큰 발급 버전도 함께 복원한다.

## 운영 동작

- 이동·좌석·손 물건·진행 작업은 환경별 방의 서버 메모리에 있다. 인스턴스를 재시작하면 개발과 운영의 일시 상태가 초기화되고 사용자는 새 방 세대로 재입장한다.
- 기존 API 배포는 실시간 컨테이너를 재시작하지 않는다. DB 알림 연결이 기본 60초 안에 복구되지 않으면 해당 환경의 접속이 종료된다.
- 저장 배치·권한은 변경 커밋의 PostgreSQL 알림을 받으면 관련 DB 상태를 다시 읽어 적용한다. 구독 연결을 복구하면 먼저 `LISTEN`을 시작하고 마지막으로 저장된 상태를 다시 읽는다.
- realtime은 환경별로 가구와 소품 카탈로그를 함께 갱신해 이미 열린 방의 좌석·소품·생산 상태에 적용한다. 읽기에 실패하면 마지막으로 정상 조회한 규칙으로 열린 방을 유지하고, 복구하면 같은 연결에서 새 규칙을 적용한다. 새 배치를 막을 때는 행을 보존하고 `placeable=false`로 바꾼다.
- 오래된 layoutRevision 명령은 거절한다. 최신 배치를 로딩할 때까지 공유 조작을 대기시킨다. 착석·물건·생산 작업 정리는 새 배치 적용과 같은 방 처리 흐름을 사용한다.
- v10 이하 배치를 사용하는 모임은 기존 도면과 가구를 계속 편집할 수 있다. 공동 입장은 모임장이 템플릿 전체 교체로 기본 가구를 새로 배치하고 지원 문서 버전으로 저장한 뒤에 가능하다.
- 큐·연결·방 정원은 상한이 있다. 느린 사용자 때문에 모든 방 상태 처리가 멈추지 않도록 소켓 전송은 별도 실행 흐름에 둔다.
- 예제 메모리·CPU 값은 실행 제한의 시작값이며 수용 인원 근거가 아니다. 실제 장면과 동시 방 수를 정해 지연·CPU·메모리·네트워크를 측정해야 한다.

## 같은 컴퓨터에서 발표 스크린 실행하기

로컬에서는 브라우저, Spring realtime, LiveKit을 같은 컴퓨터에서 실행한다. 프론트는 `http://localhost:5173`, 기존 백엔드 API는 `localhost:8080`, 아지트 WebSocket과 LiveKit 웹훅은 Spring realtime의 `127.0.0.1:8090`을 사용한다. LiveKit은 브라우저의 접속과 미디어 연결 협상을 TCP 7880에서 받고, 영상을 UDP 7882로 전달한다.

**준비**

- JDK 21, Node 24와 네이티브 `livekit-server`를 준비한다. 로컬 설정은 LiveKit 1.13.10에서 확인했다. [LiveKit 설치](https://docs.livekit.io/transport/self-hosting/local/)
- 기존 [백엔드 로컬 실행 절차](../../backend/README.md)를 따라 실제로 로그인할 수 있는 백엔드를 실행한다. 백엔드의 `REALTIME_WEBSOCKET_URL`을 `ws://localhost:8090/ws/realtime`으로 설정한다. 로컬 PostgreSQL에는 현재 브랜치의 백엔드 Flyway 마이그레이션을 모두 적용한다.
- Spring realtime을 실행할 셸에 기존 개발·운영 슬롯의 **서로 다른 로컬 테스트 DB와 입장 키**를 설정한다. 두 슬롯 모두 이 컴퓨터의 테스트용 자격 증명을 사용한다. `DEV` 슬롯은 로컬 백엔드가 쓰는 DB와 키에 맞춘다. 두 슬롯의 변수 목록은 [realtime 설정](../../realtime/README.md#설정)에 있다. 입장 키는 저장소의 [키 생성 도구](derive-token-key.mjs)에 각 로컬 API의 `ACCESS_TOKEN_SECRET`을 표준 입력으로 전달해 생성한다.
- 같은 모임의 구성원 계정 두 개와, 발표용 프로젝션 스크린(`projectScreen`)이 배치된 아지트를 준비한다.

**서버 실행**

저장소 루트에서 아래 블록을 한 번 실행한다. 한 셸에서 임의 시크릿을 생성해 두 프로세스가 같은 값으로 서명·검증하게 한다. LiveKit은 [로컬 설정 파일](livekit-local.yaml)에 따라 Spring으로 게시·종료 웹훅을 보낸다.

```sh
(
  set -e
  export LIVEKIT_URL=ws://127.0.0.1:7880
  export LIVEKIT_API_KEY=devkey
  export LIVEKIT_API_SECRET="$(openssl rand -hex 32)"
  export LIVEKIT_KEYS="${LIVEKIT_API_KEY}: ${LIVEKIT_API_SECRET}"
  livekit-server --config infra/realtime/livekit-local.yaml &
  media_pid=$!
  trap 'kill "$media_pid" 2>/dev/null || true' EXIT

  cd realtime
  PORT=8090 REALTIME_ENABLED=true ./gradlew bootRun
)
```

다른 터미널의 `frontend/`에서 `npm ci`, `npm run dev`를 실행한다. 서로 다른 브라우저 프로필로 A와 B가 같은 아지트에 입장한다. A가 스크린의 **화면 공유** 버튼을 누르고 탭 하나를 고른다. B의 3D 스크린에 그 탭이 자동으로 나타난다. A가 공유를 시작한 다음 B가 입장해도 같은 화면이 보인다. A가 브라우저에서 공유를 끝낸 뒤 B가 새 발표를 시작할 수 있는지 확인한다.

발표 스크린에서 화면 공유나 유튜브 같이보기를 시작한다. 화면 공유는 브라우저에 화면 소리도 요청한다. 탭을 선택할 때 탭 오디오 공유를 켜야 실제 오디오 트랙이 송출된다. 화질·프레임·소리 선택을 표시하려면 프런트엔드 실행에 `APP_SCREEN_SHARE_SETTINGS_ENABLED=true`를 지정한다. 로컬에서 오디오 송출 권한을 끄려면 Spring realtime 실행에 `LIVEKIT_SCREEN_SHARE_AUDIO_ENABLED=false`를 지정한다.

2026-12-07에 PostgreSQL 17, Spring API·realtime, LiveKit 1.13.10을 띄우고 Chromium의 두 계정으로 자동 시청을 검증했다. A가 빨간 탭을 공유한 뒤 입장한 B에게서 빨간 영상 프레임을 읽었다. 이어서 B가 파란 탭을 공유하자 방에 있던 A에게 파란 영상 프레임이 도착했다. 두 시청자 모두 스크린을 조작하지 않았고, 각 발표를 끝내자 수신 영상도 정리됐다.

로컬 설정은 `127.0.0.1`을 미디어 후보로 사용한다. LiveKit 1.13.10에서 TCP 7880과 UDP 7882는 루프백에 바인딩하고, ICE/TCP 대체 리스너는 모든 인터페이스의 7881에 바인딩한다. 기업망·VPN 등 외부 네트워크의 TURN/TLS 경유는 도메인과 인증서가 있는 환경에서 따로 검증한다.

### 근거리 대화 검증

프론트엔드 의존성과 Playwright Chromium, LiveKit 1.13.10을 준비한다. 저장소 루트에서 실행한다.
실행 파일은 `PATH` 또는 `LIVEKIT_SERVER`로 지정한다.

```sh
node infra/realtime/verify-nearby-media.mjs
```

[검증 스크립트](verify-nearby-media.mjs)는 로컬 LiveKit(28370, 28372)과 가상 장치를 사용한다.
Spring의 명단과 위치 입력은 대역으로 제공하고 세 브라우저 모두 실제 프론트 통화 제어기를 실행한다.

1. B와 C 모두 A의 트랙을 요청한다. A 쪽에서 처음 가까워진 B에게만 두 트랙이 도착하는지 확인한다.
2. A가 에코 제거를 껐다 켤 때 같은 마이크 트랙의 실제 설정만 바뀌고 잡음 억제와 자동 음량 조절은 유지되는지 확인한다.
3. 20m와 20.25m 사이에서 위치를 바꿔 C가 처음 수신하고 B가 멈췄다가 20m에서 복귀하는지 확인한다.
   거리 밖에서는 두 트랙의 수신을 끈다. 영상은 분리하고 음소거한 오디오 요소 하나만 일시 정지 상태로 남긴다.
   이탈 후 1.8초를 기다리고 0.6초간 오디오·비디오 수신 바이트 증가를 검사한다.
4. 명단 갱신을 멈추면 A의 허용 목록이 비워지고 B의 트랙도 분리돼야 한다. 갱신 복구 뒤 B의 재생,
   C의 새 세션에 대한 최초 접근 제한, 방 재접속과 추가 구독 요청이 없는지 확인한다.

실제 아지트에서는 위 로컬 Spring 실행 전에 `export LIVEKIT_NEARBY_MEDIA_ENABLED=true`를 설정한다.
세 계정으로 같은 아지트에 들어가 한 명이 웹캠과 마이크를 켠다. 나머지 두 명이 번갈아 20m 이내로 접근하고
20m를 넘어 멀어지며 영상과 목소리가 사라지고 기존 발표 화면은 그대로인지 확인한다.

**배포와 중지** · 공용 EC2에서는 기존 `REALTIME_LIVEKIT_ENABLED=true` 설정이 필요하다.
`LIVEKIT_NEARBY_MEDIA_ENABLED`는 기본 `false`이며 개발과 운영에 함께 적용된다. 켜기 전에
[최초 접근 후 수신 권한이 남는 범위](../../frontend/docs/adr/0006-nearby-media-subscriptions.md)를 확인한다.
대화만 중지할 때는 이 변수를 `false`로 되돌리고 realtime을 재배포한다. 화면 공유용 LiveKit 설정은 유지한다.
컨테이너 교체 시 기존 연결이 끊길 수 있다. 재입장 후 통화 버튼이 사라지고 이동과 화면 공유는 작동하는지 확인한다.

### 두 브라우저로 발표와 시청 자동 검증

같은 모임의 테스트 계정 A와 B로 각각 로컬 프런트엔드에 로그인한 뒤 각 계정의 Playwright `storageState` JSON을 저장소 밖에 준비한다. 두 계정 모두 입장 직후 이동 없이 정면의 `projectScreen`에 E 키를 쓸 수 있도록 테스트 방에 스크린을 배치한다. 검증에 사용하는 그룹 URL의 호스트와 포트는 로그인 때 사용한 주소와 일치해야 한다.

위 서버와 프런트엔드를 실행하고, `frontend/`에서 `npx playwright install chromium`으로 검증 브라우저를 준비한다. 아래 명령은 저장소 루트에서 실행한다.

```sh
SCREEN_SHARE_GROUP_URL=http://localhost:5173/groups/10 \
SCREEN_SHARE_STATE_A=/absolute/path/to/member-a.json \
SCREEN_SHARE_STATE_B=/absolute/path/to/member-b.json \
node infra/realtime/verify-screen-share.mjs
```

A가 **놀러가기**로 입장해 스크린의 **화면 공유** 버튼을 누르면 Chromium이 붉은색 테스트 탭을 공유한다. realtime이 송출 시작(`LIVE`)을 알린 뒤 B가 **놀러가기**로 입장한다. B의 브라우저에서 발표자 색과 재생된 프레임 3개 이상을 확인한다. A가 스크린의 **발표 종료**를 누르면 B가 푸른색 테스트 탭을 공유하고, 같은 방에 남은 A의 브라우저에서도 같은 검사를 수행한다. 양쪽 모두 시청 조작 없이 실제 LiveKit으로 영상을 받는지, 발표 종료 후 영상 연결이 정리되는지 확인한다.

설정 화면을 켠 프런트엔드에서는 검증 스크립트에 `SCREEN_SHARE_TEST_SETTINGS=true`를 추가하면 A는 별도 설정 버튼을 열어 본 뒤 기본 화면 공유로 발표한다. B는 F로 설정을 열고 1080p와 60fps를 고른 뒤 발표한다.

## 확인할 시나리오

[로컬 통합 검증](../../realtime/README.md#로컬-통합-검증)에서 PostgreSQL과 WebSocket을 함께 테스트한다. 배포 환경에서는 아래 항목을 확인한다.

### 운영 환경 확인

- 배포 환경에서 개발·운영 PostgreSQL의 연결과 조회 권한, 운영 WSS 접속, Grafana의 지표 수집을 확인한다.
- 실제 계정과 서로 다른 기기·네트워크에서 아지트 입장과 프리셋별 동작을 확인하고, 동시 접속과 동시 방 부하에서 수용량을 측정한다.
- 화면 공유를 켠 환경은 [공용 EC2 화면 공유 절차](#공용-ec2에서-화면-공유-켜기)에 따라 외부 네트워크에서 발표·시청과 realtime의 자원 사용량을 확인한다.
- 빈 방을 정리하거나 realtime을 재시작한 뒤 일시 상태가 초기화되고, 저장한 배치와 게시물을 다시 조회할 수 있는지 확인한다.

계약은 [실시간 v1](../../realtime/docs/clubhouse-realtime-contract-v1.md)을 따른다. 선택 이유와 변경 이력은 [공통 아키텍처 문서](../../realtime/docs/clubhouse-realtime-architecture.md), 서버 경계는 [인프라 ADR 0007](../docs/adr/0007-clubhouse-realtime-service.md), 공용 배포·기존 설정 재사용은 [인프라 ADR 0008](../docs/adr/0008-shared-realtime-deployment.md)에 있다. [인프라 ADR 0009](../docs/adr/0009-projector-livekit-direction.md)는 선택 배포할 수 있는 화면 공유의 설계 결정과 운영 검증 범위를 설명한다.

# 아지트 멀티플레이 아키텍처와 결정 이력

초기 작성 2026-11-13 · 근거리 대화 추가 2026-12-15

이 문서는 아지트 멀티플레이를 논의하며 선택한 구조, 선택을 바꾼 이유와 감수하는 비용을 기록한다. 2026-11-11의 초기 프로젝터 계획 이후 요청과 현재 작업 트리의 코드를 대조했다. 초기 제안과 최종 선택이 다른 항목은 아래 변경 이력에 구분했다. 비용과 재검토 조건은 현재 구조에 대한 평가이며, 모두가 처음부터 선택 이유였다는 뜻은 아니다.

M1·M2는 로컬 구현과 검증 기록이 있다. M3 프로젝터 화면 공유에서 Spring realtime은 모임 권한과 점유를 관리하고 LiveKit SFU는 화면 영상을 전달한다. 2026-12-07에 로컬 구현과 기존 realtime EC2의 선택 배포 설정을 추가했다. AWS 미디어 경로 적용과 운영 시청 품질은 확인이 남아 있다. [운영 환경 확인](../../infra/realtime/README.md#운영-환경-확인) · [LiveKit 배포 절차](../../infra/realtime/README.md#공용-ec2에서-화면-공유-켜기)

## 문서 지도

| 문서 | 기록하는 결정 |
| --- | --- |
| [인프라 ADR 0007](../../infra/docs/adr/0007-clubhouse-realtime-service.md) | 독립 Spring 앱, DB 직접 조회, 환경·방 분리, 입장 토큰, 방 메모리 |
| [인프라 ADR 0008](../../infra/docs/adr/0008-shared-realtime-deployment.md) | 공용 컨테이너, CloudFront·8080, 기존 Environment 값 재사용, 배포·복구·모니터링 |
| [인프라 ADR 0009](../../infra/docs/adr/0009-projector-livekit-direction.md) | P2P·TURN 검토 후 LiveKit SFU 선택, 시그널링·영상 경로, 남은 네트워크 결정 |
| [프론트엔드 ADR 0006](../../frontend/docs/adr/0006-nearby-media-subscriptions.md) | 근거리 통화의 거리 판정, 세션별 수신 권한, 구독 유지와 공개 범위 |
| [실시간 서버 ADR 0001](adr/0001-clubhouse-movement-flow-control.md) | 참가자별 이동 발행, 연결별 송신과 수신 확인 |
| [프론트엔드 ADR 0007](../../frontend/docs/adr/0007-clubhouse-movement-interpolation.md) | 이동 시각과 표시 좌표, 보간·예측 범위 |
| [아지트 이동 부하 실험](clubhouse-movement-load.md) | 수신 중단과 1Mbps 제한 비교, 갱신 공백과 위치 지연 |
| [거리 판정 부하 비교](nearby-media-load.md) | 서버·브라우저 CPU와 메모리, 명단과 이동 메시지 전송량 |
| [실시간 v1 계약](clubhouse-realtime-contract-v1.md) | 메시지·상태·오류·카탈로그의 통신 규격 |
| [프론트 런타임](../../frontend/docs/group-space-realtime.md) | 연결·배치 갱신·원격 캐릭터·상호작용 표시 |
| [배포 실행 가이드](../../infra/realtime/README.md) | 실제 변수 이름, 러너·DB·CloudFront 준비와 실행 순서 |

## 현재 HLD

`realtime`은 새 Spring 애플리케이션의 이름이다. DB 이름은 개발 `jarihana_dev`, 운영 `jarihana_prod`다. 개발·운영 API는 각자의 DB를 사용하고, realtime 컨테이너 하나가 두 DB를 구분해 조회한다.

```mermaid
flowchart LR
    D[개발 브라우저] -->|로그인·입장권·배치 저장| DA[개발 backend]
    P[운영 브라우저] -->|로그인·입장권·배치 저장| PA[운영 backend]
    DA --> DD[(개발 PostgreSQL)]
    PA --> PD[(운영 PostgreSQL)]
    D -->|WSS 443 /ws/realtime| CF[CloudFront]
    P -->|WSS 443 /ws/realtime| CF
    CF -->|HTTP 8080 /ws/realtime| RT[새 EC2 · Spring realtime 컨테이너]
    RT -->|dev 입장권 검증 후 조회| DD
    RT -->|prod 입장권 검증 후 조회| PD
    RT --- DR[메모리 방 dev + 모임 ID]
    RT --- PR[메모리 방 prod + 모임 ID]
    RT -->|지표·컨테이너 로그| A[같은 EC2의 Alloy]
    A --> M[기존 Prometheus · Loki · Grafana]
```

그림의 API 연결은 업무 책임을 나타낸다. 기존 API의 상세 배포 경로는 [인프라 ADR 0005](../../infra/docs/adr/0005-nginx-ec2-blue-green-deployment.md)를 따른다. 새 realtime 배포에는 Nginx가 없으며, 기존 API 인프라의 Nginx를 제거하는 결정은 아니다.

### 패키지와 소유권

```text
backend/                            로그인, 방문 정책, 입장권 발급, 영속 데이터 쓰기
realtime/                           독립 Java 21 / Spring Boot / Gradle 앱
  .../auth/                         입장권 검증
  .../room/domain/                  참여자·좌석·물건 상태와 규칙
  .../room/runtime/                 방 식별, 실행 큐, 접속·갱신 수명
  .../room/persistence/             환경별 PostgreSQL 조회
  .../media/                        LiveKit 토큰 발급, 웹훅 검증, 미디어 방 정리
  .../layout/, interaction/         저장 배치 해석, 상호작용
  .../transport/                    WebSocket 수신·송신·메시지
frontend/src/features/group-space/realtime/
                                    입장권 요청, 연결, 상태 저장, 보간
frontend/src/pages/space/            장면·입력·가구·아바타 표시
realtime/docs/clubhouse-realtime-contract-v1.md
                                    실시간 메시지와 동작 규격
infra/realtime/                     Docker Compose, Alloy, 검증 도구
.github/workflows/realtime-deploy.yml
                                    검증, GHCR 발행, 설정 전달, 공용 배포
```

backend가 환경별 PostgreSQL에 도면과 가구·휴대 소품 카탈로그를 발행한다. API는 현재 환경의 두 카탈로그를 편집기와 방문 화면에 전달한다. realtime은 입장 토큰에 해당하는 DB에서 같은 카탈로그를 읽는다. 가구별 상판과 좌석의 모델 기준 위치는 프론트에서 계산한다.

| 데이터 | 기준을 정하는 곳 | 저장 수명 |
| --- | --- | --- |
| 회원, 모임, 방문 권한, 가구 배치, 개인 아바타 외형 | 기존 backend와 환경별 PostgreSQL | DB에 저장 |
| 현재 위치·방향·동작, 좌석 점유, 손에 든 쿠키·컵, 선반 물건, 던지기·제조 상태 | realtime의 해당 방 | 방 메모리. 빈 방 정리·재시작 때 초기화 |
| 미저장 가구 편집 초안, 카메라, 관절 애니메이션·보간 | 브라우저 | 브라우저 상태 |
| 화면 공유별 발표자와 시청 권한 | realtime의 해당 방. 공용 프로젝터 점유 또는 발표자의 좌석 점유와 모임 역할 검사 | 방 메모리. 준비 기한 60초, 발표 종료 시 해제 |
| 화면 영상 트랙과 미디어 시그널링 | LiveKit SFU. 모임원·모임장이 게시하고 같은 방의 다른 입장자 브라우저는 자동 구독 | 공유마다 별도 LiveKit 방을 사용하고 종료 시 닫음 |
| 통화 세션과 송출 여부 | realtime의 `RoomNearbyMedia`가 로그인한 게스트·모임원·모임장의 세션과 장치별 트랙 ID를 관리 | 연결 교체·퇴장·권한 상실 시 제거 |
| 통화 수신 권한과 재생 | 송신 브라우저가 최초 근접 세션을 허용하고, 수신 브라우저가 거리별 전송과 음량을 제어 | 환경·아지트·방 세대별 LiveKit 대화방 하나, 거리 이탈 시 구독 유지 |

여기서 손 물건과 착석 상태를 “저장한다”는 말은 늦게 입장한 사용자에게도 방 스냅샷으로 전달한다는 뜻이다. 이 일시 상태를 DB에 영구 보관하지는 않는다. 가구 편집과 아바타 저장은 기존 API의 DB 쓰기가 계속 필요하다.

## 기능 범위와 사용자에게 보이는 규칙

### 근거리 대화

기존 화면 공유의 LiveKit 서버, 토큰 서명, 웹훅 검증과 방 정리 코드를 재사용한다. 화면 공유는 가구별로
발표자와 시청자를 구분한다. 대화는 양방향이므로 아지트의 같은 방 세대에 속한 사용자가 대화방 하나에
각자 한 번 접속한다. 게스트의 카메라·마이크 송출을 허용해도 기존 화면 발표 권한은 바뀌지 않는다.

```mermaid
sequenceDiagram
    participant A as 송신 브라우저 A
    participant R as Spring realtime
    participant L as LiveKit
    participant B as 수신 브라우저 B
    A->>R: JOIN_NEARBY_MEDIA
    R-->>A: 세션 ID와 접속 토큰
    A->>L: 접속 후 기본 수신 권한 차단, 장치 발행
    L-->>R: 서명된 트랙 발행 이벤트
    R-->>B: NEARBY_MEDIA (A 송출 중)
    B->>B: 기존 위치로 A의 근접 여부 계산
    B->>R: 처음 접근하면 JOIN_NEARBY_MEDIA
    R-->>B: B 전용 세션 ID와 접속 토큰
    B->>L: 자동 구독 없이 접속
    R-->>A: 명단에 B 세션 추가
    A->>L: A가 가까이 있는 B 세션 허용
    B->>L: 카메라와 마이크를 트랙별로 구독
    L-->>B: 영상과 음성
    B->>L: 이탈 시 setEnabled(false)
    B->>L: 재접근 시 setEnabled(true)
```

그림은 한 방향의 예다. A와 B는 각각 위치를 판정한다. B가 먼저 구독을 요청해도 A가 허용해야 수신한다.
이동 중에는 기존 `MOVEMENT_FRAME`을 재사용한다. 서버는 방의 모든 쌍을 비교하지 않는다.
[RoomNearbyMedia](../src/main/java/com/project/jarihana/realtime/room/runtime/RoomNearbyMedia.java)는
두 장치 중 하나라도 발행 중이면 `publishing=true`를 유지한다. 상태 변화가 없으면 명단 없이 확인 메시지만 보낸다.

**처음 허용한 세션이 멀어져도 송신자는 권한을 회수하지 않는다.** 정상 수신 앱이 전송 중단을 요청하는 방식이다.
이미 허용된 수신 앱이 거리 규칙을 무시하는 경우까지 강제 차단하지 않는다. 세션이 교체되면 이전 허용을
승계하지 않는다. [오류 및 복구 계약](clubhouse-realtime-contract-v1.md#가까운-아바타의-카메라와-마이크) ·
[구독 정책별 측정](../../frontend/docs/nearby-media-measurements.md) · [초기 검토 기록](clubhouse-avatar-camera-plan.md)

### M1과 M2를 함께 개발한 이유

초기 M1의 입퇴장·이동·방향·점프·인사·원격 표시만으로는 이미 앉아 있거나 쿠키를 든 사람을 늦은 입장자에게 제대로 보여 줄 수 없었다. 착석과 보유 물건도 입장 스냅샷에 필요하다는 요청에 따라 M1·M2를 함께 개발했다. 대신 첫 구현에서 좌석 경쟁, 물건 소유권, 배치 변경, 재접속을 함께 다뤄야 했다.

입장 스냅샷에는 참여자, 소품·가구 상태와 현재 화면 공유 상태가 들어간다. 발표 도중 들어온 브라우저는 이 스냅샷에서 송출 중인 공유를 찾고, 먼저 들어온 브라우저는 방 상태 알림에서 송출 시작을 확인한다. 두 경우 모두 같은 아지트에 입장한 게스트와 모임원은 발표자 본인을 제외하고 WebSocket으로 자동 시청 권한을 요청한다. 브라우저는 받은 접속 정보로 LiveKit에 연결해 해당 가구에 영상을 표시한다. 같은 방에서 한 좌석이나 물건을 둘이 동시에 차지할 수 없게 서버가 명령을 순서대로 판정한다. 이동은 클라이언트가 제안하고 서버가 속도·범위·배치 조건을 검사한다. 원격 위치는 보간하고, 공유 상호작용은 서버 결과를 적용한다. 경쟁 게임 수준의 연속 물리 시뮬레이션은 현재 범위에 없다.

### 도면 발행과 모임별 배치

```mermaid
flowchart LR
    DEFAULT["템플릿별 기본판<br/>space_blueprint_default"] -->|새 모임 또는 전체 교체| GROUP["모임별 도면 참조와 가구<br/>group_space"]
    GROUP -->|테마와 버전으로 조회| PLAN["불변 도면<br/>space_blueprint"]
    GROUP --> API["환경별 API"]
    PLAN --> API
    API -->|도면과 가구 배치| BROWSER["브라우저 · 렌더링과 편집"]
    GROUP --> RT["공용 realtime · 이동과 충돌 판정"]
    PLAN --> RT
    CATALOG["환경별 가구 규격<br/>space_furniture_catalog"] --> RT
    CATALOG --> API
    INITIAL["도면별 시작 위치·기본 방<br/>space_blueprint_runtime"] --> RT
    INITIAL --> API
```

| 데이터 | 버전이 바뀌는 시점 |
| --- | --- |
| `space_blueprint(template_key, blueprint_version)` | 벽·계단·층고를 수정하면 새 행을 발행한다. `geometry_schema_version`은 JSON 형식을 식별한다. |
| `space_blueprint_default` | 새 모임 또는 사용자가 직접 선택한 템플릿 교체에 적용할 발행본을 지정한다. |
| `group_space` | 가구 저장은 기존 도면 참조를 유지하고 `revision`을 증가시킨다. `room_json.version`은 기존 저장 문서 형식이다. |
| `space_furniture_catalog` | 기존 종류의 물리 규격을 보존한다. `definition.interaction`을 바꾸면 API의 새 조회와 realtime의 환경별 갱신에 반영된다. 신규 배치 중단은 `placeable=false`로 표시한다. |
| `space_blueprint_runtime` | 도면 버전별 시작 위치와 초기 방 문서를 발행한다. 미저장 방문은 단층 라운지 11판을 읽고 revision 0을 유지한다. |
| `space_runtime_migration` | 도면별 시작 위치와 초기 방 데이터의 준비를 표시한다. |
| `space_furniture_catalog_migration` | 가구 상호작용 규칙 데이터의 준비를 표시한다. |
| `space_portable_item_catalog` | 휴대·투척·소비·빈 용기 규칙을 저장한다. 가구의 수납·생산 종류와 빈 용기는 존재하는 소품을 참조한다. |
| `space_portable_item_catalog_migration` | 휴대 소품 규칙 데이터의 준비를 표시한다. |

새 도면은 `geometry.facilityWalk`에 보행 가능한 시설을 정의할 수 있다. `walkSurface.shape = "roundFront"`는 뒤쪽 직사각형과 앞쪽 반타원을 잇는다. 월드 좌표(m)인 `x`는 중심선, `minZ`와 `arcStartZ`는 뒤쪽 끝과 반타원의 시작이다. `halfWidth`, `radiusZ`, `height`는 각각 반폭, 앞쪽 반지름, 바닥에서의 높이다. 같은 시설의 `obstacle`에 중심 `x, z`와 `width, depth`를 지정하면 그 부분만 통행을 막는다. `walkSurface`가 없는 시설은 기존 사각형 전체를 막는다. API와 realtime은 같은 `space_blueprint_geometry` 뷰로 읽는다. 이미 발행한 도면에 보행 정보를 보충할 때만 `space_blueprint_movement`에 해당 버전의 시설 배열을 한 번 등록한다.

단차를 뛰어오르거나 걸어 내려갈 수 있는 가구는 `space_furniture_catalog.definition`에 보행면 높이 `walkableHeight`와 넘을 수 있는 최대 단차 `interaction.maxStepHeight`(m)를 설정한다. 생략하면 기본 보행 단차만 허용한다.

공용 realtime의 후보 서버는 교체 전에 두 DB에서 완료 표시와 필요한 도면·카탈로그를 조회한다. 모임은 저장된 도면 참조를 유지하고 새 기본 도면은 이후에 선택하는 모임에 적용된다.

새 도면은 지원하는 테마와 형식 안에서 발행한다. 예를 들어 다음 SQL은 검수한 JSON을 psql 변수 `geometry`, `spawn`, `default_room`으로 받아 기본 아지트 13판을 등록한다. 개발에서 기존 가구 배치·계단 보행·착석을 확인한 뒤 대상 환경에 같은 내용을 등록한다.

```sql
BEGIN;
INSERT INTO space_blueprint (template_key, blueprint_version, geometry_schema_version, geometry)
VALUES ('lounge', 13, 1, :'geometry'::jsonb);
INSERT INTO space_blueprint_runtime (template_key, blueprint_version, spawn, default_room)
VALUES ('lounge', 13, :'spawn'::jsonb, :'default_room'::jsonb);
COMMIT;
```

신규 선택을 활성화하기 전에 대상 환경에서 API·편집기·realtime이 새 발행본을 읽는지 확인한다. 다음 변경은 현재 12판을 쓰는 모임의 FK를 유지한다.

```sql
UPDATE space_blueprint_default SET blueprint_version = 13
WHERE template_key = 'lounge' AND blueprint_version = 12;
```

기본값을 12로 되돌리면 이후 신규 선택부터 적용된다. 이미 13을 선택한 모임은 13을 계속 사용한다. DB 전용 버전을 실제 모임에 배정한 뒤에는 DB 도면을 지원하는 앱 버전까지 롤백할 수 있다. 새 종류의 가구·상호작용이나 새 도면 형식은 먼저 클라이언트와 서버에 구현해야 한다.

### 가구를 옮겼을 때 누가 갱신하는가

1. 편집한 브라우저가 기존 backend에 배치를 저장한다. backend가 DB에 기록한다.
2. realtime이 활성 방의 배치를 주기적으로 조회한다. 현재 배치 조회 간격은 10초다. DB 저장 성공이 모든 접속자에게 즉시 반영됐다는 뜻은 아니다.
3. realtime이 새 `layoutRevision`을 적용하면서 좌석·소품·진행 작업을 함께 정리하고 방 상태를 전송한다.
4. 브라우저가 revision 차이를 감지해 기존 API에서 저장 배치를 다시 읽는다. 새 배치가 준비될 때까지 공유 조작을 대기시킨다. 편집 중인 초안은 보존한다.

갱신은 앉기 거절을 받아야만 시작되는 동작이 아니다. 정상적인 배치 갱신으로도 시작한다. 명령의 배치 버전이 서버와 다르면 `LAYOUT_MISMATCH`로 거절하고 최신 상태로 재동기화한다. 단, **DB 저장 직후부터 realtime이 새 배치를 읽기 전까지는 이전 배치가 서버의 현재 기준**이다. 이 구간까지 거절을 보장하려면 저장 이벤트 전달 등 별도 설계가 필요하다.

| 상황 | 현재 처리 | 선택에 따른 비용 |
| --- | --- | --- |
| 이전 화면에서 누른 앉기가 이미 갱신된 서버에 도착 | 오래된 revision 명령 거절, 새 배치 적용 후 다시 조작 | 사용자가 한 번 더 눌러야 할 수 있음 |
| 앉아 있는 가구의 위치·회전·크기 변경 또는 삭제 | 서 있는 상태로 바꾸고 안전 위치로 보정 | 가구에 앉은 채 함께 이동하는 경험은 제공하지 않음 |
| 같은 종류의 가구와 표면 슬롯이 유지된 채 이동·회전·크기 변경 | 놓인 소품을 새 표면 좌표로 이동 | 카탈로그의 표면 정의가 정확해야 함 |
| 소품을 올린 가구·슬롯이 사라짐 | 소품을 안전한 바닥 위치로 이동 | 원래 부착 관계는 해제됨 |
| 물건을 꺼낸 원본 가구가 삭제됨 | 이미 손에 든 물건은 유지 | 가구 수명과 꺼낸 물건 수명을 구분함 |
| 제조 중인 기계 이동·삭제 | 작업을 취소하고 컵은 보존 | 진행 시간은 이어받지 않음 |

“예전 위치에서 누른 앉기도 허용하자”는 중간 논의 뒤에 “거절하도록 하자”는 요청이 있어 최종 정책은 거절로 정했다. 앉아 있는 사람을 가구와 함께 이동시키는 정책은 채택하지 않았다. 구현 근거는 [배치 조정](../src/main/java/com/project/jarihana/realtime/room/domain/LayoutReconciliation.java)과 [실시간 v1 계약](clubhouse-realtime-contract-v1.md)에 있다.

### 개인 아바타와 동작

각자의 DB에 저장된 아바타 외형을 입장 상태에 포함하고 내 캐릭터·원격 캐릭터에 같은 관절 구조와 부품을 사용한다. 외형과 걷기·달리기·점프·인사·착석 동작을 분리했으므로 현재 아바타 부품은 같은 동작을 재사용한다. 관절 구조가 다른 외부 모델까지 자동 호환한다는 뜻은 아니다. 저장 외형이 없으면 기본 캐릭터를 쓴다.

가구 크기를 바꿔도 앉은 캐릭터가 파묻히지 않도록 좌석의 높이·폭·깊이에 맞춰 표시 자세를 보정한다. 필요한 경우 착석 중 아바타 표시 크기도 줄인다. 서버의 좌석 판정과 화면의 자세 보정은 각각 관리하며, 임의의 모든 에셋이 검증됐다는 의미는 아니다. 컵은 고정된 월드 좌표 대신 손 위치를 따라가게 하고, 내 화면과 상대 화면이 같은 컵 들기 동작을 사용한다.

실내 조명은 개인 아바타 재질에도 적용한다. 밤의 실내 보조광과 조명 스위치를 함께 반영하되 관절 애니메이션용 셰이더 처리를 유지한다. 외형·재질·가구를 추가할 때는 단위 검증 외에 내 화면과 상대 화면의 착석·손 물건·야간 표시 확인이 필요하다. 관련 구현은 [아바타 구성](../../frontend/src/pages/space/clubhouseAvatar.js), [착석 보정](../../frontend/src/pages/space/seatedAvatar.js), [컵 동작](../../frontend/src/pages/space/cupLift.js), [방 조명](../../frontend/src/pages/space/roomLighting.js)이다.

### 재접속과 이동 거절

끊어진 연결은 새 입장권으로 재접속하고 서버 스냅샷을 적용한다. 결과를 받지 못한 명령은 자동 재생하지 않는다. 예를 들어 컵 소비가 처리됐는지 모르는 상태에서 같은 명령을 재생하면 이중 소비가 될 수 있기 때문이다. 그 대신 사용자가 최신 상태를 보고 다시 조작한다.

명시적 퇴장은 좌석·손 물건을 즉시 정리하고 비정상 끊김에는 재접속 유예를 둔다. 같은 사용자가 새로 접속하면 이전 연결을 교체한다. 따라서 같은 로그인 세션의 탭 두 개를 두 사람으로 취급하지 않는다.

`INVALID_MOVEMENT`는 서버의 이동 검증 거절이다. 연결된 상태에서 이 오류나 `LAYOUT_MISMATCH`를 받으면 연결을 유지하고 뒤따르는 스냅샷으로 위치·배치를 보정한다. 오류를 받자마자 소켓을 닫아 복구 스냅샷을 놓치던 동작을 수정했다. 이 처리는 잘못된 이동을 허용하는 변경이 아니며, 사용자가 겪은 모든 간헐적 거절의 원인을 규명했다는 뜻도 아니다. [연결 복구 구현](../../frontend/src/features/group-space/realtime/connection.js)

로컬의 서로 다른 프론트 포트는 두 사용자 화면을 확인하기 위한 테스트 구성이다. 실제 서비스가 사용자마다 별도 프론트 서버를 요구하지 않는다. HTTP 계정 응답을 대체한 로컬 fixture 검증과 실제 두 계정의 로그인·운영 WSS 검증은 구분한다.

## 논의 중 바뀐 선택

| 처음 검토한 안·질문 | 최종 선택과 이유 | 자세한 기록 |
| --- | --- | --- |
| 모노레포에서 어디에 서버를 둘 것인가 | 루트 `realtime/` 독립 앱. 저장소는 유지하고 API와 실행 수명을 분리 | 인프라 ADR 0007 |
| M1 이동 기능을 먼저 끝내고 M2를 할 것인가 | 착석·보유 물건을 처음부터 공유하도록 M1·M2 동시 개발 | 이 문서의 기능 범위 |
| 내부 API를 호출해야 하는가, DB를 직접 읽을 수 있는가 | 사용자 요청에 따라 DB 직접 조회. 쓰기·마이그레이션은 backend에 유지 | 인프라 ADR 0007 |
| 개발·운영 서버와 URL을 따로 둘 것인가 | 한 컨테이너·URL을 사용하고 검증된 `iss`로 DB와 방을 분리 | 인프라 ADR 0007 |
| 별도 공개키·개인키를 등록해야 하는가 | 기존 JWT 시크릿에서 입장 전용 키 유도. 별도 키 쌍 등록 제거 | 인프라 ADR 0007 |
| `realtime-dev`, Repository secrets 복사, `dev.KEY` 접근 | 기존 dev/prod Environment 준비 잡 두 개가 값을 읽고 마지막 잡에서 공용 배포 | 인프라 ADR 0008 |
| 배포 스크립트 파일이 GHCR 때문에 필수인가 | `deploy.sh` 없이 workflow에 배포·헬스체크·롤백 포함 | 인프라 ADR 0008 |
| Nginx와 EC2 80을 둘 것인가 | CloudFront를 사용하므로 새 프록시 없이 원본·Spring 모두 8080 | 인프라 ADR 0008 |
| `multi-server`, `space`, `realtime` 중 무엇을 쓸 것인가 | 서버·패키지·러너는 realtime, WebSocket은 `/ws/realtime`으로 통일 | 인프라 ADR 0008 |
| develop 반영에도 공용 서버를 재시작할 것인가 | 서버·운영 입력 변경 시 공용 재배포. 화면만 바뀌면 계약 검사 | 인프라 ADR 0008 |
| 별도 실시간 모니터링 서버를 둘 것인가 | 새 EC2의 Alloy에서 기존 Prometheus·Loki·Grafana로 전송 | 인프라 ADR 0008 |
| 화면 공유를 P2P·coturn으로 구현할 것인가 | 11월 13일에 LiveKit SFU를 선택하고 M1·M2 배포를 위해 M3를 보류했다. 12월 7일 로컬에서 SFU 게시·구독을 구현했다. | 인프라 ADR 0009 |
| 영상도 CloudFront URL prefix로 보낼 것인가 | 기존 `jarihana.com` CloudFront가 `/rtc`와 `/rtc/*` 시그널링을 EC2 TCP 80으로 전달하고, WebRTC 미디어는 브라우저가 realtime EC2 TCP 443에 직접 연결 | 인프라 ADR 0009 |

이 표의 인프라 ADR 번호는 위 문서 지도의 링크를 따른다. 기존 `/api/groups/{groupId}/space/...`는 아지트 업무 API 이름이므로 그대로 둔다. `space`라는 도메인 용어까지 저장소 전체에서 치환한 것은 아니다.

## 아직 확인하거나 다시 결정할 항목

- 공용 배포의 운영 검증: 실제 두 환경의 토큰·DB·동일 모임 ID 격리, CloudFront WebSocket, 재접속, Alloy 수집은 원격 실행 결과가 필요하다. EC2와 CloudFront가 준비됐다는 보고만으로 완료로 표시하지 않는다.
- 배포 조건: 현재 workflow는 경로 필터가 있다. 모든 develop 머지가 배포되는 것은 아니며 `frontend/src/features/group-space/realtime/**`만 바뀐 경우도 현재 필터에 없다. 필터 범위의 의도와 보완 여부를 별도로 확인한다.
- 첫 배포 순서: 두 DB에 아바타·아지트 마이그레이션이 먼저 적용돼야 한다. API와 realtime workflow는 서로의 완료를 기다리지 않는다. 실패 시 두 DB 상태를 확인하고 전체 잡을 다시 실행한다.
- 확장·가용성: 한 EC2·프로세스의 한계와 재시작 초기화를 수용했다. 설정의 인원·CPU·메모리 상한은 검증된 수용량이 아니다. 실제 동시 방·사용자 수를 정해 측정하고 필요하면 환경별 서버와 방 소유권 분산을 결정한다.
- AWS 미디어 도메인과 네트워크 설정을 적용한 뒤 외부망에서 연결 품질, 공용 EC2의 자원 사용량과 동시 시청 수용량을 측정해야 한다. UDP와 TCP로도 연결할 수 없는 사용자 네트워크를 지원하려면 TURN을 검토해야 한다. 로컬에서 구현한 60초 입장 토큰과 준비 제한, 중단·정리 조건은 [실시간 계약](clubhouse-realtime-contract-v1.md#프로젝터와-좌석-화면-공유)을 따른다.

운영·부하 검증은 [운영 환경 확인 절차](../../infra/realtime/README.md#운영-환경-확인)를 따른다. 실행 결과는 해당 PR이나 배포 기록에 남긴다.

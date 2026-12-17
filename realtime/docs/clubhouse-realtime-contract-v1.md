# 아지트 실시간 계약 v1

기존 API·DB는 접근 권한과 저장 배치의 원본이고 realtime은 방의 일시 상태를 소유한다. 프로젝터 화면 공유는 같은 WebSocket에서 제어하고 LiveKit으로 영상을 전달한다. 현재 로컬 구현 범위와 운영 배치 결정은 [인프라 ADR 0009](../../infra/docs/adr/0009-projector-livekit-direction.md)에 기록한다.

## 인증과 API

- 기존 API: `POST /api/groups/{groupId}/space/join-token`. 기존 로그인/CSRF 정책 사용. 일반 응답 envelope의 data는 `{token,websocketUrl,expiresAt}`. expiresAt은 Unix epoch milliseconds.
- 클라이언트는 응답의 `websocketUrl`로 연결한다. realtime의 WebSocket 경로는 `/ws/realtime`이다.
- 브라우저의 혼자 둘러보기, 독립 스튜디오, 랜딩과 공동 입장은 현재 환경의 `GET /api/group-spaces/furniture-catalog`에서 가구와 소품 규칙을 받는다.
- JWT HS256의 `iss`는 개발 `jarihana-api-dev`, 운영 `jarihana-api-prod`다. 공통 필드는 `aud=jarihana-realtime`, `sub=memberId`, `roomId=groupId`, `jti`, `iat/exp`(seconds)다. 입장 수명은 60초다.
- realtime은 발급자와 환경별 입장 키로 서명을 함께 검증한 뒤 해당 환경의 PostgreSQL에서 회원, 모임, 역할, 저장 배치를 읽는다. 각 환경의 기존 API가 배치 저장과 스키마 변경을 담당한다.
- 서버는 발급 환경과 `roomId`를 묶어서 방을 구분한다. 같은 모임이나 회원 ID도 환경이 다르면 별도 상태를 갖는다. WebSocket 경로와 메시지의 `roomId` 형식은 공통이다.
- 저장된 방이 없으면 해당 환경 DB의 단층 도면 `lounge:11`에 발행한 기본 방과 시작 위치를 사용한다. 입장만으로 `group_space` 행을 만들거나 revision을 올리지 않는다.
- 저장 문서는 v11과 기본 아지트 v12를 지원한다. 도면 발행 버전은 저장 문서 형식과 독립적이다. v10 이하 문서로 공동 입장하면 `LAYOUT_UPGRADE_REQUIRED`를 반환한다. 기존 가구를 편집하고 저장하면 문서 버전을 유지한다. 모임장이 템플릿 전체 교체를 선택하고 저장하면 새 템플릿의 기본 가구가 적용되고 공동 입장이 가능해진다.
- 권한은 입장할 때 확인하고, 회원 탈퇴·모임 상태·모임 역할 변경 시 관련 연결만 다시 확인한다. DB 알림 연결이 끊기면 신규 입장은 재시도 가능한 오류를 반환한다. 기존 연결은 기본 60초 안에 복구되지 않으면 `ACCESS_EXPIRED`로 종료한다. 모임원이 아니어도 기존 방문 정책이 허용하면 GUEST로 입장한다.
- realtime은 저장 배치에서 상호작용에 필요한 가구 정보를 계산하고 배치 revision을 알린다. 클라이언트는 기존 공개 API로 권한에 맞는 배치를 읽는다.

편집기와 저장 API, realtime은 같은 환경의 가구 카탈로그를 사용한다. `placeable=false`인 종류도 기존 방의 충돌과 상호작용에 참여한다. 전용 3D 모델이나 행동을 쓰는 가구는 클라이언트와 서버가 해당 모델과 행동을 지원해야 한다.

## 공통 필드

모든 ID(`roomId`, `memberId`, `selfId`, `itemId`, `assetId`, `shareId`, `roomEpoch`, `connectionGeneration`)는 문자열이다. slot은 0기반 정수. 위치는 `{x,y,z}`, yaw는 radians, 시각은 epoch milliseconds, remaining은 0..1이다.

AUTH_JOIN 이후 클라이언트 메시지는 `{type,roomEpoch,connectionGeneration,layoutRevision,...}`를 갖는다. 서버는 인증된 소켓의 사용자·방을 기준으로 처리하고 수신자가 신원을 바꿀 수 없다.

```json
{"type":"AUTH_JOIN","protocolVersion":1,"token":"<short-lived token>","seatRefs":true,"movementAck":true}
```

`seatRefs`는 선택 항목이다. `true`로 입장한 연결은 좌석을 가구 ID와 슬롯 번호로 받는다. 생략한 연결의 좌석 호환 필드는 아래 서버 상태를 따른다.

```json
{"type":"MOVE","roomEpoch":"...","connectionGeneration":"...","layoutRevision":1,"moveSeq":1,"payload":{"x":-2,"y":0,"z":6.8,"yaw":0,"locomotion":"idle"}}
```

locomotion은 `idle`, `walking`, `running`, `jumping`이다. 브라우저는 이동 충돌과 바닥 높이를 계산한다.
서버는 유한한 좌표와 자세, 연결과 순번, 앉은 상태, 직전 수락 위치와의 수평 변위를 기준으로 이동을 검증한다.
속도 제한은 입장 시 0.75m의 여유로 시작해 서버 시각 기준 초당 9m씩 충전하고, 이동을 수락할 때
사용한 거리를 차감한다. 쌓아둘 수 있는 거리와 MOVE 한 건에서 이동할 수 있는 거리는 모두 최대 3.5m다.
서버는 같은 연결에서 대기 중인 MOVE를 최신 순번으로 합칠 수 있다. COMMAND 등 다른 메시지가 들어오면
그 앞과 뒤의 MOVE를 따로 처리한다.

입장·복구 응답 `ROOM_SNAPSHOT`의 `speedOnlyMovement: true`는 좌표만 보내면 된다는 뜻이다.
이 필드가 없는 서버에 접속한 브라우저는 호환을 위해 기존 `payload.path`를 보낸다.
이 필드를 보내는 서버는 구버전 브라우저가 여전히 보내는 `payload.path`를 무시한다.

```json
{"type":"COMMAND","roomEpoch":"...","connectionGeneration":"...","layoutRevision":1,"commandId":"unique-in-connection","payload":{"action":"SIT","assetId":"sofa","slot":0}}
```

명령 action: `SIT`, `STAND`, `POSE`, `TAKE`, `PICKUP`, `PLACE`, `DROP`, `THROW`, `CONSUME`, `RETURN`, `OPEN`, `CLOSE`, `PRODUCE`, `CANCEL_PRODUCTION`, `TOGGLE`, `WATER`, `EMOTE`, `PUNCH`, `THROW_SNOWBALL`, `START_SCREEN_SHARE`, `WATCH_SCREEN_SHARE`, `STOP_SCREEN_SHARE`.

payload는 action에 필요한 `assetId`, `shareId`, `seatSlot`, `slot`, `itemId`, `kind`, `position`, `velocity`, `pose`, `aimPitch`를 받는다. 거리·대상 capability·점유·소유·현재 배치·역할은 서버가 검사한다. 서버가 좌석 위치와 생산 완료 시각을 정한다. 서버는 같은 연결에서 최근 명령 최대 128건의 결과를 60초간 보관하고 중복 `commandId`가 오면 보관된 결과를 돌려준다. 화면 공유 토큰을 다시 보낼 때는 아래의 권한 검사를 거친다.

`RESYNC`는 전체 스냅샷을 요청한다. `PING`/`PONG`은 연결 확인용이다. 재접속 시 미확정 COMMAND를 자동 재전송하지 않는다.

### 도면의 층별 보행 영역

아래층은 `groundElevation`(생략 시 0), 위층은 `mezzanine.height`를 기준으로 한다.
스타트렉은 12층을 −3.8m, 13층과 마당을 0m에 둔다. `stairs.height`는 두 층의 높이 차이며
`ascendingToward: "maxZ"`이면 Z가 커지는 방향으로 올라간다. 생략하면 기존처럼 Z가 작아지는
방향으로 올라간다. 계단 양 끝에서는 캐릭터 반경 0.3m를 고려해 인접 바닥과 연결한다.

선택 필드 `groundWalkAreas`는 `minX/maxX/minZ/maxZ` 사각형 배열이며 아래층에서 걸을 수 있는
영역을 제한한다. 생략하면 기존 건물·외부 영역을 사용한다. 같은 형식의 `groundObstacles`는
아래층에서만 충돌한다. 위층 경계와 열린 바닥 구멍은 기존 `railings`로 막고 계단 통로를 남긴다.
`facilityWalk`의 `level: 1`은 중층 시설물이며 `walkSurface.height`는 중층 바닥에서의 상대 높이다.
사각형 보행 표면의 선택 필드 `maxStepHeight`는 점프로 넘을 수 있는 단차를 미터로 지정한다.
`level`을 생략하면 기존 아래층 시설물이다. 서버와 프론트는 같은 도면 필드와 층 기준을 사용한다.
고정 시설의 `topHeight`는 같은 층에서의 착지 높이다. `radial`이 있으면 지정한 경계 안에서 중심 `x`, `z`와 `outerRadius`가 정하는 원을 사용한다. `innerRadius`를 지정하면 내부가 빈 곡선 벤치도 표현할 수 있다.
배치형 가구의 착지 높이는 카탈로그의 `interaction.topHeight` 또는 단일 상판 높이로 정한다. `roundTop`이 켜진 가구는 너비와 깊이에 맞춘 타원으로 충돌과 착지를 판정한다.

### 맨손과 눈덩이

입장·복구 응답 `ROOM_SNAPSHOT`의 `roomPlay: true`는 놀이 기능을 지원한다는 뜻이다. 접속자가 빈손으로 서 있을 때 `COMMAND`에 `{"action":"PUNCH"}` 또는 `{"action":"THROW_SNOWBALL","aimPitch":0.2}`를 보내면 서버가 마지막으로 수락한 위치와 좌우 방향으로 판정한다. 눈덩이의 선택 필드 `aimPitch`는 시선의 상하 각도다. 위가 양수인 유한한 라디안 값이며 생략하면 수평 조준(0)으로 처리한다. 맨손을 휘두른 뒤 450ms, 눈덩이를 던진 뒤 480ms가 지나면 다음 놀이 동작을 시작할 수 있다. 도중에 맨손과 눈덩이를 전환해도 직전 동작의 종료 시각을 따른다. 눈덩이가 날아가는 동안에도 던지기 동작이 끝나면 다시 던질 수 있다. 눈덩이는 발밑에서 1.05m 높이에서 14.5m/s로 출발한다. 수평 조준의 발사각은 22°이며 시선을 움직인 각도의 65%를 더해 −12°~42°로 제한한다. 지면이 평평하면 수평 조준에서 약 10.2m, 최대 상향 조준에서 약 12.7m를 날아간다. 서버와 화면은 중력 가속도 18m/s²를 적용한다. 눈덩이는 방 메모리에서 최대 1.6초간 유지되며 처음 닿은 아바타, 장애물 또는 바닥에서 사라진다. 가구와의 충돌에는 배치된 가구의 높이와 크기를 적용해 낮은 탁자 위로 던질 수 있다.

동작 결과를 반영하는 `ROOM_STATE`의 선택 필드 `playEvents`에는 이번 변경에서 발생한 효과만 담는다. 효과의 공통 필드는 `id`, `kind`, `actorId`, `at`(서버 시각, 밀리초), `position`이다. `PUNCH`는 손이 뻗은 지점, `SNOWBALL_THROW`는 발사 지점과 초속도 `velocity`, `SNOWBALL_END`는 접촉 지점을 보낸다. 눈덩이의 발사와 종료는 같은 ID를 쓴다. 명중 시 `PUNCH`와 `SNOWBALL_END`에 `targetId`가 붙는다. 한 번에 종료되는 눈덩이가 200개를 넘으면 각각의 `controlSeq`를 가진 `ROOM_STATE`로 나누어 전송한다. 이전 명령의 중복 응답, 입장·복구 스냅샷, 이동 프레임은 효과를 재생하지 않는다.

크리스마스 도면에서 눈덩이에 맞은 아바타는 도면의 입장 위치로 돌아간다. 서버는 이동 결과를 담은 `ROOM_STATE`를 방송한 뒤, 맞은 아바타의 클라이언트에만 `snowballReturn: true`가 담긴 `ROOM_SNAPSHOT`을 보낸다. 클라이언트는 이동 예측을 보정하고 복귀 안내를 표시한다.

### 아지트 대화

클라이언트는 `AUTH_JOIN`에 `roomChat: true`를 보내고 `ROOM_SNAPSHOT`에서 같은 값을 받으면 채팅을 사용할 수 있다.
입장한 회원과 방문자는 `CHAT_SEND`에 현재 방의 연결 정보, `commandId`, `payload.text`를 담아 보낸다.
서버는 공백뿐인 본문, 여러 줄, UTF-16 기준 200자를 넘는 본문을 거절한다. 한 연결에서 발언 사이에는 최소 500ms를 둔다.
승인한 발언은 같은 방에서 이 기능을 지원하는 현재 접속자에게 `ROOM_CHAT`으로 전달한다.
이벤트에는 수신자의 연결 정보와 서버가 정한 `messageId`, `senderId`, `displayName`, `text`가 들어간다.
발신자에게는 자신의 `commandId`를 함께 보내며, 거절은 해당 ID의 실패 `COMMAND_RESULT`로 알린다.
브라우저는 이번 입장에서 받은 대화만 탭 메모리에 보관한다. DB와 방 스냅샷에는 본문을 저장하지 않으며, 재접속 중 놓친 발언은 다시 전달하지 않는다.

화면 이탈·아지트 변경처럼 의도한 퇴장은 WebSocket close `1000 / LEAVE`로 구분한다. 해당 연결 세대의 좌석·손 물건·생산을 즉시 정리한다. 비정상 연결 종료에는 기본 5초 재접속 유예를 적용한다.

## 서버 상태

`ROOM_SNAPSHOT`(입장/복구), `ROOM_STATE`(중요 상태 변경)는 다음 공통 형태다.

```text
type, protocolVersion:1, roomId, roomEpoch, connectionGeneration,
layoutRevision, controlSeq, frameSeq, serverTime, selfId,
participants: [{
  memberId, displayName, avatarColor, avatarAppearance?:object|null,
  position:{x,y,z}, yaw, locomotion, movedAt, moveSeq,
  seat:{assetId,slot}|null,
  heldItemId:string|null, pose,
  emote:{kind,startedAt,expiresAt}|null
}],
items: [{
  id, kind, holderId:string|null, sourceAssetId:string|null,
  location:HELD|WORLD|SURFACE|STORAGE|THROWN,
  position:{x,y,z}, assetId:string|null, slot:int|null, remaining,
  velocity:{x,y,z}|null, startedAt:number|null
}],
assets:{ [assetId]:{open,on,wateredAt,production} },
screenShares:[{assetId,shareId,presenterMemberId,status:PREPARING|LIVE,seatSlot?:integer,youtube?:{videoId,playing,positionSeconds,anchorTime}}],
screenShare:null|{assetId,shareId,presenterMemberId,status:PREPARING|LIVE}
```

새 연결의 `position`과 `yaw`는 서버 판정용 자세다. 착석 중 `position`은 가구에 접근한 안전한 바닥 위치를 유지한다. 기존 연결의 호환 응답에는 `seat.position`, `seat.approach`, `seat.yaw`와 기존 브라우저가 기대하는 참가자의 착석 `position`, `yaw`를 포함한다. 입장, RESYNC, 오류 복구, 브로드캐스트와 이동 프레임은 접속할 때 고른 직렬화 방식을 유지한다. production은 진행 중 `{id,itemId,kind,startedAt,completesAt}` 또는 null이다.

`SURFACE`와 `STORAGE` 소품의 위치는 `assetId`와 `slot`으로 식별한다. 기존 클라이언트에는 호환을 위해 현재 가구 배치에서 계산한 `position`도 제공한다. 브라우저는 상판의 표시와 클릭에 현재 가구 배치와 로컬 좌표를 사용하고, 수납은 슬롯 점유와 꺼내기 동작으로 표시한다. 바닥의 `WORLD` 위치와 `THROWN`의 위치·속도는 서버가 제공한다.

`avatarAppearance`은 입장할 때 토큰 발급 환경의 DB에서 읽은 회원의 외형이다. 버전 1은 `{version,hair,skin,hairColor,face,eyes,eyebrows,nose,mouth,glasses,outfit,shoes,shoeColor,hat,hatColor,bag,bagColor,handheld}`를 보낸다. 상세 꾸미기 데이터가 있으면 [회원 아바타 API의 `details`](../../backend/docs/context/api/endpoints/member-avatar.md#상세-꾸미기)도 포함한다. 아직 상세 꾸미기 DB 마이그레이션이 적용되지 않은 환경과 상세 설정이 없는 조합은 `details`를 생략한다. 저장한 외형이 없거나 메시지에서 `avatarAppearance`가 누락되면 `avatarColor`로 기본 캐릭터를 표시한다. 외형을 저장한 뒤 다시 입장하면 최신 외형이 같은 방에 반영된다.

실시간 방에서는 얼굴 브러시가 256점을 넘으면 각 획의 양 끝을 포함해 점을 골라 보낸다. 상세 꾸미기 메시지가 6,000바이트를 넘으면 오래된 획부터 줄인다. 저장한 외형에는 원래 브러시 데이터가 유지된다.

서버는 25ms마다 새로 수락한 `MOVE`가 있는 참가자만 모아 방 전체에 `MOVEMENT_FRAME`을 보낸다. 같은 주기에 여러 번 움직인 참가자는 마지막 상태만 보낸다. 눈덩이와 방 유지 작업은 50ms 주기로 처리한다.

- 이동 프레임은 공통 context와 `participants:[{memberId,position,yaw,locomotion,movedAt,moveSeq}]`를 포함한다. 목록에서 빠진 참가자의 위치는 그대로 유지한다. 입장·복구 시 `ROOM_SNAPSHOT`과 제어 변경 시 `ROOM_STATE`는 전체 명단을 보낸다.
- `serverTime`은 메시지 발행 시각이다. 각 참가자의 `movedAt`은 서버가 마지막 이동을 처리한 시각(ms), `moveSeq`는 해당 연결에서 마지막으로 수락한 이동 순번이다. 입장·재접속 시 순번은 0부터 시작한다. 전체 상태에서 같은 이동이 반복돼도 보간 시각을 갱신하지 않는다. 착석·일어서기와 강제 복귀는 순번이 그대로여도 전체 상태를 적용한다.
- 소켓별 송신 큐에서는 연속한 이동 프레임을 참가자 ID별 최신 값으로 합친다. 제어 메시지나 방·연결·배치·제어 순번의 경계를 넘지 않는다. 합친 프레임은 최신 context와 각 참가자 고유의 이동 시각·순번을 유지한다.
- `controlSeq`는 해당 프레임의 전제 상태 순번이다. 제어 상태를 먼저 적용하고 이후 프레임을 적용한다. `frameSeq` 공백은 허용하며 이전 프레임과 다른 방 세대·연결의 메시지는 버린다.

### 이동 수신 확인

`AUTH_JOIN.movementAck=true`를 요청하고 `ROOM_SNAPSHOT.movementAck=true`를 받은 연결에서만 사용한다. 어느 한쪽이 미지원이면 수신 확인 없이 기존 v1 방식으로 동작한다.

- 브라우저는 같은 방·연결에서 이동 프레임 두 개를 받을 때마다 마지막 프레임의 순번을 보낸다. 예시는 `{"type":"MOVEMENT_ACK","roomEpoch":"...","connectionGeneration":"...","layoutRevision":1,"frameSeq":42}`이다. 본인이 움직이는지와 관계없이 보낸다. 프레임 순번에는 공백이 있으므로 받은 개수를 센다.
- 수신 확인은 메시지를 읽었다는 뜻이다. 화면 표시 여부와 별개다. 같은 연결의 재동기화 중에도 수신 확인을 계속 보내 뒤에서 기다리는 스냅샷이 도착할 수 있게 한다.
- 서버는 이 연결로 실제 전송을 시작한 순번 가운데 아직 확인받지 못한 순번만 인정한다. 해당 순번까지 누적 확인한다. 확인을 기다리는 이동 프레임이 4개이면 다음 이동을 큐에 남겨 합친다. 확인이 오면 새 이동이 없어도 송신을 재개한다.
- 제어 메시지는 이 한도에 포함하지 않으며 기존 전송 순서를 지킨다. 앞에 대기 중인 이동이 있다면 제어 메시지도 기다린다. 송신이나 큐 맨 앞의 대기가 5초를 넘으면 기존 `SLOW_CONSUMER` 처리를 적용한다.

`COMMAND_RESULT`는 `{type,commandId,success,code,message,...context}`를 요청한 연결에 보낸다. 성공 code는 `OK`다. 화면 공유를 시작하거나 시청하는 데 성공하면 아래의 `data`도 보낸다. 개별 결과가 방 controlSeq를 증가시키지 않는다.

`ERROR`: `{type,code,message,retryable,...context}`. 권한 없음·교체·프로토콜 불일치는 자동 재접속하지 않는다. 일시 연결 실패에는 backoff+jitter를 사용한다. 서버의 CLOSE 상세 코드는 realtime README에서 실행 구현과 함께 기록한다.

착석 후 도착한 `MOVE`에 서버가 `SEATED` 오류를 보내면 브라우저는 같은 소켓에서 `RESYNC`로 좌석과 위치를 다시 확인한다. 명령에 대한 `COMMAND_RESULT` 실패는 해당 동작에만 적용한다.

이동 거절의 `reason`은 `SPEED_LIMIT`, `INVALID_POSE`로 원인을 구분한다. `INVALID_MOVEMENT`와 `LAYOUT_MISMATCH`는 연결을
종료하지 않고 스냅샷으로 보정한다. 클라이언트는 보정 중 이동을 멈추고 RESYNC를 요청하며,
2.5초 안에 스냅샷을 받지 못하면 새 입장 토큰으로 자동 재접속한다. 일시적인 입장 API 503과
권한 재확인 유효 기한 만료도 새 입장 시도를 거치며, 실제 접근 거절·로그인 만료·기능 비활성화는 재시도하지 않는다.
복구는 상단의 작은 상태 알림으로 표시하고 복구 완료 알림은 3.5초 뒤 숨긴다.

## 프로젝터와 좌석 화면 공유

같은 방에서 여러 사람이 좌석별로 화면을 공유한다. 한 사람은 한 화면을 송출하고 다른 사람들의 화면을 동시에 볼 수 있다. 공용 프로젝터는 방마다 한 사람이 사용하며 좌석 공유와 병행할 수 있다. 프로젝터에는 카탈로그의 `screenShare` 기능이 필요하고, 좌석은 발표자가 해당 가구의 지정된 칸에 앉아 있어야 한다. 점유와 시청 권한은 realtime이 메모리에 보관한다.

| `COMMAND.payload` | 서버가 확인하는 조건 | 요청한 연결에 보내는 성공 결과 |
| --- | --- | --- |
| `{"action":"START_SCREEN_SHARE","assetId":"screen-1"}` | 현재 방의 모임원·모임장이 화면에 접근할 수 있고, 자신의 공유와 방의 프로젝터 공유가 모두 없어야 한다. | 새 `shareId`와 화면 영상 게시용 접속 정보. 새 공유의 상태는 `PREPARING`이다. |
| `{"action":"START_SCREEN_SHARE","assetId":"sofa-1","seatSlot":0}` | 모임원·모임장이 해당 좌석 칸에 앉아 있고 준비 중이거나 송출 중인 자신의 공유가 없어야 한다. | 프로젝터와 같은 접속 정보를 발급하고 공유 상태에 `seatSlot`을 담는다. |
| `{"action":"WATCH_SCREEN_SHARE","shareId":"…"}` | 같은 아지트에 입장한 게스트·모임원·모임장이 현재 `LIVE`인 공유를 요청할 수 있다. 발표자는 자신의 공유를 구독할 수 없다. 방 안에서는 프로젝터와의 거리 제한이 없다. | 해당 공유의 구독 전용 접속 정보 |
| `{"action":"STOP_SCREEN_SHARE","shareId":"…"}` | 현재 공유의 발표자만 준비 또는 송출을 종료할 수 있다. | `OK`. `screenShares`에서 요청한 공유만 제거한다. |

스타트렉 13층과 스타트렉 크리스마스의 대형 스크린은 `assetId: "startrack-stage-screen"`을 사용한다. 서버는 모임에 연결된 도면에서 스크린 위치를 읽고 공용 프로젝터와 같은 시작 조건을 검사한다.

공용 스크린에서 `START_YOUTUBE_WATCH`(`assetId`, `videoId`)로 외부 재생이 가능한 단일 영상을 공유할 수 있다. 일반 화면 공유와 같은 공용 스크린 사용 권한과 거리 제한을 적용한다. 같은 방의 모임원·모임장은 거리와 관계없이 `UPDATE_YOUTUBE_WATCH`(`shareId`, `playing`, `positionSeconds`)로 재생 상태와 위치를 갱신할 수 있다. 방의 처리 순서대로 적용하며 마지막 갱신이 현재 상태다. 게스트는 이를 갱신할 수 없고 `STOP_SCREEN_SHARE`는 시작한 발표자만 호출할 수 있다. 시청자는 스냅샷의 재생 위치와 서버 기준 밀리초 `anchorTime`으로 자신의 YouTube 플레이어를 맞춘다.

화면 캡처의 시작·시청 성공 응답의 `data`는 `{"shareId":"…","livekitUrl":"…","token":"…","audioEnabled":true}`이다. 화면 소리 게시 권한이 있는 발표자에게만 `audioEnabled`가 `true`다. realtime은 환경·모임·공유 ID로 구분한 LiveKit 방에만 입장할 수 있는 60초짜리 토큰을 발급한다. 같은 방의 다른 연결과 늦게 입장한 연결에는 `ROOM_STATE` 또는 `ROOM_SNAPSHOT`의 공개 상태를 보낸다. `screenShares`는 준비 중이거나 송출 중인 모든 공유를 포함한다. 이전 클라이언트용 `screenShare`에는 공용 프로젝터 공유 또는 `null`을 담는다. 좌석 공유에는 0부터 시작하는 `seatSlot`이 포함된다. `RESYNC`도 공개 상태만 복구한다.

시청자는 자신의 송출 여부와 무관하게 `ROOM_STATE`나 `ROOM_SNAPSHOT`에 있는 다른 사람의 `LIVE` 화면 캡처를 `shareId`별로 요청할 수 있다. 좌석 공유의 발표자가 일어나거나 배치 변경으로 자리를 잃으면 서버는 해당 공유를 종료한다.

같은 연결이 시작·시청 명령의 `commandId`를 다시 보내면, 서버는 기존 `shareId`와 요청자의 발표 또는 시청 권한이 현재도 유효한지 확인한다. 유효하면 기존 응답을 돌려주며 토큰 만료 시각도 그대로다. 조건이 달라졌으면 `SCREEN_SHARE_NOT_FOUND`를 반환하고 토큰은 보내지 않는다.

realtime은 LiveKit이 `POST /internal/livekit/webhooks`에 보낸 서명과 본문을 검증한다. 현재 공유의 발표자가 화면 영상 트랙을 게시했다는 이벤트를 받으면 `PREPARING`에서 `LIVE`로 전환한다. 준비 기한은 60초다. 서버는 게시 이벤트를 처리하는 시점에 기한이 지났으면 점유를 해제한다. 웹훅이 오지 않아도 다음 방 갱신에서 만료를 반영한다.

발표자가 트랙 게시를 중단하거나 LiveKit 방을 나가면 공유를 종료한다. LiveKit 방 종료, 발표자의 아지트 연결 종료·교체 또는 모임원 권한 상실, 공유 대상 삭제나 `screenShare` 기능 제거도 종료 조건이다. 아바타에 재접속 유예가 있어도 화면 공유는 해제한다. 시청자가 게스트로 바뀌어도 아지트에 머무르면 시청을 계속할 수 있다. 시청자만 아지트를 나가거나 입장 권한을 잃으면 해당 시청자를 LiveKit에서 내보내고 발표는 계속한다. 다음 공유에는 새 `shareId`를 발급하므로 이전 공유의 웹훅은 새 상태를 바꾸지 않는다.

같은 사람이 중복 송출을 요청하거나 사용 중인 공용 프로젝터를 점유하려 하면 `SCREEN_SHARE_BUSY`, 준비 중인 공유를 시청하면 `SCREEN_SHARE_NOT_LIVE`, 이미 끝난 공유 ID에는 `SCREEN_SHARE_NOT_FOUND`를 반환한다. 게스트의 발표 시작·종료 요청 등 권한이 없는 요청은 `SCREEN_SHARE_FORBIDDEN`, 미디어 서버 설정이 비활성인 상태에서 시작하면 `SCREEN_SHARE_UNAVAILABLE`다.

## 가구·물건과 배치 교체

- 환경별 DB의 `space_furniture_catalog.definition.interaction`이 종류별 기능을 정의한다. `seatCount`, `surface.slots`, `storage.capacity`는 각각 좌석, 상판과 수납의 칸 수다. 같은 환경의 `space_portable_item_catalog.definition`에 소품의 휴대·소비·투척·빈 용기 규칙을 둔다. 브라우저는 두 카탈로그를 `GET /api/group-spaces/furniture-catalog`에서 함께 읽는다.
- instance rotation은 기존 저장 계약의 사분회전(0..3), scaleX/Y/Z, elevation, level, parentId/surfaceIndex를 적용한다.
- 프론트에서 좌석 번호에 맞는 높이와 상대 좌표를 현재 가구 위치·회전·배율·층에 적용한다. `avatarOffsetY`는 캐릭터 원점, `seatFit`은 좌판 앞쪽과 팔걸이 간격에 맞춘 보정이다. 1인칭 카메라, 로컬 3인칭 아바타, 원격 참가자가 같은 계산을 사용한다.
- 환경 DB의 `space_furniture_catalog.definition`에서 치수·장착 방식·부착면 높이를 읽고, 모임에 연결된 도면 버전에서 지형과 시작 위치를 읽는다.
- 스타트랙 고정 좌석 `startrackFloorSeat`의 위치는 연결된 도면의 `geometry.fixedItems`, 높이와 방향은 `geometry.seatAnchors`에서 읽는다. 저장 문서에 이전 좌석 좌표가 남아 있어도 도면 값을 적용하며, 좌석이 빠진 저장 문서에서도 도면의 좌석을 구성한다.
- 서버는 좌석 범위·가구와의 거리·접근 위치의 높이·중복 점유를 검사하고, 앉아 있는 동안 이동을 거절한다. 좌판과 보행면이 같은 스타트랙 관람석은 최대 0.85 낮은 보행면에서도 앉을 수 있다. 일어나거나 좌석이 이동·삭제·종류 변경되면 점유를 해제하고 안전한 접근 위치로 복귀시킨다.
- realtime은 가구 ID, 상판·수납 구분과 슬롯 번호로 범위와 점유를 검사한다. 같은 가구의 상판 0번과 수납 0번을 각각 점유할 수 있다. 프론트의 가구 기준 좌표는 소품 밑면을 받치는 위치다. 가구를 옮기거나 돌리거나 크기를 바꿔도 슬롯이 남으면 소품은 가구를 따라간다.
- 선반에 놓인 소품은 같은 층에서 가구에 다가가 집을 수 있다. 높은 선반은 가구 메뉴에서도 소품을 집을 수 있다. 카페 음료는 생산 가구의 상판 슬롯에 놓인다.
- 가구가 삭제되거나 현재 슬롯을 잃으면 그곳에 놓였거나 수납된 소품을 방에서 제거한다. 바닥에 있거나 던져졌거나 손에 든 소품은 `sourceAssetId`로 출처만 기록하며 출처 가구를 삭제한 뒤에도 방에 남는다.
- 생산 중 기계 이동·삭제는 취소하며 컵을 복구한다. 작업 ID·방 세대·배치 버전으로 오래된 완료를 차단한다.
- 퇴장 시 좌석 해제, 손 물건 내려놓기, 생산 취소를 같은 방 처리 구간에서 수행한다.
- 저장 전 꾸미기 초안은 개인 상태다. 같은 모임의 새 배치를 적용하면 기존 참여자와 새 규칙에서 휴대할 수 있는 손 소품을 유지하고, 배치 변경으로 유효하지 않은 참여자 위치와 바닥 소품 위치를 안전한 곳으로 보정한다.
- DB 커밋 뒤 새 layoutRevision을 적용한다. 이전 revision 명령은 LAYOUT_MISMATCH로 거절한다. 프론트는 최신 저장 배치를 읽은 뒤 조작을 재개한다.
- 환경별 카탈로그 변경은 기존 연결의 `ROOM_SNAPSHOT`·`ROOM_STATE`에 `catalogGeneration`으로 알린다. 브라우저는 해당 HTTP 카탈로그를 다시 읽는다. 서버는 저장 배치 revision이 같아도 새 규칙으로 검증하고 범위를 벗어난 좌석과 소품을 정리한다.
- 선물이나 수배 눈사람의 새 발견을 저장하면 해당 아지트의 접속자에게 `ROOM_STATE.christmasDiscovery`로 대상 ID를 보낸다. 클라이언트는 도면의 대상 좌표에서 불꽃놀이를 재생한다. 스냅샷과 재접속에서는 지난 발견을 다시 보내지 않는다.
- 배치·카탈로그·권한의 변경은 PostgreSQL 커밋 후 알림으로 전달된다. 구독 연결을 복구하면 열린 방의 배치·접속 권한과 환경별 카탈로그를 다시 읽어 누락을 복구한다. 다른 groupId로 이동하면 기존 연결을 정리하고 새 방의 스냅샷을 받는다.

## 가까운 아바타의 카메라와 마이크

`AUTH_JOIN.nearbyMediaRoster=true`를 보낸 연결만 새 메시지를 받는다. 서버는 기존 LiveKit 설정과 `LIVEKIT_NEARBY_MEDIA_ENABLED=true`가 함께 준비됐을 때 `ROOM_SNAPSHOT.nearbyMedia=true`로 지원 여부를 알린다. 로그인한 게스트·모임원·모임장이 같은 규칙으로 송수신하며 각 장치는 사용자 조작 전까지 꺼져 있다.

- `COMMAND.payload.action=JOIN_NEARBY_MEDIA`는 요청자의 현재 연결에 `{sessionId,livekitUrl,token}`을 반환한다. 한 연결의 재요청은 현재 세션을 재사용하며, 종료 뒤 다시 입장하면 새 UUID identity를 발급한다. 토큰은 60초 동안 환경·아지트·방 세대의 `jarihana.nearby.{env}.{roomId}.{roomEpoch}`에만 유효하다. 발행은 카메라·마이크만 허용하고 데이터 발행은 막는다.
- `LEAVE_NEARBY_MEDIA`는 `payload.sessionId`가 현재 세션일 때만 종료한다. 캐시된 JOIN 응답도 현재 세션과 입장 역할을 다시 확인한다. 이전 연결의 명령은 기존 generation 검사로 거절한다.
- `NEARBY_MEDIA`에는 공통 방·연결 context와 증가하는 `mediaSeq`가 있다. `peers`는 본인을 포함한 방의 대화 세션 전체이며 각 항목은 `{memberId,sessionId,publishing}`이다. 참가자 입장·재동기화, 세션 또는 송출 상태 변경 시 최신 명단을 보낸다. 토큰은 공유하지 않는다. 통화 중 명단이 같으면 약 1초마다 `peers`를 생략한 확인 메시지를 보낸다. 빈 배열은 명단 초기화를 의미한다. 명단 없이 확인 메시지를 받거나 그 순번이 건너뛰면 재동기화한다.
- 각 브라우저가 기존 이동·착석 정보로 수평 거리와 바닥 높이를 계산한다. 수평 거리 20m 이하, 높이 차 0.6m 이하에서 수신을 시작하거나 유지한다. 어느 조건이든 벗어나면 수신을 일시 정지한다. 좌석은 `fitSeatedAvatar`, 점프를 제외한 바닥 높이는 `walkFloorHeight`를 사용한다. 같은 층의 벽은 방음하지 않는다.
- 첫 발행 전 송신 브라우저는 `setTrackSubscriptionPermissions(false, [])`로 기본 수신을 막는다. 처음 접근한 상대는 현재 `sessionId`로 허용한다. 상대가 멀어져도 같은 세션의 권한은 유지한다. 명단에서 빠진 세션은 제거하며 위치를 확인할 수 없으면 해당 허용을 해제한다. 같은 회원의 새 세션은 권한을 승계하지 않는다.
- 수신 브라우저는 `autoSubscribe: false`로 접속하고 가까운 송출자의 카메라·마이크 트랙마다 `setSubscribed(true)`를 한 번 요청한다. 같은 트랙의 거리 이탈과 재접근에는 `setEnabled(false/true)`만 사용한다. **이미 허용된 클라이언트가 수신 정지를 무시할 경우 거리 밖에서도 수신할 수 있다.** [프론트엔드 ADR 0006](../../frontend/docs/adr/0006-nearby-media-subscriptions.md)
- 명단과 확인 메시지가 모두 2초간 끊기면 허용 목록을 비우고 송수신을 일시 정지한다. 마지막 갱신으로부터 6초가 되기 전에 같은 연결에서 갱신되면 현재 가까운 세션만 다시 허용한다. 사용자가 끈 장치는 재개하지 않는다. 6초 이상 갱신이 없거나 아지트 또는 LiveKit 연결을 잃으면 장치와 대화 연결을 종료한다.
- 서명 검증을 통과한 LiveKit 웹훅은 방 이름으로 화면 공유와 대화를 구분한다. 카메라와 마이크의 track SID를 각각 관리하며 한 장치 종료로 다른 장치를 종료하지 않는다. 이전 sessionId로 재접속하면 해당 참가자만 내보낸다. 퇴장·연결 교체·권한 상실 때 현재 세션을 제거하고 세션 명단을 갱신한다. 화면 공유의 권한과 전달 범위는 기존 계약을 따른다.

## 검증 범위

규칙·동시 점유·중복 명령·세대/배치 변경·늦은 입장·느린 연결은 서버 테스트로 검증한다. 프론트는 메시지 적용·재접속·렌더 연결·공유 행동 승인/거절을 테스트한다. 실사용 흐름은 별도 로그인 A/B와 늦은 C로 검증한다. 이 계약 작성은 구현·운영 배포 완료를 뜻하지 않는다.

# 아지트 영상·음성 대화의 초기 설계와 실험 이력

2026-12-15 · 개발 시작 기준 [9e5e6bee](https://github.com/woowacourse-teams/2026-jarihana/commit/9e5e6beeeaa3b7ce91572afb52116feb39218225)

당시 검토한 방식과 측정 기준을 남긴다. 현재 구현은 [실시간 아키텍처](clubhouse-realtime-architecture.md#근거리-대화),
[통신 계약](clubhouse-realtime-contract-v1.md#가까운-아바타의-카메라와-마이크),
[프론트엔드 ADR 0006](../../frontend/docs/adr/0006-nearby-media-subscriptions.md)에서 확인한다.

## 문제와 범위

로그인한 게스트와 모임원이 별도 회의실 입장 절차 없이 아바타 가까이에서 이야기하고, 프로젝터 발표도 이어갈 수 있어야 했다.
화면 공유의 LiveKit 서버와 SDK, 아지트 입장·위치 동기화, 3D 영상 표시를 재사용했다.
새 서버·DB·REST API·가구 추가 없이 통화용 LiveKit 방과 토큰을 화면 공유에서 분리했다.

| 재사용한 경로 | 새 동작 |
| --- | --- |
| [방 실행 큐](../src/main/java/com/project/jarihana/realtime/room/runtime/RoomRuntime.java) | 기존 연결 세대와 명령 결과를 확인하고 대화 세션을 관리한다. |
| [토큰과 방 정리](../src/main/java/com/project/jarihana/realtime/media/ScreenShareMedia.java) · [웹훅](../src/main/java/com/project/jarihana/realtime/media/LiveKitWebhookController.java) | 환경과 방 세대로 통화방을 식별한다. 진입 역할과 트랙 종류를 확인해 화면 발표 권한과 분리한다. |
| [미디어 요소](../../frontend/src/features/group-space/realtime/mediaElements.js) · [영상 텍스처](../../frontend/src/pages/space/videoTexture.js) | 두 기능이 재생 요소와 3D 텍스처를 관리하는 코드를 공유한다. 웹캠은 [아바타 얼굴](../../frontend/src/pages/space/avatarVideoSurface.js)에 표시한다. |

## 거리와 연결을 다루는 사례

- [Gather Classic](https://support.gather.town/articles/4624155403-overview-of-spatial-audio-video)은 5칸부터 대화를 시작하고 2칸 안에서 선명하게 들린다. 이 안내로 확인되는 것은 사용자 경험까지다. 아지트는 기존 이동 좌표로 수신 음량을 계산한다. 현재 음량은 3m 이내에서 100%, 20m에서 25%이며, 20m를 넘으면 수신을 일시 정지한다.
- [WorkAdventure의 대화 그룹](https://docs.workadventu.re/user/proximity-bubble/)은 가까이 서면 열리고 멀어지면 나간다. [서버 코드](https://github.com/workadventure/workadventure/blob/ef6b10b90b381854e97e8626f20b6074c54daf92/back/src/Model/GameRoom.ts#L614-L650)는 새 상대를 찾을 때와 기존 그룹에 합류할 때 서로 다른 거리를 검사한다. 아지트는 두 사람씩 전달 여부를 판단해서 중간 사람을 통해 대화가 이어지지 않게 한다.
- [LiveKit 공간 음성 예제](https://github.com/livekit-examples/spatial-audio/blob/fe9c218afea4dd57de907e553e468ed4d8e76077/src/controller/SpatialAudioController.tsx#L65-L84)는 청취 범위에 따라 구독을 바꾸고 [재생 음량과 방향](https://github.com/livekit-examples/spatial-audio/blob/fe9c218afea4dd57de907e553e468ed4d8e76077/src/controller/SpatialAudioController.tsx#L167-L220)은 브라우저에서 조절한다. 아지트는 첫 구독 이후 [전송 일시 정지](https://docs.livekit.io/transport/media/subscribe/#enablingdisabling-tracks)를 사용한다. [발행자의 수신 권한 설정](https://docs.livekit.io/transport/media/publish/#track-permissions)은 최초 접근 시 허용할 세션을 정하는 데 쓴다.

## 1. 서버에서 거리를 판정하고 이탈 때마다 권한을 회수한 시제품

2026-12-15에 로컬 Spring realtime, LiveKit 1.13.10, Chromium 세 창과 가상 장치를 사용했다. 게스트 한 명이 웹캠과 마이크를 켜고 수신자 한 명은 2m와 약 3.65m 사이를 왕복했다. 세 번째 참가자는 멀리 머물렀다. 수신자가 거리 목록을 받은 순간부터 영상·음성 두 트랙의 마지막 LiveKit 이벤트까지 측정했다. 실제 기기에서 보고 듣기까지의 지연은 별도로 확인해야 한다.

| 20회 왕복 조건 | 트랙 회수 95백분위 | 트랙 복귀 95백분위 | 가장 느린 복귀 |
| --- | ---: | ---: | ---: |
| 기존 구독 요청을 그대로 유지 | 255ms | 1,623ms | 2,063ms |
| 복귀할 때 회수된 트랙만 한 번 더 요청 | 256ms | 58ms | 1,880ms |
| 서버 판정 시제품 재측정 | 252ms | 55ms | 418ms |

세 실험에서 송신자와 수신자는 각각 한 번만 접속했다. 이동 중 구독을 취소하지 않았고 트랙 회수 직후 400ms 동안 영상·음성 수신 바이트는 늘지 않았다. 각 복귀 후 재생과 수신량 증가도 확인했다.

위 값의 종점은 LiveKit 트랙 이벤트다. 아래 실험에서 쓴 재생 시점과는 차이가 있다.

## 2. 브라우저로 거리 판정을 옮기고 권한 회수를 유지한 시제품

2026-12-15 로컬 Spring과 LiveKit에서 게스트가 가상 카메라와 마이크를 켜고 수신자가 2m와 약 3.65m 사이를 20회 왕복했다. 위치가 바뀌는 동안 전체 명단 재전송, 방 재접속, 구독 취소는 없었다. 매번 두 트랙이 회수된 뒤 400~500ms간 수신량 증가는 0바이트였고 돌아오면 재생됐다. 이탈 이동을 전송한 뒤 마지막 수신량 증가까지 중앙값은 228ms였다. 복귀 이동부터 영상·음성 재생 확인까지 중앙값은 126ms였고 2회는 2초를 넘겼다. 실제 기기와 외부 네트워크에서의 지연은 별도 확인이 필요하다.

이후 두 빌드를 같은 조건에서 교차 실행한 [서버·클라이언트 비교](nearby-media-load.md)에서는
이동 처리와 통화 명단 비용을 구분했다. 서버의 명단 계산량은 줄었지만 참여자가 바뀔 때마다 보내는 명단은 커졌다.

## 3. 첫 접근 후 권한과 구독 유지

두 번째 시제품은 위치만 바뀌어도 수신 권한 회수와 트랙 복구를 반복했다. 이를 줄이기 위해 같은 세션에서는
수신자가 전송을 일시 정지하도록 바꿨다. [구독 유지 비교](../../frontend/docs/nearby-media-measurements.md)는
실제 재생과 수신 통계를 사용해 트랙이 분리되지 않는 경우도 측정했다. 한 번 접근한 상대가 앱을 수정하면
거리 밖에서도 수신할 수 있으므로 최초 장치 사용 전에 권한이 남는다는 점을 알린다.

## 운영 적용 전 확인할 항목

- 실기기 두 대에서 음향 반향과 지연, 장치 분리, 화면 공유와 동시 사용, 모바일 백그라운드 복귀를 확인한다.
- 2·4·8명이 밀집하거나 계속 서로 다른 사람을 만날 때 유지 트랙 수, 메모리, 발열과 LiveKit 송신량을 장시간 측정한다.
- [공용 EC2의 TCP 경로](../../infra/realtime/livekit-ec2.yaml)에서 다시 확인한다. [기능 활성화와 중지](../../infra/realtime/README.md#근거리-대화-검증)는 개발과 운영에 함께 적용된다.

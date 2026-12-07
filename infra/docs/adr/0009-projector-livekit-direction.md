# 0009. 프로젝터 화면 공유는 LiveKit SFU를 사용한다

상태: 로컬 화면 공유 구현 · 공용 realtime EC2 선택 배포 · AWS 적용과 외부망 검증 대기

날짜: 2026-11-13

관련 결정: [인프라 ADR 0007](0007-clubhouse-realtime-service.md), [인프라 ADR 0008](0008-shared-realtime-deployment.md)

## 배경과 선택 변화

초기에는 Spring이 멀티플레이와 화면 공유 시그널링을 처리하고, 브라우저끼리 P2P로 화면을 전송하며 직접 연결에 실패하면 coturn으로 중계하는 안을 검토했다. 사용자는 TURN을 쓰면 서버도 영상 트래픽을 부담하므로 처음부터 SFU를 사용하는 편이 낫지 않은지 질문했다. 여러 시청자에게 보내는 구조와 연결 관리 부담을 검토한 뒤 LiveKit SFU를 사용하는 방향으로 바꿨다.

2026-11-13에는 M1·M2 멀티플레이를 먼저 배포하기로 하고 M3 구현을 보류했다. 당시 Compose와 workflow에는 LiveKit·coturn을 포함하지 않았다.

## 결정. 방 상호작용과 미디어를 나눈다

Spring realtime은 누가 프로젝터를 사용 중인지와 공유 권한 같은 방 상태를 맡는다. LiveKit은 미디어 연결의 시그널링과 화면·오디오 트랙 전송을 맡긴다. 브라우저는 LiveKit SDK로 게시·구독하는 방향이다. SFU를 직접 만드는 대신 Go 기반의 기존 LiveKit 서버를 컨테이너로 운영하는 것을 검토한다. [LiveKit 서버](https://github.com/livekit/livekit), [방·참여자·트랙 모델](https://docs.livekit.io/intro/basics/rooms-participants-tracks/)

```mermaid
flowchart LR
    B[공유자 브라우저] -->|프로젝터 점유·공유 권한| R[Spring realtime]
    R -->|송출 상태| V[시청자 브라우저]
    V -->|자동 시청 권한 요청| R
    B -->|미디어 시그널링| L[LiveKit]
    V -->|미디어 시그널링| L
    B -->|화면·오디오 게시| L
    L -->|트랙 전달| V
    B -. 필요할 때 중계 .-> T[TURN]
    T -. 미디어 .-> L
```

위 그림은 역할 분담이며 포트·도메인·배치 확정도가 아니다. 초기 목표였던 새 EC2 공동 배치도 실제 미디어 자원 사용량을 확인한 뒤 확정한다. 공동 배치하면 미디어의 CPU·네트워크 부하와 장애가 멀티플레이에도 영향을 준다.

| 방식 | 장점 | 비용·채택 여부 |
| --- | --- | --- |
| P2P 직접 연결 | 직접 연결에 성공한 미디어는 서버 중계 비용을 줄일 수 있음 | 공유자가 여러 시청자 연결을 관리하며 업로드 부담이 커질 수 있음. 이번 M3 방향에서 제외 |
| P2P + TURN fallback | 직접 연결의 장점을 유지하며 중계 경로를 추가 | TURN을 타는 구간은 서버 트래픽을 사용하고, 앱의 연결·시그널링 구현도 필요. 초기안에서 변경 |
| LiveKit SFU — 방향 채택 | 공유자는 SFU에 게시하고 시청자별 전달을 서버에 맡김. 트랙·연결 관리를 기존 구현으로 처리 | 서버 트래픽·운영 비용이 기본적으로 발생. 네트워크 경로와 수용량 검증 필요 |

SFU가 TURN보다 항상 트래픽이 적거나 무조건 더 안정적이라는 검증 결과는 없다. 동일 영상을 여러 시청자에게 보내면 SFU도 시청자별 송신 트래픽을 부담한다. P2P의 직접 연결 비율, TURN 경유 비율, 화질·구독 정책에 따라 실제 비용이 달라진다. 선택 이유는 화면 공유의 다자 전달과 연결 관리를 SFU에 맡기는 데 있다.

## 논의에서 구분해야 했던 개념

대화의 `tun`은 이 문서에서 **TURN**을 뜻한다. OS의 TUN 가상 네트워크 장치와 구분한다.

| 구성 | 하는 일 | 이 구성만으로 해결되지 않는 일 |
| --- | --- | --- |
| 시그널링 | 세션 설명·미디어 조건·ICE 후보 등 연결 준비 정보를 상대와 교환 | 실제 영상 중계·방화벽 통과를 보장하지 않음 |
| STUN | NAT 밖에서 관찰되는 자신의 IP·포트를 알아내고 연결 확인·바인딩 유지에 활용 | 상대에게 후보를 전달하는 앱 시그널링이나 모든 NAT 통과를 대신하지 않음 |
| ICE | 후보 경로로 실제 통신을 시도하고 연결 가능한 경로를 선택 | 서버나 네트워크 정책이 차단한 경로를 무조건 열지 못함 |
| TURN | 직접 통신이 어려울 때 사용할 패킷 중계 경로 제공 | 프로젝터 사용 권한, 다자 미디어 구독 정책을 정하지 않음 |
| SFU | 게시된 미디어를 필요한 시청자에게 전달 | 브라우저에서 SFU까지의 네트워크 연결 가능성을 보장하지 않음 |

STUN은 NAT 통과의 구성 요소이며 단독 해결책이 아니다. ICE는 후보 교환과 연결 검사를 사용하고 TURN을 중계 후보로 사용할 수 있다. [STUN RFC 8489](https://www.rfc-editor.org/rfc/rfc8489.html), [ICE RFC 8445](https://www.rfc-editor.org/rfc/rfc8445.html), [TURN RFC 8656](https://www.rfc-editor.org/rfc/rfc8656.html)

포트포워딩을 수동 설정하지 않아도 외부로 보내는 패킷으로 NAT 매핑이 만들어지고 일정 시간 유지될 수 있다. 하지만 STUN 서버를 향한 매핑이 다른 목적지에서도 같다는 보장은 없고 필터링 정책도 다르다. 예를 들어 목적지에 따라 외부 포트가 달라지는 NAT에서는 STUN이 알려 준 주소만으로 상대 연결이 성립하지 않을 수 있다. 기업망의 UDP 차단도 별도 문제다. STUN의 바인딩 유지와 ICE 연결 검사가 필요한 이유다. [STUN RFC 8489](https://www.rfc-editor.org/rfc/rfc8489.html), [ICE RFC 8445](https://www.rfc-editor.org/rfc/rfc8445.html)

coturn은 STUN·TURN 서버의 기존 오픈소스 구현이다. 선택하면 제공되는 서버·컨테이너를 설정하는 작업이며 Spring으로 TURN 프로토콜을 직접 만드는 작업이 아니다. coturn은 자리하나의 프로젝터 권한이나 미디어 세션 시그널링 서버를 대신하지 않는다. LiveKit은 인증이 통합된 TURN 서버를 포함하므로 별도 coturn의 필요 여부는 M3에서 판단한다. [coturn 프로젝트](https://github.com/coturn/coturn), [LiveKit 내장 TURN](https://docs.livekit.io/transport/self-hosting/deployment/)

## CloudFront와 Nginx prefix로 영상도 보낼 수 있는가

HTTP·WebSocket 시그널링에는 요청 경로가 있으므로 경로별 프록시가 가능하다. 반면 일반적인 WebRTC 미디어의 ICE/UDP·ICE/TCP와 TURN/TLS는 HTTP의 `/path`를 전달하지 않는다. Nginx의 HTTP `location`으로 구분할 경로가 없다. TURN/TLS가 443을 사용해도 HTTPS 요청이 되는 것은 아니다. CloudFront의 WebSocket 지원 역시 HTTP Upgrade 경로에 대한 지원이다. [AWS WebSocket 동작](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/distribution-working-with.websockets.html), [LiveKit 포트 구분](https://docs.livekit.io/transport/self-hosting/ports-firewall/)

2026-11-13 논의에서는 CloudFront Behavior에 `/livekit` 경로를 추가하는 안을 검토했다. 영상 전달에는 브라우저가 도달할 수 있는 WebRTC 종단점이 필요하다. 현재 배치에서는 기존 CloudFront의 `/rtc`와 `/rtc/*`가 LiveKit 시그널링을 전달하고, 영상은 EC2로 직접 전달한다.

“SFU가 방화벽에 막힌다”는 말은 SFU라는 제품을 특별히 차단한다는 뜻이 아니다. 사용하는 프로토콜·목적지 포트·출발지 정책에 따라 허용 여부가 달라진다는 뜻이다. TURN과 HTTPS도 차단될 수 있다. TURN/TLS는 일부 제한된 망에서 연결 선택지를 늘릴 수 있지만 방화벽 통과를 보장하지 않는다. 지금 확보한 80·8080 허용만으로 M3 연결 성공을 단정하지 않는다.

## 2026-11-13 운영 포트 논의

브라우저 사용자에게 인바운드 포트포워딩을 설정하게 하는 설계는 아니다. 브라우저가 접속할 서버 종단점과 서버의 인바운드 허용 정책을 결정해야 한다. 브라우저가 쓰는 임시 로컬 포트 수와 서버에서 공개할 포트 수는 다른 질문이다.

LiveKit 기본값을 검토할 때 나온 번호는 다음과 같다. 전부 반드시 공개해야 한다는 목록은 아니며 활성화한 전송 방식에 따라 달라진다. [LiveKit 포트·방화벽 문서](https://docs.livekit.io/transport/self-hosting/ports-firewall/)

| 용도 | 기본 설정에서 검토한 값 | 현재 상태 |
| --- | --- | --- |
| API·WebSocket 시그널링 | TCP 7880, 보통 TLS 종료 프록시 뒤 | 미설정 |
| ICE/UDP | 50000–60000 범위 또는 UDP mux 7882 | 둘 중 사용할 방식·허용 정책 미정 |
| ICE/TCP | TCP 7881 | 사용 여부·실제 포트 미정 |
| 선택적 TURN | UDP 3478, TURN/TLS 설정 5349 또는 외부 443 구성 | 사용 여부·인증서·배치 미정 |

당시에는 “시그널링은 CloudFront 443, 영상은 EC2 8080”이라는 TCP 전용 예시도 검토했다. 실제 멀티플레이 배포에서는 Spring과 CloudFront 원본에 TCP 8080을 사용했다. 현재 LiveKit 배포는 EC2의 TCP 80·443을 별도로 사용한다. 미디어를 TCP로 전달할 때 패킷 손실과 재전송 대기가 시청 지연에 미치는 영향은 외부망에서 확인해야 한다.

## 2026-11-13에 남긴 M3 착수 항목

1. 동시 시청자·공유자 수, 화질·프레임률·오디오 범위와 허용 지연.
2. 새 EC2 공동 배치 여부, 허용 가능한 TCP·UDP 포트, TLS 종료·도메인·TURN fallback.
3. 환경과 모임 ID를 함께 사용하는 미디어 방 식별, 게시·구독 권한과 토큰 발급 책임.
4. 프로젝터 점유와 미디어 트랙의 일치: 공유자 퇴장·연결 끊김·가구 삭제·권한 회수 때 정리 규칙.
5. 새 입장자의 진행 중 공유 구독, 브라우저의 공유 중단, 재접속과 실패 안내.
6. 다른 실제 네트워크에서 연결 성공률·지연·대역폭·CPU 측정. TCP 전용이나 TURN 경유가 필요한 경우도 별도 확인.

이 항목을 확정하고 검증하기 전에는 현재 멀티플레이 배포 완료를 화면 공유 배포 완료로 확대하지 않는다.

## 2026-12-07 로컬 구현

realtime은 아지트 WebSocket으로 받은 요청에서 프로젝터 또는 좌석 점유 상태와 모임 권한을 검사하고 발표자·시청자에게 각각 LiveKit 접속 토큰을 발급한다. 발표자 브라우저는 화면 영상 한 트랙을 SFU에 게시한다. realtime은 LiveKit의 서명된 게시 이벤트를 받아 같은 방에 송출 시작을 알린다. 같은 방의 게스트·모임원·모임장은 각 공유의 시청 권한을 자동으로 요청한다. 두 사람이 동시에 송출하면 브라우저는 공유 ID별로 LiveKit에 접속해 각 화면 트랙을 해당 좌석의 맥북에 재생한다. 발표 중에 입장하면 입장 스냅샷에서 진행 중인 공유를 확인해 같은 절차로 구독한다. 명령별 권한, 60초 준비 기한과 종료 조건은 [실시간 계약 v1](../../../docs/clubhouse-realtime-contract-v1.md#프로젝터와-좌석-화면-공유)에 기록했다.

로컬 LiveKit은 같은 컴퓨터에서 사용할 루프백 주소를 미디어 후보로 제공한다. 1.13.10에서 시그널링 TCP 7880과 ICE/UDP 7882는 루프백에 바인딩하고 ICE/TCP 7881 리스너는 모든 인터페이스에서 연결을 받는다. [로컬 LiveKit 설정](../../realtime/livekit-local.yaml)

## 2026-12-07 공용 EC2 배포 설정

개발과 운영이 사용하는 기존 realtime EC2에 LiveKit을 Compose 서비스로 추가한다. `jarihana.com`의 CloudFront가 `/rtc`와 `/rtc/*`의 HTTPS/WSS를 받아 EC2 TCP 80을 통해 컨테이너의 HTTP 7880에 전달한다. 브라우저는 화면 영상을 EC2 공인 IPv4의 TCP 443으로 직접 전달한다. 초기 운영 구성은 인바운드 정책에 맞춰 ICE/TCP를 사용한다. Spring과 LiveKit 사이 관리 API·웹훅은 Docker 내부 네트워크에서 연결한다. TURN은 설정하지 않았다.

기존 CloudFront에 두 시그널링 경로를 추가하고 EC2에서 TCP 80·443 바인딩과 인바운드 조건을 확인한 뒤 저장소 변수로 LiveKit을 활성화한다. 실제 사용자 네트워크에서의 연결 품질과 Spring이 함께 실행되는 EC2의 수용량은 검증이 필요하다. [활성화 및 복원 절차](../../realtime/README.md#공용-ec2에서-화면-공유-켜기)

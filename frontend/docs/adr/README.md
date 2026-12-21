# 프론트엔드 ADR 목록

프론트엔드 기술 결정과 적용 상태를 이 목록에 기록한다. 백엔드 결정은
[백엔드 ADR 목록](../../../backend/docs/adr/README.md)에서 찾을 수 있다. ADR 번호는 영역별로
매기며, 다른 영역의 ADR을 참조할 때는 [저장소 컨벤션](../../../docs/repository-conventions.md)을 따른다.

## 기록된 결정

| 번호 | 제목 | 상태 |
| --- | --- | --- |
| 0001 | [프론트엔드 기술 스택](0001-frontend-toolchain.md) | 채택 |
| 0002 | [알림함과 Service 워커](0002-notification-inbox-and-service-worker.md) | 채택 |
| 0003 | [초대 이벤트와 사용자 식별](0003-invitation-events-and-user-identity.md) | 채택 |
| 0004 | [채팅을 모달로 열고 이벤트와 이력을 함께 관리한다](0004-chat-event-recovery.md) | 채택, 로컬 구현. 운영 적용 대기 |
| 0005 | [같은 브라우저의 오목 관전 탭을 함께 퇴장시킨다](0005-gomoku-observation-tab-leave.md) | 채택, 로컬 구현 / 운영 적용 대기 |
| 0006 | [아지트에서 브라우저가 거리를 계산하고 통화 트랙 구독을 유지한다](0006-nearby-media-subscriptions.md) | 채택, 로컬 검증 / 운영 적용 대기 |
| 0007 | [아지트 원격 아바타의 이동 시각과 화면 표시를 분리한다](0007-clubhouse-movement-interpolation.md) | 채택, 로컬 검증 / 운영 적용 대기 |

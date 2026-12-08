# API 엔드포인트 설계

> 상태: 저장소 최신 설계 기준
>
> 구현·테스트와 충돌하면 임의로 해석하지 않고 차이를 보고한다.

이 문서는 저장소에서 관리하는 활성 엔드포인트를 하나의 AI 맥락 문서로 정리한 것이다. 세부 요청, 응답, 오류는 Controller, 요청/응답 DTO, ErrorCode와 RestAssured 인수 테스트로 확인한다.

이 디렉터리는 API 엔드포인트의 전체 목록과 리소스별 상세 설계를 관리한다. 모든 엔드포인트는 [API 공통 설계](../common-contract.md)를 따르며, 상세 문서에는 엔드포인트 고유 내용만 둔다.

## 전체 목록

| 분류 | Method | Endpoint | 권한 | 설명 |
| --- | --- | --- | --- | --- |
| 회원 아바타 | `GET` | `/api/members/me/avatar` | `MEMBER` | [내 저장 외형 또는 기본형 조회](member-avatar.md) |
| 회원 아바타 | `PUT` | `/api/members/me/avatar` | `MEMBER` | 내 외형 전체 생성·교체 |
| 회원 아바타 | `DELETE` | `/api/members/me/avatar` | `MEMBER` | 저장 조합 삭제, 기본형 복귀 |
| 포인트 | `GET` | `/api/members/me/points` | `MEMBER` | 잔액, 처리 상태와 주간 한도 조회 |
| 포인트 | `GET` | `/api/members/me/points/transactions` | `MEMBER` | 본인 적립 내역 커서 조회 |
| 모임 공간 | `GET` | `/api/group-spaces/furniture-catalog` | `PUBLIC` | 가구별 표시·배치·상호작용 규칙, 기존 배치 표시용 비활성 가구, 휴대 소품 규칙 |
| 모임 공간 | `GET` | `/api/group-spaces/blueprints` | `PUBLIC` | 선택 가능한 기본 도면과 테마 카드 목록 |
| 모임 공간 | `GET` | `/api/group-spaces/blueprints/{templateKey}/default` | `PUBLIC` | 테마의 신규 기본 도면 버전과 geometry |
| 모임 공간 | `GET` | `/api/group-spaces/weather` | `PUBLIC` | 서울의 날씨 코드와 당일 일출·일몰, 이전 응답 여부 |
| 크리스마스 이벤트 | `GET` | `/api/groups/{groupId}/christmas-event` | `MEMBER + 현재 소속` | [선물 순위·수배 눈사람·트리 편지 현황](christmas-event.md) |
| 크리스마스 이벤트 | `POST` | `/api/groups/{groupId}/christmas-event/actions` | `MEMBER + 현재 소속` | [선물 발견·눈사람 지목·내 장식 저장과 제거](christmas-event.md) |
| 실시간 아지트 | `POST` | `/api/groups/{groupId}/space/join-token` | `MEMBER` | 현재 회원·모임에 한정된 60초 입장 토큰 |
| 공지 | `GET` | `/api/groups/{groupId}/announcements` | `PUBLIC + 공개 범위` | 모임 구성원 공개와 전체 공개 공지를 최신순으로 조회 |
| 공지 | `POST` | `/api/groups/{groupId}/announcements` | `LEADER` | 활동 중인 모임에 공개 범위를 지정해 공지 등록 |
| 공지 | `GET` | `/api/groups/{groupId}/announcements/{announcementId}` | `PUBLIC + 공개 범위` | 공개 범위를 확인해 공지 상세 조회 |
| 공지 | `PUT` | `/api/groups/{groupId}/announcements/{announcementId}` | `LEADER 또는 작성자` | 활동 중인 모임의 공지 수정 |
| 공지 | `DELETE` | `/api/groups/{groupId}/announcements/{announcementId}` | `LEADER 또는 작성자` | 알림 이력을 유지하고 공지를 숨김 |
| 채팅 | `GET` | `/api/chats` | `MEMBER` | 현재 소속 모임의 채팅 요약 |
| 채팅 | `GET` | `/api/groups/{groupId}/chat/messages` | `MEMBER + 현재 소속` | 과거 이력·이후 복구 |
| 채팅 | `POST` | `/api/groups/{groupId}/chat/messages` | `MEMBER + 현재 소속` | 멱등 메시지 저장 |
| 채팅 | `PUT` | `/api/groups/{groupId}/chat/read` | `MEMBER + 현재 소속` | 단조 읽음 갱신 |
| 채팅 | `GET Upgrade` | `/api/ws/chat` | `MEMBER` | 인증된 개인 STOMP 경로 |
| 채팅 활성 | `STOMP SEND` | `/app/presence/active` | `MEMBER` | 기존 채팅 소켓의 계정 활성 보고, 빈 본문 |
| 초대 | `POST` | `/api/groups/{groupId}/invitations` | `MEMBER + 현재 소속` | 활성 모임의 지정/공유 초대 발급과 요청 재시도 처리 |
| 초대 | `GET` | `/api/groups/{groupId}/invitation-candidates` | `MEMBER + 현재 소속` | 활성 모임의 지정 초대 후보를 제한된 회원 정보로 검색 |
| 초대 | `GET` | `/api/invitations/received` | `MEMBER` | 본인에게 온 지정 초대와 현재 상태 조회 |
| 초대 | `GET` | `/api/groups/{groupId}/invitations` | `MEMBER + 현재 소속` | 본인 발급 초대 또는 모든 구성원이 볼 수 있는 모임의 공유 링크 목록 |
| 초대 | `GET` | `/api/invitations/{invitationId}` | `MEMBER + 유형별 상세 권한` | 상태 조회와 권한 있는 공유 링크 재복사 |
| 초대 | `GET` | `/api/invitations/links/{token}` | `PUBLIC` | 공유 초대의 제한된 공개 미리보기 |
| 초대 | `PATCH` | `/api/invitations/{invitationId}/revoke` | `MEMBER + 현재 소속·유형별 취소 권한` | 초대와 미전송 푸시 작업 취소 |
| 초대 | `PATCH` | `/api/invitations/{invitationId}/decline` | `MEMBER + DIRECT 지정 대상` | 거절 상태 저장·알림 유지·재수락 차단 |
| 초대 | `POST` | `/api/invitations/{invitationId}/acceptances` | `MEMBER + 대상/토큰 자격` | 소속·수락 이력·기존 대기 신청 승인, 재수락은 기존 소속 반환 |
| 활동 기록 | `GET` | `/api/activity-posts` | `PUBLIC` | 숨김 처리되지 않은 사진 활동 기록을 활동 날짜 최신순으로 조회 |
| 활동 기록 | `GET` | `/api/groups/{groupId}/activity-posts` | `PUBLIC` | 그룹의 숨김 처리되지 않은 사진 활동 기록 조회 |
| 활동 기록 | `POST` | `/api/groups/{groupId}/activity-posts` | `MEMBER` | 활성 그룹 구성원의 사진 활동 기록 작성 |
| 활동 기록 | `PUT` | `/api/activity-posts/{postId}` | `MEMBER` | 작성자 또는 현재 모임장이 사진 활동 기록 수정 |
| 활동 기록 | `DELETE` | `/api/activity-posts/{postId}` | `MEMBER` | 작성자 또는 현재 모임장이 사진 활동 기록 숨김 |
| 활동 기록 | `GET` | `/api/activity-posts/{postId}/comments` | `PUBLIC` | 활동 기록 댓글을 작성 순서대로 조회 |
| 활동 기록 | `POST` | `/api/activity-posts/{postId}/comments` | `MEMBER` | 로그인 회원의 활동 기록 댓글 작성 |
| 활동 기록 | `DELETE` | `/api/activity-post-comments/{commentId}` | `MEMBER` | 댓글 작성자 또는 현재 모임장이 댓글 숨김 |
| 활동 기록 | `PUT` | `/api/activity-posts/{postId}/reactions/{emoji}` | `MEMBER` | 활동 기록에 하트 반응 추가 |
| 활동 기록 | `DELETE` | `/api/activity-posts/{postId}/reactions/{emoji}` | `MEMBER` | 활동 기록의 내 하트 반응 취소 |
| 활동 기록 | `PUT` | `/api/activity-post-comments/{commentId}/reactions/{emoji}` | `MEMBER` | 댓글에 하트 반응 추가 |
| 활동 기록 | `DELETE` | `/api/activity-post-comments/{commentId}/reactions/{emoji}` | `MEMBER` | 댓글의 내 하트 반응 취소 |
| 활동 기록 | `GET` | `/api/activity-posts/{postId}/reactions/{emoji}` | `PUBLIC` | 활동 기록에 하트를 남긴 회원 조회 |
| 활동 기록 | `GET` | `/api/activity-post-comments/{commentId}/reactions/{emoji}` | `PUBLIC` | 댓글에 하트를 남긴 회원 조회 |
| 자유게시판 | `GET` | `/api/proposals` | `PUBLIC` | 모임 제안을 최신순으로 조회, 분야 필터 지원 |
| 자유게시판 | `GET` | `/api/proposals/{proposalId}` | `PUBLIC` | 모임 제안 본문과 조건별 응답 인원 조회 |
| 자유게시판 | `POST` | `/api/proposals` | `MEMBER` | 모임 제안 작성 |
| 자유게시판 | `DELETE` | `/api/proposals/{proposalId}` | `MEMBER` | 제안한 회원이 모임 제안 숨김 |
| 자유게시판 | `PUT` | `/api/proposals/{proposalId}/interest` | `MEMBER` | 함께하고 싶어요 응답과 조건 저장 |
| 자유게시판 | `DELETE` | `/api/proposals/{proposalId}/interest` | `MEMBER` | 함께하고 싶어요 응답 취소 |
| 자유게시판 | `GET` | `/api/proposals/{proposalId}/comments` | `PUBLIC` | 모임 제안 코멘트를 작성 순서대로 조회 |
| 자유게시판 | `POST` | `/api/proposals/{proposalId}/comments` | `MEMBER` | 모임 제안 코멘트 작성 |
| 자유게시판 | `DELETE` | `/api/proposal-comments/{commentId}` | `MEMBER` | 코멘트 작성자 또는 제안한 회원이 코멘트 숨김 |
| 미니게임 | `GET` | `/api/events/pepero-day` | `PUBLIC` | 빼빼로데이 반 나누기 이벤트 진행 상태, 기간, 게임방으로 옮기는 시각, 서버 시각 |
| 미니게임 | `POST` | `/api/events/pepero-day/runs` | `MEMBER` | 진행 중인 이벤트의 순위 도전 판 시작, 횟수 제한 없음 |
| 미니게임 | `POST` | `/api/events/pepero-day/runs/{runId}/cuts` | `MEMBER + 본인 판` | 지금 차례 막대를 자르고 서버가 판정 |
| 미니게임 | `GET` | `/api/events/pepero-day/rankings` | `PUBLIC` | 회원별 가장 좋은 끝난 판으로 매긴 상위 50명과 내 순위 |
| 미니게임 | `POST` | `/api/games/stick-halving/runs` | `MEMBER` | 게임방으로 옮긴 반띵의 순위 도전 판 시작, 횟수 제한 없음 |
| 미니게임 | `POST` | `/api/games/stick-halving/runs/{runId}/cuts` | `MEMBER` | 게임방 판의 막대 자르기와 판정 |
| 미니게임 | `GET` | `/api/games/stick-halving/rankings` | `PUBLIC` | 게임방 판만으로 매긴 상위 50명과 내 순위 |
| 피드백 | `POST` | `/api/feedbacks` | `MEMBER` | 피드백 작성 |
| 가입 신청 | `GET` | `/api/groups/{groupId}/registrations/summary` | `LEADER` | 그룹의 미확인·처리 대기 신청 요약 조회 |
| 가입 신청 | `PATCH` | `/api/recruitments/{recruitmentId}/registrations/read` | `LEADER` | 확인한 마지막 신청까지 읽음 처리 |
| 가입 신청 | `GET` | `/api/recruitments/{recruitmentId}/registrations` | `LEADER` | 모집 공고 신청자 목록 조회 |
| 가입 신청 | `POST` | `/api/recruitments/{recruitmentId}/registrations` | `MEMBER` | 모집 공고에 가입 신청 |
| 가입 신청 | `DELETE` | `/api/recruitments/{recruitmentId}/registrations/{registrationId}` | `MEMBER` | 내 대기 중 가입 신청 철회 |
| 가입 신청 | `PATCH` | `/api/recruitments/{recruitmentId}/registrations/{registrationId}` | `LEADER` | 가입 신청 승인·미승인 |
| 가입 신청 | `GET` | `/api/registrations?applicant=me` | `MEMBER` | 내 가입 신청 목록 조회 |
| 그룹 | `GET` | `/api/groups` | `PUBLIC` | 그룹 목록 조회 — 관계·상태·유형 필터 지원 |
| 홈 | `GET` | `/api/home` | `PUBLIC` | 오늘 세션·모집 중·종료 모임의 초기 목록 조회 |
| 그룹 | `POST` | `/api/groups` | `MEMBER` | 그룹 개설 |
| 그룹 | `DELETE` | `/api/groups/{groupId}` | `LEADER` | 생성 후 24시간 이내 그룹 삭제 |
| 그룹 | `GET` | `/api/groups/{groupId}` | `PUBLIC` | 그룹 상세 조회 |
| 공유 미리보기 | `GET` | `/api/share/groups/{groupId}` | `PUBLIC` | 그룹별 Open Graph/Twitter 메타데이터 HTML 반환 |
| 그룹 | `PATCH` | `/api/groups/{groupId}` | `LEADER` | 생성 후 24시간이 지난 그룹 종료 |
| 그룹 | `PUT` | `/api/groups/{groupId}` | `LEADER` | 그룹 기본 정보 전체 교체 |
| 그룹 | `DELETE` | `/api/groups/{groupId}/recurring-schedule` | `LEADER` | 동아리·스터디를 유동적 일정으로 변경 |
| 그룹 | `PUT` | `/api/groups/{groupId}/recurring-schedule` | `LEADER` | 동아리·스터디 반복 일정 등록 또는 교체 |
| 그룹 | `PUT` | `/api/groups/{groupId}/session-schedule` | `LEADER` | 세션 일정 교체 |
| 그룹 달력 | `GET` | `/api/groups/{groupId}/calendar` | `PUBLIC` | 모임 일정 제목·날짜·시각 조회 |
| 그룹 달력 | `GET` | `/api/groups/{groupId}/calendar/schedule-details` | `MEMBER` | 정기·세션 일정의 당시 장소 조회 |
| 그룹 달력 | `PUT` | `/api/groups/{groupId}/calendar/settings` | `LEADER` | 정기·세션 일정의 달력 표시 설정 |
| 그룹 달력 | `POST` | `/api/groups/{groupId}/events` | `LEADER` | 개별 일정 등록 |
| 그룹 달력 | `GET` | `/api/groups/{groupId}/events/{eventId}` | `MEMBER` | 개별 일정 상세 조회 |
| 그룹 달력 | `PUT` | `/api/groups/{groupId}/events/{eventId}` | `LEADER` | 개별 일정 수정 |
| 그룹 달력 | `DELETE` | `/api/groups/{groupId}/events/{eventId}` | `LEADER` | 개별 일정 삭제 |
| 그룹 달력 | `POST` | `/api/groups/{groupId}/recurring-schedule/series` | `LEADER` | 첫 정기 규칙 등록 |
| 그룹 달력 | `GET` | `/api/groups/{groupId}/recurring-schedule/manage` | `LEADER` | 현재 정기 일정 관리 정보 조회 |
| 그룹 달력 | `GET` | `/api/groups/{groupId}/recurring-schedule/periods/{periodId}` | `LEADER` | 선택한 회차에 적용된 정기 규칙 조회 |
| 그룹 달력 | `PUT` | `/api/groups/{groupId}/recurring-schedule/scoped` | `LEADER` | 정기 규칙 변경 범위 적용 |
| 그룹 달력 | `DELETE` | `/api/groups/{groupId}/recurring-schedule/scoped` | `LEADER` | 정기 규칙 변경 범위 삭제 |
| 그룹 달력 | `POST` | `/api/groups/{groupId}/recurring-schedule/occurrences` | `LEADER` | 반복 정기 모임의 한 회차 수정 |
| 그룹 달력 | `DELETE` | `/api/groups/{groupId}/recurring-schedule/occurrences` | `LEADER` | 반복 정기 모임의 한 회차 숨김 |
| 그룹 달력 | `PUT` | `/api/groups/{groupId}/recurring-schedule/periods/{periodId}` | `LEADER` | 구버전 화면 요청 거절 |
| 그룹 달력 | `PUT` | `/api/groups/{groupId}/recurring-schedule/calendar-range` | `LEADER` | 정기 일정 전체 표시 기간 수정 |
| 그룹 구성원 | `GET` | `/api/groups/{groupId}/members` | `PUBLIC` | 그룹 구성원 목록 조회 |
| 그룹 구성원 | `PUT` | `/api/groups/{groupId}/leader` | `LEADER` | 모임장 역할 위임 |
| 모집 공고 | `GET` | `/api/groups/{groupId}/recruitments` | `PUBLIC` | 그룹의 모집 공고 이력 조회 |
| 모집 공고 | `POST` | `/api/groups/{groupId}/recruitments` | `LEADER` | 새 모집 공고 등록 |
| 모집 공고 | `GET` | `/api/groups/{groupId}/recruitments/{recruitmentId}` | `PUBLIC` | 모집 공고 상세 조회 |
| 모집 공고 | `PUT` | `/api/groups/{groupId}/recruitments/{recruitmentId}` | `LEADER` | 현재 모집의 기간·정원·승인 방식 수정 |
| 모집 공고 | `PATCH` | `/api/groups/{groupId}/recruitments/{recruitmentId}` | `LEADER` | 모집 공고 조기 마감 |
| 이미지 | `POST` | `/api/image-uploads` | `MEMBER` | 이미지 업로드 리소스 생성 |
| 이미지 | `GET` | `/api/images/{imageKey}` | 연결 이미지: `PUBLIC`, 임시 이미지: 업로더 | 이미지 접근을 판정한 뒤 CDN 서명 URL로 리다이렉트 |
| 인증·회원 | `POST` | `/api/auth/logout` | `AUTH` | 가입 세션 또는 Refresh Token 무효화 |
| 인증·회원 | `POST` | `/api/auth/refresh` | `PUBLIC` | Access Token 재발급 |
| 인증·회원 | `POST` | `/api/members` | `AUTH` | 회원 가입 완료 |
| 인증·회원 | `GET` | `/api/members/me` | `AUTH` | 내 정보와 가입 완료 여부 조회 |
| 인증·회원 | `GET` | `/api/members/me/signup-avatar` | 가입 세션 | 본인에게 연결된 가입 아바타 추천 조회 |
| 인증·회원 | `GET` | `/api/oauth/github/callback` | `PUBLIC` | GitHub OAuth 콜백 처리 |
| 알림함 | `GET` | `/api/notifications` | `MEMBER` | 본인 알림 목록 조회 |
| 알림함 | `GET` | `/api/notifications/{id}` | `MEMBER` | 본인 알림과 이동 대상 조회 |
| 알림함 | `GET` | `/api/notifications/unread-count` | `MEMBER` | 안 읽은 알림 수 |
| 알림함 | `PATCH` | `/api/notifications/{id}/read` | `MEMBER` | 개별 읽음 |
| 알림함 | `PATCH` | `/api/notifications/read-all` | `MEMBER` | 전체 읽음 |
| 알림함 | `DELETE` | `/api/notifications/{id}` | `MEMBER` | 개별 삭제와 미완료 전송 취소 |
| 웹푸시 | `GET` | `/api/push-config` | `MEMBER` | 사용 가능 여부와 VAPID 공개키 |
| 웹푸시 | `GET` | `/api/push-subscriptions` | `MEMBER` | 본인의 브라우저 연결 목록 |
| 웹푸시 | `POST` | `/api/push-subscriptions` | `MEMBER` | 현재 브라우저 구독 등록·갱신 |
| 웹푸시 | `DELETE` | `/api/push-subscriptions/{id}` | `MEMBER` | 구독 해제와 과거 연결의 미완료 전송 취소 |
| 웹푸시 | `GET` | `/api/notifications/{id}/push-content` | `MEMBER` | 본인 알림·활성 구독·현재 연결 버전 검증 후 내용 조회 |
| 오목 | `GET` | `/api/games/gomoku/rooms` | `PUBLIC` | 공개 대기방 목록과 방장 이름 검색 |
| 오목 | `GET` | `/api/games/gomoku/rooms/me` | `MEMBER` | 현재 참여 방 조회 |
| 오목 | `POST` | `/api/games/gomoku/rooms` | `MEMBER` | 방 생성과 방장 자리 확보 |
| 오목 | `POST` | `/api/games/gomoku/rooms/{id}/join` | `MEMBER + 공개 범위/토큰 검증` | 빈 손님 자리 참여 |
| 오목 | `GET` | `/api/games/gomoku/rooms/{id}` | `MEMBER + 참가자` | 현재 방/판 스냅샷 조회 |
| 오목 | `PUT` | `/api/games/gomoku/rooms/{id}/ready` | `MEMBER + 참가자` | 다음 판 준비/취소 |
| 오목 | `POST` | `/api/games/gomoku/rooms/{id}/start` | `MEMBER + 방장` | 두 사람 준비 후 대국 시작 |
| 오목 | `POST` | `/api/games/gomoku/rooms/{id}/moves` | `MEMBER + 참가자/현재 차례` | 멱등 착수 |
| 오목 | `POST` | `/api/games/gomoku/rooms/{id}/resign` | `MEMBER + 참가자` | 현재 판 기권 |
| 오목 | `POST` | `/api/games/gomoku/rooms/{id}/leave` | `MEMBER + 참가자` | 실제 퇴장과 좌석 해제 |
| 오목 | `POST` | `/api/games/gomoku/rooms/{id}/invite` | `MEMBER + 대기방 참가자` | 초대 토큰 발급/회전 |
| 오목 | `GET` | `/api/games/gomoku/invitations/{token}` | `PUBLIC` | 초대 링크의 제한된 미리보기 |
| 오목 | `GET` | `/api/games/gomoku/rooms/{id}/events` | `MEMBER + 참가자` | SSE 전체 스냅샷 구독 |
| 오목 | `GET` | `/api/games/gomoku/history/me/summary` | `MEMBER` | 본인 총 대국, 승/패/무와 승률 |
| 오목 | `GET` | `/api/games/gomoku/history/me` | `MEMBER` | 본인 완료 대전기록 커서 조회 |
| 오목 | `GET` | `/api/games/gomoku/ranking` | `MEMBER` | 누적 승수 랭킹과 내 순위 |
| 의자 쌓기 | `GET` | `/api/games/chair-stack/runs/current` | `PUBLIC` | 현재 판, 최고 기록 조회, 게스트 쿠키 발급 |
| 의자 쌓기 | `POST` | `/api/games/chair-stack/runs` | `PUBLIC + 플레이어 확인` | 새 판 시작 |
| 의자 쌓기 | `POST` | `/api/games/chair-stack/drops` | `PUBLIC + 판 소유자` | 착지와 전체 균형 판정 |
| 의자 쌓기 | `GET` | `/api/games/chair-stack/rankings` | `PUBLIC` | 전체 랭킹과 내 순위 조회 |
| 리듬 작살 | `POST` | `/api/games/rhythm-harpoon/challenges` | `MEMBER` | 공식 도전 생성과 시드 발급 |
| 리듬 작살 | `POST` | `/api/games/rhythm-harpoon/challenges/{id}/start` | `MEMBER + 본인` | 실제 경과 시간 기준 시각 기록 |
| 리듬 작살 | `POST` | `/api/games/rhythm-harpoon/challenges/{id}/batches` | `MEMBER + 본인` | 입력 묶음으로 점수 재계산, 실시간 진행 검사 |
| 리듬 작살 | `POST` | `/api/games/rhythm-harpoon/challenges/{id}/abandon` | `MEMBER + 본인` | 이탈한 도전 무효 처리 |
| 리듬 작살 | `GET` | `/api/games/rhythm-harpoon/rankings` | `MEMBER` | 난이도별 회원 최고 기록 랭킹과 내 순위 |
| 리듬 대전 | `GET` | `/api/games/rhythm-battle/rooms` | `MEMBER` | 상대를 기다리는 공개 방 목록 |
| 리듬 대전 | `GET` | `/api/games/rhythm-battle/rooms/me` | `MEMBER` | 현재 참여 방 조회 |
| 리듬 대전 | `POST` | `/api/games/rhythm-battle/rooms` | `MEMBER` | 방 생성(공개 여부, 난이도)과 방장 자리 확보 |
| 리듬 대전 | `POST` | `/api/games/rhythm-battle/rooms/{id}/join` | `MEMBER + 공개 범위/토큰 검증` | 빈 손님 자리 참여 |
| 리듬 대전 | `GET` | `/api/games/rhythm-battle/rooms/{id}` | `MEMBER + 참가자` | 방과 지금 판의 두 사람 진행 조회 |
| 리듬 대전 | `PUT` | `/api/games/rhythm-battle/rooms/{id}/ready` | `MEMBER + 참가자` | 다음 판 준비/취소와 내 배속 |
| 리듬 대전 | `POST` | `/api/games/rhythm-battle/rooms/{id}/start` | `MEMBER + 방장` | 시드와 공통 시작 시각을 정해 판 시작 |
| 리듬 대전 | `POST` | `/api/games/rhythm-battle/rooms/{id}/batches` | `MEMBER + 참가자` | 입력 묶음으로 내 판 재계산과 승패 판정 |
| 리듬 대전 | `POST` | `/api/games/rhythm-battle/rooms/{id}/forfeit` | `MEMBER + 참가자` | 현재 판 기권 |
| 리듬 대전 | `POST` | `/api/games/rhythm-battle/rooms/{id}/leave` | `MEMBER + 참가자` | 퇴장과 좌석 해제 |
| 리듬 대전 | `POST` | `/api/games/rhythm-battle/rooms/{id}/invite` | `MEMBER + 대기방 참가자` | 초대 토큰 발급/회전 |
| 리듬 대전 | `GET` | `/api/games/rhythm-battle/invitations/{token}` | `MEMBER` | 초대한 방 미리보기 |
| 리듬 대전 | `GET` | `/api/games/rhythm-battle/rooms/{id}/chat/messages` | `MEMBER + 참가자` | 방 채팅 최근 기록 |
| 리듬 대전 | `POST` | `/api/games/rhythm-battle/rooms/{id}/chat/messages` | `MEMBER + 참가자` | 멱등 채팅 전송 |
| 리듬 대전 | `GET` | `/api/games/rhythm-battle/rooms/{id}/events` | `MEMBER + 참가자` | SSE 방 모습, 입력 묶음, 채팅 구독 |
| 리듬 대전 | `GET` | `/api/games/rhythm-battle/ranking` | `MEMBER` | 누적 승수 랭킹과 내 순위 |
| 리듬 대전 | `GET` | `/api/games/rhythm-battle/history/me/summary` | `MEMBER` | 본인 승/패/무 |

## 상세 문서

### 활성 API 상세

| 분류 | 문서 | 내용 |
| --- | --- | --- |
| 포인트 | [points.md](points.md) | 잔액, 주간 한도와 적립 내역 |
| 공지 | [announcements.md](announcements.md) | 공개 범위, 공지 등록·목록·상세 조회와 알림 |
| 오목 | [gomoku.md](gomoku.md) | 공개 목록/검색, 방 생성/참가/대국, 초대와 SSE 스냅샷 |
| 의자 쌓기 | [chair-stack.md](chair-stack.md) | 게스트와 회원의 게임 진행 및 공개 랭킹 |
| 리듬 작살 | [rhythm-harpoon.md](rhythm-harpoon.md) | 공식 도전 생성/시작/입력 묶음/이탈, 서버 재계산과 난이도별 랭킹 |
| 리듬 대전 | [rhythm-battle.md](rhythm-battle.md) | 1:1 대전 방, 준비/시작, 입력 묶음 재계산과 승패 판정, 초대, 채팅, SSE, 승수 랭킹 |
| 채팅 | [chats.md](chats.md) | 영속 메시지·읽음·복구·개인 WebSocket 경로 |
| 초대 | [invitations.md](invitations.md) | 발급·회원 후보·수신/발급 목록·상세·공개 미리보기·취소·거절·수락·대기 신청 승인 |
| 피드백 | [feedbacks.md](feedbacks.md) | 피드백 작성 |
| 인증·회원 | [auth-members.md](auth-members.md) | 인증과 회원 엔드포인트 |
| 그룹 | [groups.md](groups.md) | 그룹과 일정 엔드포인트 |
| 그룹 달력 | [group-calendar.md](group-calendar.md) | 공개 달력 조회, 개별 일정, 정기 규칙 이력·관리 |
| 모집 공고 | [recruitments.md](recruitments.md) | 모집 공고 엔드포인트 |
| 가입 신청 | [registrations.md](registrations.md) | 가입 신청 엔드포인트 |
| 그룹 구성원 | [group-members.md](group-members.md) | 그룹 구성원 엔드포인트 |
| 이미지 | [images.md](images.md) | 이미지 업로드·접근 엔드포인트 |
| 활동 기록 | [activity-posts.md](activity-posts.md) | 사진 활동 기록 조회, 작성, 수정, 숨김과 댓글, 하트 반응 |
| 자유게시판 | [proposals.md](proposals.md) | 모임 제안 조회, 작성, 숨김과 함께하고 싶어요 응답, 코멘트 |
| 미니게임 | [minigames.md](minigames.md) | 빼빼로데이 반 나누기 이벤트 상태, 순위 도전 판 시작과 막대 판정, 순위 |
| 공유 미리보기 | [share-preview.md](share-preview.md) | 그룹 공유 미리보기 HTML 엔드포인트 |
| 알림함·웹푸시 | [notifications.md](notifications.md) | 알림함·구독·푸시 내용 조회·로그아웃 호환 확장 |

## 스파링

[스파링 API](sparrings.md): 공개 주제/의견 조회, 회원 주제 등록·편 선택·의견 전송,
진영별 장식 아바타, SSE 메시지 스냅샷·추가분과 투표 집계. [OpenAPI](../../../openapi/sparring.yaml)

- [오목 게임방 채팅](gomoku-chat.md): 입장 회차와 메시지 순번, REST 복구, SSE 알림 계약

- [오목 관전](gomoku-observation.md): 관전 입장/종료, 조회 권한과 접속 인원수

- [상점 구매](shop.md): 공개 상품 설정, 회원 잔액·보유 조회, 원자적 구매·차감과 재시도.

## 아지트

- [모임 공간](group-space.md) — 공개 배치 조회, 멤버 원본 조회와 모임장 저장
- [실시간 아지트](group-space-realtime.md) — 입장 토큰 발급
- [모임 음악](group-music.md) — 공개 음악과 서버 기준 재생 타임라인, 모임장 설정

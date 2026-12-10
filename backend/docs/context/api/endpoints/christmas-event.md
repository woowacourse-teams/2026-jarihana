# 모임 크리스마스 이벤트

각 모임의 크리스마스 이벤트 기록은 `group_christmas_action` 테이블에 `group_id`와 `event_key=christmas-2026`으로 저장한다. 활동 중인 모임의 현재 구성원이 조회하고 참여할 수 있다. 인증은 공통 Access Token 쿠키를 사용하며 변경 요청은 CSRF 검증을 따른다.

## 이벤트 현황

`GET /api/groups/{groupId}/christmas-event`

응답은 200이며 `Cache-Control: no-store`를 포함한다. `data`는 다음 형태다.

```json
{
  "myGiftIds": ["gift-1"],
  "giftRanking": [{"memberId": 1, "nickname": "산타", "count": 1, "rank": 1, "giftIds": ["gift-1"]}],
  "snowmanWinner": null,
  "snowmanWinners": {"snowman-wanted-hat": {"memberId": 2, "nickname": "루돌프"}},
  "ornaments": [{"memberId": 1, "author": "산타", "slot": "r4-01", "type": "bell", "message": "메리 크리스마스"}]
}
```

현황은 모임의 제한된 게임 상태 전체를 반환한다. 순위는 발견 개수 내림차순, 같은 개수에서는 마지막 선물을 발견한 시각과 저장 ID 오름차순이다. 발견 기록이 있는 회원만 순위에 포함된다. 모임에서 나간 회원의 기록도 남으며 이름은 회원의 현재 크루명으로 표시한다.

각 순위 항목의 `giftIds`는 해당 모임에서 그 회원이 찾은 선물 ID를 발견 시각과 저장 ID 오름차순으로 제공한다. 같은 선물의 재발견은 목록에 추가되지 않는다. 현황판은 이 목록으로 크루별 발견한 상자를 표시하고 상자별 발견 인원을 집계할 수 있다.

`snowmanWinners`는 발견 완료한 대상만 눈사람 ID로 묶어 최초 발견자를 반환한다. 발견 기록이 없으면 빈 객체다. 기존 클라이언트용 `snowmanWinner`에는 `snowman-wanted`의 최초 발견자만 담긴다.

## 이벤트 행동

`POST /api/groups/{groupId}/christmas-event/actions`

| type | 추가 입력 | 처리 결과 |
| --- | --- | --- |
| `FIND_GIFT` | `targetId`가 `gift-1`부터 `gift-40`. `gift-21`부터는 모임의 크리스마스 도면에 배치된 ID만 허용 | 모임의 최초 발견 `GIFT_FOUND`, 모임에서 이미 발견됨 `GIFT_ALREADY_FOUND` |
| `CHECK_SNOWMAN` | `targetId`가 `snowman-`으로 시작하는 영문 소문자·숫자·하이픈 ID, 접두사 뒤 1~40자 | 해당 수배 대상의 첫 발견 `SNOWMAN_WON`, 이미 발견 `SNOWMAN_ALREADY_FOUND`, 수배 대상 외 ID `SNOWMAN_WRONG` |
| `SAVE_ORNAMENT` | `ornament` | 등록·수정 `ORNAMENT_SAVED` |
| `REMOVE_ORNAMENT` | 없음 | 본인의 장식 제거 `ORNAMENT_REMOVED` |

```json
{
  "type": "SAVE_ORNAMENT",
  "ornament": {"slot": "r4-01", "type": "bell", "message": "함께해 줘서 고마워요!"}
}
```

`ornament.type`은 `bell`, `cane`, `lantern`, `gift`, `light`, `bauble`, `star`, `gingerbread`, `wreath`, `stocking`, `snowflake`, `letter` 중 하나다. 편지 자체를 장식으로 다는 `letter`는 `message`가 필요하다. 다른 장식에서는 생략할 수 있다. `message`는 앞뒤 공백을 제거한 뒤 최대 120자이며 줄바꿈을 보존한다. `slot`은 `r{행}-{두 자리 위치}`이며 1~8행의 자리 수는 각각 18, 17, 16, 14, 12, 9, 7, 3개다. 선물 발견 여부는 등록 조건에 포함하지 않는다.

응답은 200이며 `data`에 `{ "state": <이벤트 현황>, "outcome": <처리 결과> }`를 반환한다. 상태는 행동 트랜잭션이 완료된 뒤 재조회한다. 다른 회원의 행동이 함께 보일 수 있다. 변경 대상 회원은 로그인 정보에서 결정하며 요청으로 지정하지 않는다.

모임 행 잠금으로 행동을 순서대로 처리한다. 모임에서 이미 발견된 선물을 열면 새 발견 기록과 폭죽 알림을 생성하지 않는다. 수배 눈사람은 모임에서 대상별 최초 발견자를 한 명 기록한다. 장식은 회원마다 한 개이며 다른 회원의 활성 장식과 같은 가지를 사용할 수 없다. 장식 제거는 같은 행에 삭제 시각을 기록하고 다시 달면 복원한다. 이벤트 테이블의 고유 제약은 회원별 행동, 눈사람별 최초 발견과 활성 가지의 중복을 막는다.

## 오류

| HTTP | 코드 | 상황 |
| --- | --- | --- |
| 400 | `INVALID_PARAMETER` | 지원하지 않는 행동, 대상 ID, 가지·장식 종류, 빈 편지 장식, 120자를 넘긴 편지, 행동과 맞지 않는 입력 |
| 401 | `UNAUTHENTICATED` | 로그인 정보 없음 |
| 403 | `GROUP_ACCESS_DENIED` | 현재 모임 구성원이 아님 |
| 404 | `GROUP_NOT_FOUND` | 모임이 없음 |
| 409 | `GROUP_ENDED` | 종료된 모임 |
| 409 | `REQUEST_CONFLICT` | 다른 회원의 장식이 같은 가지를 차지함 |

## 맵 연결

새 도면의 위치는 프론트엔드 배치 설정에서 결정한다. 추가 수배 대상은 모임에 저장된 `startrack-christmas` 도면의 `geometry.christmasEvent.snowmen`에 `snowman-wanted-<이름>` ID와 `wantedPoster` 객체를 함께 설정한다. 이름은 영문 소문자 또는 숫자로 시작하며 영문 소문자·숫자·하이픈 1~25자다. API는 이 도면의 추가 수배 대상 ID와 기존 `snowman-wanted`를 발견 대상으로 인정한다. 같은 대상 ID를 유지하면 위치를 옮긴 뒤에도 발견 기록을 계속 읽을 수 있다. 결과는 클라이언트의 발견 요청을 받아 저장하며 이동 거리나 시야를 서버에서 재현하지 않는다. 게임 기록은 서비스 포인트 지급과 연결하지 않는다.

## 검증

`ChristmasEventAcceptanceTest`가 실제 HTTP에서 모임별 기록 분리, 중복 발견, 동시 수배 최초발견, 장식 저장·이동·제거·복원, 가지 충돌, 입력과 접근 검증을 확인한다.

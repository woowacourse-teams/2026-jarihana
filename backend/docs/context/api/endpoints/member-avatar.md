# 회원 아바타

본인 계정의 입체 캐릭터 파츠 설정이다. 기존 GitHub 프로필 사진 `avatarUrl`과 별도다.
본인 계정의 조회와 수정 경로를 제공한다. 공개 토론에서 표시하는 외형의 조회 범위는 [스파링 API](sparrings.md)를 따른다.

## GET `/api/members/me/avatar`

가입 완료 회원의 Access Token이 필요하다. 가입 세션만으로는 사용할 수 없다.
`200` 공통 성공 봉투의 `data`:

```json
{
  "customized": false,
  "appearance": {
    "version": 1, "hair": "bald", "skin": "warm", "hairColor": "ink",
    "face": "round", "eyes": "dot", "eyebrows": "straight", "nose": "small",
    "mouth": "flat", "glasses": "none", "outfit": "cream",
    "shoes": "sneakers", "shoeColor": "white", "hat": "none", "hatColor": "ink",
    "bag": "none", "bagColor": "ink", "handheld": "none"
  }
}
```

저장 전과 삭제 후에는 위 기본형을 반환하며 조회로 행을 생성하지 않는다.
저장 후에는 `customized: true`와 저장한 파츠를 반환한다. 상세 꾸미기를 저장했다면 `appearance.details`에도 저장값이 포함된다.

## PUT `/api/members/me/avatar`

인증 및 CSRF 검증 후 생성·전체 교체한다. 요청은 `{ "expectedMemberId": 123, "appearance": { ... } }`이다.
`expectedMemberId`는 편집 화면을 열었을 때의 회원 ID를 양의 정수로 보낸다.
`appearance`는 아래 필드를 사용한다. 성공은 본문 없는 `204`이며 재조회로 저장값을 확인한다.
동일한 요청을 반복해도 회원당 한 행만 유지한다. 일부만 보내는 PATCH는 제공하지 않는다.

| 필드 | 허용 값 |
| --- | --- |
| version | JSON 정수 `1` |
| hair | `AvatarCatalog.HAIR`에 등록된 헤어 스타일 |
| skin | pearl, warm, tan, deep |
| hairColor | ink, chestnut, copper, silver |
| face | round, oval, wide, mascot, softTaper |
| eyes | round, slim, dot |
| eyebrows | arched, straight, bold |
| nose | round, small, wide |
| mouth | smile, flat, open |
| glasses | none, round, square, sunglasses, slimOval, uprightRound, thickRound |
| outfit | mint, coral, cream, navy, lilac, ochre |
| shoes | sneakers, slipOn, highTop, loafer, panelSlipOn, stripedSlipOn |
| shoeColor | white, ink, mint, coral |
| hat | none, cap, bucket, beanie, beret, sideCap, lowBeanie |
| hatColor | ink, cream, mint, coral, navy |
| bag | none, backpack, crossbody, shoulder, hipPouch, berryPouch |
| bagColor | ink, cream, mint, coral, navy |
| handheld | none, hotCoffee, icedCoffee, book, laptop, phone |
| details | 아래 상세 꾸미기 객체. 생략 또는 null은 상세 꾸미기가 없는 조합 |

신발 필드가 없던 버전 1 요청과의 호환성을 위해 `shoes` 생략·null은 `sneakers`,
`shoeColor` 생략·null은 `white`로 저장한다.
`hat` 생략·null은 `none`, `hatColor` 생략·null은 `ink`로 저장한다. 모자와 안경은 독립적으로 선택한다.
`bag` 생략·null은 `none`, `bagColor` 생략·null은 `ink`, `handheld` 생략·null은 `none`으로 저장한다.
허용되지 않은 파츠 값, 필수 파츠의 누락·null, 문자열이나 소수 버전, 정의되지 않은 외형 필드는 `400 INVALID_PARAMETER`로 거부한다.
대상 회원은 인증 정보로만 정한다.

### 상세 꾸미기

`details` 아래 각 항목은 선택이다. 모든 상세 꾸미기 값을 지우려면 전체 교체 요청에서 `details`를 생략하거나 `null`을 보낸다.

| 항목 | 저장하는 설정 |
| --- | --- |
| colors | 피부, 머리 구역, 옷, 신발, 소품 등의 색 |
| bodyFinish | 몸 색감의 질감 강도 |
| face | 등록된 표정과 눈·눈썹·입 등의 모양, 크기, 색, 얼굴 브러시. `null`이면 기본 표정 |
| earExposure | 귀가 드러나는 방향 |
| hairDesign | 일부 헤어 스타일의 곡선, 끝 모양과 길이 |
| scar | 등록된 흉터 스타일, 좌우 방향, 크기와 색 |
| outfit | 옷 종류와 재단, 소매, 깃, 여밈, 무늬, 상의 프린트 |
| items | 등록된 소품과 부착 슬롯, 크기와 색 |

가령 기본 파츠에 `"details": {"colors":{"top":"#228451"},"face":{"mouthShape":"v"},"outfit":{"shape":"tee"}}`를 추가해 저장한다.
색은 `#RRGGBB` 형식이다. 프린트 문구는 한글·영문·숫자·공백·마침표·하이픈을 최대 12자 사용한다.
얼굴 브러시는 최대 80획, 획당 240점, 얼굴당 총 2,048점이다. 각 점의 좌표는 0과 1 사이다.
소품은 최대 10개이며 같은 ID나 부착 슬롯을 두 번 사용할 수 없다.
검증 기준인 개별 옵션과 숫자 범위는 `AvatarDetails`에 정의한다. 자세, 외부 자산 주소, 임의 모델은 저장 대상에서 제외한다.

## DELETE `/api/members/me/avatar?expectedMemberId=123`

인증 및 CSRF 검증 후 저장한 조합을 물리적으로 삭제한다. 성공은 본문 없는 `204`다.
미생성·이미 삭제된 경우도 같은 응답이다. 이후 GET은 기본형을 반환한다.
저장·삭제는 같은 회원 행의 잠금으로 직렬화하며 마지막 완료된 명령이 최종 모습이다.

저장·삭제 대상은 인증된 회원으로 정한다. 편집 시점의 `expectedMemberId`가 인증된 회원 ID와 다르면 변경 전에
`409 ACCOUNT_CHANGED`를 반환한다. `expectedMemberId`가 없거나 올바른 양의 정수가 아니면 `400 INVALID_PARAMETER`를 반환한다.

미인증·존재하지 않는 회원은 `401 UNAUTHENTICATED`, CSRF 실패는 기존 공통 `403` 계약을 따른다.

## 저장과 배포

`V39__member_avatar.sql`은 기본 파츠 컬럼을 만든다.
기존 `member` 컬럼과 프로필 응답은 유지하고 회원당 하나의 PK/FK·삭제 연쇄 정리를 둔다.
파츠 컬럼에는 NOT NULL을 두고 허용 값과 누락 확장 파츠의 기본값은 `AvatarCatalog`에서 관리한다.
생성 입력은 `Map<AvatarCatalog, String>`으로 파츠 종류를 명시한다. 모자 색과 가방 색을 같은 위치 기반 인자로 넘기지 않는다.
`V53__member_avatar_details.sql`은 `details`를 nullable JSONB로 추가하고 긴 헤어 스타일 ID를 저장하도록 `hair`를 VARCHAR(24)로 확장한다. 이 마이그레이션으로 기존 회원의 외형이 변경되지 않는다.
도메인 검증을 우회한 직접 SQL은 허용 값 검증을 받지 않는다.

이 PR의 이전 V20~V23 아바타 파일은 공유 환경 미배포 상태에서 통합했다.
포인트 [#589](https://github.com/woowacourse-teams/2026-jarihana/pull/589)의 V33과 공지 재전송 [#602](https://github.com/woowacourse-teams/2026-jarihana/pull/602)의 V34·V35, 상점 [#590](https://github.com/woowacourse-teams/2026-jarihana/pull/590)의 V36·V37, 리듬 작살 번외 난이도 [#614](https://github.com/woowacourse-teams/2026-jarihana/pull/614)의 V38 다음에 아바타 V39를 적용한다.
실제 적용된 공유 환경의 Flyway 파일을 바꾸는 절차가 아니다.
예전 PR 스키마를 적용했던 개인 로컬 DB에는 checksum repair·이력 삭제를 하지 말고 새 별도 DB를 사용한다.
기존 개인 DB와 저장 조합은 보존한다. 공유 환경에 적용된 후에는 후속 마이그레이션으로만 변경한다.

아바타 도입 전 앱은 새 테이블을 사용하지 않고 회원을 조회·생성·수정·삭제할 수 있다.
앱만 롤백하면 새 테이블과 조합은 남는다. 이미 배포된 이전 번들의 처리까지 소급 변경할 수는 없다.
이번 클라이언트부터 응답·렌더링의 모르는 파츠만 기본값으로 표시하며 다른 파츠는 보존하고,
추가 응답 필드는 버린다. 저장 요청의 지원 버전·파츠 허용 값 검증은 엄격하게 유지한다.
읽기 정규화 자체는 저장하지 않는다. 수정 후 전체 교체하면 표시된 조합으로 저장된다.
지원하지 않는 외형 버전은 오류로 처리한다.

검증: `MemberAvatarAcceptanceTest`는 최초 조회·생성·교체·재조회·회원 분리·잘못된 요청 보존·삭제·인증·CSRF를 확인한다.
`AvatarAppearanceTest.defaultsMissingExtensionPartsInDomain`은 누락 확장 파츠의 도메인 기본값을 검증한다.
`FlywayBaselineTest.addAvatarPreservesOldMemberOperations`는 리듬 작살 V38까지 적용된 DB에서 아바타 V39로 올린 뒤
회원·컬럼·이력 보존, 기존 회원 SQL, 기본 파츠 컬럼, NOT NULL을 확인한다.
V53까지 올린 뒤에는 기존 아바타 행의 보존, 확장한 헤어 ID와 JSONB 저장, 기본 파츠만 수정하는 SQL에서 상세 설정 보존, 회원 삭제 연쇄 정리를 확인한다.
실제 구버전 앱 이미지 동시 실행과 운영 규모의 FK 생성 잠금 시간은 미검증이다.

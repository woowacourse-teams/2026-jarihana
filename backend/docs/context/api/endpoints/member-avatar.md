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
2D 눈썹 모양은 `face.browShape`에 저장한다. 필드가 없거나 `auto`이면 표정의 기본 눈썹을 사용하고, `none`이면 눈썹을 숨긴다.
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

`V39__member_avatar.sql`은 회원당 아바타 한 행과 회원 삭제 시 연쇄 삭제를 정의한다.
`V63__member_avatar_details.sql`은 `details`를 nullable JSONB로 추가하고 `hair`의 최대 길이를 24자로 늘린다. 기존 외형 데이터는 유지된다.
기본 파츠의 허용 값은 `AvatarCatalog`, 상세 꾸미기는 `AvatarDetails`에서 검증한다.
직접 SQL로 프리셋을 적재할 경우 [크루 아바타 운영 안내](../../../operations/crew-avatars.md)에 따라 배포할 버전의 외형 계약으로 입력을 먼저 검증한다.

클라이언트는 읽을 수 없는 파츠를 표시할 때 기본값으로 대체하며 다른 파츠는 보존한다. 읽기 정규화는 DB에 저장되지 않는다. 편집 후 전체 교체를 요청하면 화면에 선택한 조합을 저장한다. 지원하지 않는 외형 버전은 오류로 처리한다.

검증: `MemberAvatarAcceptanceTest`는 최초 조회·생성·교체·재조회·회원 분리·잘못된 요청 보존·삭제·인증·CSRF를 확인한다.
`AvatarAppearanceTest.defaultsMissingExtensionPartsInDomain`은 누락 확장 파츠의 도메인 기본값을 검증한다.
`FlywayBaselineTest.addAvatarPreservesOldMemberOperations`는 V39와 V63 적용 시 기존 아바타 행과 회원 SQL의 호환성, 확장한 헤어 ID와 상세 설정 저장, 회원 삭제 연쇄 정리를 확인한다.

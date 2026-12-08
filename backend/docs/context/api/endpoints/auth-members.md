# 인증·회원

### `POST /api/auth/logout`

- 설명: 가입 세션 또는 Refresh Token 무효화
- 권한: `AUTH`

#### 요청
Request Body 없이 기존처럼 호출할 수 있다. 현재 브라우저 푸시 연결을 함께 해제할 때는
JSON 본문 `{ "pushSubscriptionId": 81, "generation": 1 }`을 전달한다.
필드·소유권·실패 시 롤백 규칙은 [알림함·웹푸시의 로그아웃 확장](notifications.md#기존-로그아웃의-호환-확장)을 따른다.

#### 응답 204 No Content
본문이 없다.

#### 부수 효과
- 가입 전 사용자라면 가입 세션을 무효화한다.
- 가입 회원이라면 Refresh Token을 폐기한다. 회전된 이전 토큰까지 같은 로그인에서 이어진 토큰을 모두 지우고, 로그인 단위 패밀리에 로그아웃으로 폐기했다고 기록한다.
- 선택적 푸시 본문이 있으면 현재 연결 버전을 검증하고 구독 해제·미완료 전송 취소·토큰 폐기를 같은 TX로 처리한다.

#### 예외

| 상황 | 코드 | HTTP |
| --- | --- | --- |
| 유효한 세션과 토큰이 모두 없음 | `UNAUTHENTICATED` | 401 |
| 푸시 본문의 형식·필수 값 오류 | `INVALID_PARAMETER` | 400 |
| 푸시 본문 사용 시 Access/Refresh 회원 불일치 | `UNAUTHENTICATED` | 401 |
| 푸시 구독 없음·다른 회원·연결 버전 불일치 | `PUSH_SUBSCRIPTION_NOT_FOUND` | 404 |

### `POST /api/auth/refresh`

- 설명: Access Token 재발급
- 권한: `PUBLIC`

#### 요청
Refresh Token을 인증 계약에서 확정한 위치로 전달한다. Request Body는 없다.

#### 응답 200

```json
{
  "success": true,
  "data": {
    "expiresIn": 3600
  },
  "error": null
}
```

#### 부수 효과
- 새 Access Token을 `accessToken` HttpOnly 쿠키로 전달한다.
- Refresh Token을 회전한다. 새 Refresh Token을 `refreshToken` HttpOnly 쿠키로 함께 내리고, 요청에 쓴 토큰은 회전된 토큰으로 기록한다. 새 토큰의 만료는 로그인 때 정한 절대 만료(로그인 후 `refresh-token-validity`)를 그대로 물려받으며, 쿠키 `Max-Age`는 그때까지 남은 시간이다.
- 회전된 토큰이 회전 후 `refresh-token-reuse-grace`(기본 10초) 안에 다시 오면 Access Token 쿠키만 내리고 Refresh Token 쿠키는 건드리지 않는다. 탭 여러 개가 같은 쿠키로 거의 동시에 갱신하는 경우다.
- 회전된 토큰이 유예 시간 뒤에 다시 오면 사본이 있다는 증거로 보고, 최신 토큰까지 같은 로그인의 토큰을 모두 폐기한다. 응답은 아래 `REFRESH_TOKEN_INVALID`와 같으며 재사용을 감지했다는 사실은 드러내지 않는다.
- 실패하면 Access Token과 Refresh Token 쿠키를 모두 만료시킨다.

#### 예외

| 상황 | 코드 | HTTP |
| --- | --- | --- |
| Refresh Token 없음 | `REFRESH_TOKEN_REQUIRED` | 401 |
| Refresh Token 만료, 위조, 폐기 또는 유예 뒤 재사용 | `REFRESH_TOKEN_INVALID` | 401 |
| 탈퇴 또는 존재하지 않는 회원 | `MEMBER_NOT_FOUND` | 404 |

### `POST /api/members`

- 설명: 회원 가입 완료
- 권한: `AUTH`

#### 요청

```json
{
  "crewName": "가온",
  "appearance": {
    "version": 1, "hair": "bob", "skin": "tan", "hairColor": "chestnut",
    "face": "oval", "eyes": "round", "eyebrows": "bold", "nose": "round",
    "mouth": "smile", "glasses": "square", "outfit": "coral"
  }
}
```

- `githubId`는 Request Body가 아니라 가입 세션에서 읽는다.
- 가입 화면은 닉네임(`crewName`)과 선택한 아바타 외형(`appearance`)을 보낸다. 외형을 생략하거나 `null`이면 기본 아바타로 가입하며, 별도의 외형을 저장하지 않는다.
- `appearance`는 [회원 아바타](member-avatar.md)의 `PUT /api/members/me/avatar`와 같은 버전·파츠·상세 꾸미기 검증을 거친다. 외형은 가입 세션으로 생성한 회원에게 저장한다.
- 크루 여부는 요청 값이 아니라 [크루 명단](../../domain/model/member.md#크루-명단)에 가입 세션의 `githubId`가 있는지로 정한다.
  - 명단에 있으면 `CREW`로 가입하고 `generation`, `course`는 명단 값을 쓴다. 닉네임은 요청 값을 그대로 쓴다.
  - 명단에 없으면 `MEMBER`(기본 멤버)로 가입한다.
- `memberType`은 선택이며 `COACH`일 때만 쓴다. 코치는 이전처럼 `generation`, `course` 없이 가입한다. 가입 화면은 코치 선택지를 제공하지 않는다.
- `memberType`에 그 밖의 값(`CREW`, `BOOTCAMP`, `PROFESSIONAL`, `MEMBER`)을 보내도 위 명단 규칙으로 가입한다. 이전 가입 화면이 보내는 `generation`, `course`, `bootcamp`, `field`, `career`, `company`는 무시한다.

#### 응답 201

```json
{
  "success": true,
  "data": {
    "id": 12,
    "crewName": "가온",
    "memberType": "CREW",
    "generation": 8,
    "course": "BACKEND",
    "bootcamp": null,
    "field": null,
    "career": null,
    "company": null,
    "joinedAt": "2026-08-13T10:00:00"
  },
  "error": null
}
```

```plain text
Location: /api/members/12
```

#### 부수 효과
- 회원과 선택한 아바타를 같은 트랜잭션에 저장한다. 외형 검증에 실패하면 회원을 생성하지 않고 같은 가입 세션으로 재시도할 수 있다.
- 가입 세션을 무효화한다.
- 이후 일반 API에서 사용할 토큰을 발급한다.

#### 예외

| 상황 | 코드 | HTTP |
| --- | --- | --- |
| 가입 세션 없음·만료 | `SIGNUP_SESSION_REQUIRED` | 401 |
| 이미 가입한 GitHub 사용자 | `MEMBER_ALREADY_EXISTS` | 409 |
| crewName 형식 오류 또는 지원하지 않는 아바타 버전·파츠 | `INVALID_PARAMETER` | 400 |
| 명단 크루의 닉네임이 같은 기수 크루와 중복, 또는 코치명과 크루명 충돌 | `MEMBER_CREW_DUPLICATED` | 409 |
| 기수가 없는 회원(코치, 기본 멤버)끼리 닉네임 중복 | `MEMBER_CREW_DUPLICATED` | 409 |
| 알 수 없는 memberType 값 | `INVALID_PARAMETER` | 400 |

### `GET /api/members/me`

- 설명: 내 정보와 가입 완료 여부 조회
- 권한: `AUTH`

#### 요청
요청 값은 없다.

#### 응답 200 — 가입 전

```json
{
  "success": true,
  "data": {
    "signupCompleted": false,
    "avatarUrl": "https://avatars.githubusercontent.com/u/123456",
    "member": null
  },
  "error": null
}
```

#### 응답 200 — 가입 완료

```json
{
  "success": true,
  "data": {
    "signupCompleted": true,
    "member": {
      "id": 12,
      "crewName": "가온",
      "memberType": "CREW",
      "generation": 8,
      "course": "BACKEND",
      "avatarUrl": "https://avatars.githubusercontent.com/u/123456",
      "bootcamp": null,
      "field": null,
      "career": null,
      "company": null
    }
  },
  "error": null
}
```

프로필 이미지 URL은 저장하지 않고 `githubId`로 구성한다.

`memberType = COACH`인 회원은 `generation`과 `course`가 `null`이다.

`MEMBER` 회원은 `generation`, `course`, `bootcamp`, `field`, `career`, `company`가 모두 `null`이다.

`BOOTCAMP`, `PROFESSIONAL` 회원은 `generation`과 `course`가 `null`이고 `bootcamp`, `field`, `career`, `company`를 가입 요청과 같은 모양으로 담는다. 회사명은 본인 조회에만 포함한다.

#### 예외

| 상황 | 코드 | HTTP |
| --- | --- | --- |
| 가입 세션과 Access Token이 모두 없음 | `UNAUTHENTICATED` | 401 |

### `GET /api/members/me/signup-avatar`

GitHub 인증을 마친 사용자가 가입 세션에 연결된 크루 아바타 추천을 조회한다. 요청 값은 없다.
프론트엔드는 가입 세션 쿠키를 보내고, 추천 조합을 기존 가입 화면에서 선택할 수 있도록 표시한다.
선택한 외형은 `POST /api/members`로 가입할 때 저장한다.

`data.appearance`에는 [회원 아바타](member-avatar.md)와 같은 외형을 담는다. 연결된 조합이 없거나 현재 외형 검증을 통과하지 못한 경우, 이미 가입한 계정의 가입 세션이 남아 있는 경우에는 다음과 같이 응답한다.

```json
{
  "success": true,
  "data": { "appearance": null },
  "error": null
}
```

성공 응답의 `data`는 `appearance` 필드만 담는다. 응답 헤더는 `Cache-Control: no-store`다.
가입 세션이 없거나 만료되면 `401 SIGNUP_SESSION_REQUIRED`를 반환한다.

### `GET /api/oauth/github/authorization` (폐기)

이 엔드포인트는 만들지 않는다. 팀 회의에서 프론트엔드가 GitHub authorize URL로 직접 보내면
되므로 백엔드에 둘 이유가 없다고 결론지었다. 근거와 그에 따른 `state` 검증 방식은
[ADR 0004](../../../adr/0004-oauth-authorization-ownership.md)에 있다.

이 엔드포인트는 현재 설계에서 제외되었다. 관련 결정이 다시 되살아나지 않도록 주의한다.
`OAUTH_CONFIGURATION_ERROR`도 이 엔드포인트에서만 쓰이던 코드이므로 사용하지 않는다.

### `GET /api/oauth/github/callback`

- 설명: GitHub OAuth 콜백 처리
- 권한: `PUBLIC`

#### 요청

| Query | 필수 | 설명 |
| --- | --- | --- |
| `code` | O | GitHub 인가 코드 |
| `state` | O | 프론트엔드가 인가 시작 시 만들어 쿠키와 이 쿼리 양쪽에 실은 검증 값 |

#### 응답
`302 Found`

```plain text
Location: {frontendOrigin}/oauth/callback?signupRequired=true|false
```

- 가입하지 않은 GitHub 사용자는 `signupRequired=true`로 이동한다.
- 가입 완료 회원은 `signupRequired=false`로 이동한다.

#### 부수 효과
- 미가입 사용자는 `githubId`를 가입 세션에 보관한다.
- 가입 회원은 Access Token과 Refresh Token을 발급한다.
- 가입 회원이 기본 멤버, 부트캠프 회원, 현직자이고 [크루 명단](../../domain/model/member.md#크루-명단)에 있으면 닉네임을 유지한 채 `CREW`로 바꾸고 명단의 `generation`, `course`를 저장한다. 같은 기수에 같은 닉네임의 크루가 있으면 바꾸지 않으며, 이때도 로그인은 성공한다. 이미 `CREW`나 `COACH`인 회원은 명단과 달라도 바꾸지 않는다.
- 요청의 `state` 쿼리와 프론트엔드가 심은 `state` 쿠키를 대조하고, 대조 후 쿠키를 만료시킨다.

토큰 전달 방식은 [ADR 0002](../../../adr/0002-access-token-cookie.md)에서 확정했다. Access Token과
Refresh Token을 모두 `HttpOnly` 쿠키로 내린다. `state` 검증 방식은
[ADR 0004](../../../adr/0004-oauth-authorization-ownership.md)를 따른다.

#### 예외

| 상황 | 코드 | HTTP |
| --- | --- | --- |
| code 또는 state 누락 | `OAUTH_INVALID_CALLBACK` | 400 |
| state 불일치·만료 | `OAUTH_STATE_INVALID` | 400 |
| GitHub 사용자 조회 실패 | `OAUTH_PROVIDER_ERROR` | 502 |

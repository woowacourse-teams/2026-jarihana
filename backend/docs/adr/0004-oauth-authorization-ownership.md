# ADR 0004. GitHub OAuth 인가를 시작하는 주체와 state 검증 방식

- 상태: 채택
- 날짜: 2026-08-20
- 관련 문서: [ADR 0001](0001-github-oauth-authentication.md), [ADR 0002](0002-access-token-cookie.md),
  [보안과 개인정보](../conventions/security.md), [API 엔드포인트 설계](../context/api/endpoints/README.md)
- 이 문서는 ADR 0001 결정 2의 `state` 보관 방식을 대체한다.
- 2026-08-20 개정. 최초 채택본은 백엔드가 인가를 시작하는 것으로 정했다. 팀 회의에서
  프론트엔드가 직접 시작하기로 한 결정을 반영해 인가 시작 주체와 `state` 검증 방식을 다시 정했다.
- 2026-09-02 개정. 명세와 `state` 쿠키 설정을 갱신했다. [백엔드 ADR 0009](0009-aws-deployment-topology.md)에서
  단일 오리진 구성을 채택해 상위 도메인 공유 여부를 확인할 필요가 없어졌다. 이로써 후속 작업 세 항목을 모두 마쳤다.

## 배경

팀 회의에서 프론트엔드가 브라우저를 GitHub 인가 URL로 직접 보내기로 했다. 그에 따라 백엔드의
`GET /api/oauth/github/authorization`은 두지 않기로 했다.

당시 저장소에는 백엔드가 인가를 시작한다는 전제가 남아 있었다.

- 기존 설계 문서(`docs/context/api/`)에 그 엔드포인트가 전체 목록과 상세 명세,
  `OAUTH_CONFIGURATION_ERROR`까지 남아 있다.
- ADR 0001 결정 2는 "`state`는 인가 시작 시 세션에 저장하고, 콜백에서 읽는 즉시 제거해 1회만
  사용한다"고 규정한다.
- 콜백 명세는 `state`를 필수 쿼리 파라미터로 요구한다.

당시 콜백 구현은 세션에서 `state`를 읽고 지웠다. 세션에 `state`를 저장하는 코드는 없었다.

```text
GithubOAuthCommandController   session.getAttribute(OAUTH_STATE)      읽기
GithubOAuthCommandController   session.removeAttribute(OAUTH_STATE)   삭제
쓰는 곳                         없음
```

실제 브라우저에서 로그인하면 `consumeIssuedState()`는 항상 `null`을 반환했다. 콜백은
`OAUTH_STATE_INVALID`(400)로 끝났으므로 GitHub 로그인이 성공할 수 없었다. 기존 인수 테스트는
세션에 `state`를 직접 넣은 뒤 콜백을 호출했기 때문에 이 문제를 발견하지 못했다.

프론트엔드가 인가를 시작할 때 `state`를 어디에 저장하고 누가 검증할지 정해야 했다.

## 결정

1. 프론트엔드가 인가를 시작한다. 백엔드는 인가 시작 엔드포인트를 두지 않는다.
   ADR 0001 결정 2와 명세의 `GET /api/oauth/github/authorization` 항목은 무효다.
2. `state`는 프론트엔드가 요청마다 새로 생성한다.
3. 프론트엔드는 같은 값을 **쿠키와 GitHub 인가 URL의 `state` 쿼리**에 각각 넣는다.
4. 백엔드 콜백은 쿼리 `state`와 쿠키 값을 `MessageDigest.isEqual`로 대조한다. 대조 후 쿠키를
   만료시켜 1회만 쓰이게 한다. 값이 없거나 다르면 `OAUTH_STATE_INVALID`(400)로 응답한다.
5. 쿠키 이름은 프론트엔드와 합의한 값을 서버 설정에서 관리한다. 프론트엔드 JavaScript가 쿠키를
   설정할 수 있도록 `HttpOnly`를 적용하지 않는다.

## 왜 double submit인가

- **검증이 인가 코드 교환보다 앞선다.** 위조된 콜백은 GitHub에 코드를 보내기 전에 걸러진다.
- **백엔드 엔드포인트가 필요 없다.** 회의 결론을 그대로 만족한다.
- Spring Security의 `CookieCsrfTokenRepository`가 CSRF 토큰에 쓰는 것과 같은 패턴이다.

## 콜백이 `state`를 스스로 만들 수 없는 이유

`state`가 만들어지는 지점과 검증되는 지점은 다르다.

```text
1. 브라우저를 GitHub authorize URL로 보낸다        state를 만들어 보관하는 지점
   https://github.com/login/oauth/authorize?client_id=...&state=XYZ

2. 사용자가 GitHub에서 승인한다

3. GitHub이 콜백으로 되돌려보낸다                  state를 받는 지점
   /api/oauth/github/callback?code=...&state=XYZ

4. 콜백이 3의 값과 1에서 보관한 값을 대조한다
```

콜백은 3번 단계에서 `state`를 받는다. 이때 새 값도 함께 만들면 콜백 이전에 로그인을 시작했는지
확인할 수 없다. 백엔드에 인가 시작 엔드포인트를 두지 않으므로 프론트엔드가 콜백 전에 값을 만든다.

`POST /api/members`는 콜백이 끝난 뒤 가입 세션의 `githubId`로 `Member`를 만드는 엔드포인트다.
`state`가 필요한 시점은 그보다 앞선 인가 시작 단계다. 콜백은 `state`로 서비스에서 시작한
로그인인지 확인하고, `findByGithubId`로 GitHub 인증을 마친 사용자가 기존 회원인지 확인한다.

## 검토한 대안

| 대안 | 장점 | 채택하지 않은 이유 |
| --- | --- | --- |
| A. 프론트엔드가 만들고 프론트엔드가 검증 | 백엔드 변경이 가장 작다 | 검증 시점이 코드 교환보다 뒤라 예방이 아니라 사후 탐지가 된다 |
| C. `state` 검증을 제거 | 구현이 가장 단순하다 | 로그인 CSRF에 그대로 노출된다 |
| D. 백엔드 인가 시작 엔드포인트 | 검증 주체가 서버 한 곳이고 설정도 서버에 모인다 | 회의에서 프론트엔드가 직접 링크하면 된다는 이유로 기각됐다 |

### 대안 A. 프론트엔드가 만들고 프론트엔드가 검증

프론트엔드가 `state`를 `sessionStorage`에 보관하고 authorize URL에 싣는다. 백엔드는 검증하지
않고 콜백이 받은 `state`를 리다이렉트 쿼리로 되돌려주며, 프론트엔드가 `sessionStorage` 값과
대조한다.

- 장점: 백엔드는 `state`를 통과시키기만 하면 되어 변경이 가장 작다. 쿠키 도메인 제약이 없어
  프론트엔드와 백엔드가 완전히 다른 도메인이어도 동작한다.
- 단점: 프론트엔드가 대조하는 시점에 백엔드는 **이미 인가 코드를 교환하고 가입 세션과 토큰을
  발급한 뒤**다. 불일치를 발견해도 되돌릴 수 있는 것은 로그아웃뿐이고, 그 사이 공격자 계정에
  묶인 세션이 잠시라도 존재한다. 예방이 아니라 사후 탐지다.
- 배포 도메인이 갈려 쿠키를 공유할 수 없을 때의 차선책으로만 고려한다.

### 대안 C. `state` 검증을 제거

콜백에서 `state`를 요구하지 않고 인가 코드만으로 처리한다.

- 장점: 프론트엔드와 백엔드 양쪽에서 할 일이 없다.
- 단점: 로그인 CSRF에 노출된다. 공격자가 자신의 GitHub 계정으로 얻은 인가 코드를 담은 콜백 URL을
  피해자에게 클릭하게 만들면, 피해자의 브라우저는 공격자 계정으로 로그인된다. 피해자는 자기
  계정이라 믿고 그룹을 만들거나 가입을 신청하고, 그 기록은 공격자가 소유한 계정에 쌓인다.
  공격자는 이후 자기 계정으로 그 내용을 열람할 수 있다.
- 계정 탈취만큼 치명적이지는 않지만 실재하는 취약점이고, [보안과 개인정보](../conventions/security.md)가
  요구하는 수준에 미치지 못한다. 감수하기로 한다면 이 ADR을 고쳐 명시적으로 남겨야 한다.

## 제약과 전제

- **쿠키 도메인.** 쿠키는 포트를 구분하지 않으므로 로컬 개발(`localhost:5173`과 `localhost:8080`)
  에서는 그대로 동작한다. 운영에서는 프론트엔드와 백엔드가 상위 도메인을 공유해야 한다
  (`app.example.com`과 `api.example.com`에 `Domain=example.com`). 배포 도메인이 완전히 갈리면
  이 결정을 재검토하고 대안 A로 물러난다.
- **XSS.** 쿠키가 `HttpOnly`가 아니므로 XSS가 있으면 읽히거나 덮어써진다. 다만 `state`의 위협
  모델은 CSRF이고, XSS가 성립하는 상황이면 이미 더 큰 문제가 있다. CSRF 토큰에 double submit을
  쓰는 것과 같은 판단이다.

## 결과

- GitHub 로그인이 실제 브라우저에서 처음으로 끝까지 동작한다.
- 백엔드에 인가 시작 엔드포인트를 만들지 않는다. `OAUTH_CONFIGURATION_ERROR`도 쓰지 않는다.
- 프론트엔드가 GitHub `client_id`와 `redirect_uri`를 알아야 한다. 설정이 프론트엔드와 백엔드
  양쪽에 존재하게 되므로 값이 어긋나지 않도록 배포 구성에서 함께 관리한다.
- 콜백은 더 이상 `state` 때문에 세션을 필요로 하지 않는다. 가입 세션(`signup.githubId`)은
  ADR 0001 결정 3대로 유지한다.
- 인수 테스트가 세션을 직접 심지 않고 쿠키와 쿼리를 함께 보내는 형태로 바뀐다.

## 후속 작업

- ~~명세 스냅샷의 `GET /api/oauth/github/authorization` 항목과 콜백의 `state` 설명을 이 결정에 맞게
  갱신하거나, Notion 원본을 고친 뒤 다시 동기화한다.~~ 완료.
  [인증 및 회원 엔드포인트](../context/api/endpoints/auth-members.md)의 해당 항목에 `(폐기)`를 달았고,
  [설계 맥락 README](../context/README.md)의 대조표에도 결정을 적었다.
- ~~`state` 쿠키의 이름, 길이, 생성 방법을 프론트엔드와 합의한다.~~ 완료. 이름은 `oauthState`로
  맞추고 양쪽 모두 설정값으로 뺐다(`jarihana.auth.oauth-state-cookie-name`,
  `APP_OAUTH_COOKIE_NAME`). 값은 프론트엔드가 32바이트 난수를 16진수 64자로 만들고,
  쿠키는 `Path=/`, `Max-Age=600`, `SameSite=Lax`로 심는다. HTTPS일 때만 `Secure`를 붙인다.
- ~~운영 배포에서 프론트엔드와 백엔드가 상위 도메인을 공유하는지 확인한다. 공유하지 못하면 대안 A로
  전환하고 이 ADR을 개정한다.~~ **닫힘(2026-09-02).**
  [ADR 0009](0009-aws-deployment-topology.md)가 CloudFront 단일 진입점을 확정해 프론트엔드와 API가
  같은 오리진이 됐다. 상위 도메인을 공유할 필요 자체가 없어졌으므로 대안 A로 전환할 조건도
  성립하지 않는다.

# ADR 0001. GitHub OAuth 로그인의 세션과 토큰 전달 방식

- 상태: 채택
- 날짜: 2026-08-19
- 관련 문서: [API 엔드포인트 설계](../context/api/endpoints/README.md), [보안과 개인정보](../conventions/security.md), [영속성 컨벤션](../conventions/persistence.md)
- 결정 4의 Access Token 전달 방식은 [ADR 0002](0002-access-token-cookie.md)로 대체되었다.
- 결정 2의 `state` 보관 방식은 [ADR 0004](0004-oauth-authorization-ownership.md)로 대체되었다.
- 2026-08-27 개정. [백엔드 ADR 0009](0009-aws-deployment-topology.md)에서 단일 오리진 구성을
  채택하면서 쿠키 도메인과 `Secure` 설정을 확정했다.
- 2026-09-02 개정. 구현을 마쳤거나 다른 ADR에서 결정한 후속 작업을 정리했다. 당시에는 만료된
  Refresh Token 정리만 남아 있었다.
- 2026-11-20 개정. [백엔드 ADR 0031](0031-refresh-token-rotation-and-reuse-detection.md)에서
  갱신할 때마다 토큰을 회전하고 이전 행을 보존하기로 했다. 이에 따라 갱신마다 늘어나는 행을
  정리하는 방식을 확정했다. 구체적인 기준은 후속 작업에 적었다.
- 2026-11-26 개정. 가입 세션 쿠키(`SESSION`)와 콜백의 `state` 만료 쿠키에는 `Secure`를
  명시하지 않았다. 그 결과 HTTPS가 앞단에서 끝나는 운영과 dev에서는 이 속성 없이 쿠키가
  내려갔다. 두 쿠키에도 자격 증명 쿠키와 같은 설정을 적용하기로 했다. 결과 항목에 적용값을 적었다.

## 배경

`GET /api/oauth/github/callback`을 구현하려면 다음 두 가지를 정해야 했다.

- OAuth 위조 방지용 `state`를 어디에 보관하고 어떻게 검증할지
- 가입을 마친 회원의 Access Token과 Refresh Token을 어디에 보관하고 어떻게 전달할지

토큰을 전달하는 방법은 설계 맥락 문서에서도 결정하지 않은 상태였다. 로그인 콜백은 302로
리다이렉트하므로 응답 본문에서 토큰을 읽을 수 없다. 콜백을 구현하려면 토큰을 전달할 경로부터
정해야 했다.

## 결정

1. 회원가입을 마칠 때까지 필요한 서버 세션은 기존 Spring Session JDBC로 관리한다.
2. `state`는 인가 시작 시 세션에 저장하고, 콜백에서 읽는 즉시 제거해 1회만 사용한다.
   값 비교는 `MessageDigest.isEqual`로 수행한다.
3. 미가입 사용자는 `githubId`를 가입 세션에 보관하고 `signupRequired=true`로 리다이렉트한다.
4. 가입 회원에게는 Refresh Token만 쿠키로 내려준다.
   `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/api/auth`를 적용하고 만료는 설정값을 따른다.
   Access Token은 프론트엔드가 리다이렉트 도착 후 `POST /api/auth/refresh`로 받는다.
5. 32바이트 난수를 Base64URL로 인코딩해 불투명한 문자열 형태의 Refresh Token을 발급한다.
   저장소에는 SHA-256 해시만 남긴다.

## 검토한 대안

| 대안 | 장점 | 채택하지 않은 이유 |
| --- | --- | --- |
| Access Token과 Refresh Token을 모두 쿠키로 전달 | 프론트엔드 추가 호출이 없다 | 일반 API는 `Authorization: Bearer` 헤더를 쓰기로 했는데 자격 증명 전달 경로가 이중이 된다 |
| 리다이렉트 URL의 쿼리나 프래그먼트로 토큰 전달 | 구현이 가장 단순하다 | 토큰이 URL과 브라우저 이력, 리퍼러, 서버 로그에 남는다 |
| 서명한 JWT를 Refresh Token으로 사용하고 저장하지 않음 | 저장소가 필요 없다 | 로그아웃과 회전에서 개별 폐기가 불가능하고 서명 키 관리 결정이 추가로 필요하다 |
| `state`를 값 자체로 조회하는 별도 저장소에 보관 | 세션 없이 검증할 수 있다 | 브라우저 세션과 묶이지 않아 CSRF 방지 강도가 떨어진다 |

## 결과

- 콜백은 성공 시 항상 `302`로 `{frontendOrigin}/oauth/callback?signupRequired=true|false`로 이동한다.
- Refresh Token 저장소가 유출되어도 원문 토큰을 복원할 수 없다.
- `state`를 한 번 쓰면 같은 값으로 다시 콜백을 처리할 수 없다.
- 콜백 응답의 쿠키는 모두 `jarihana.auth.cookie.secure` 설정으로 `Secure`를 정한다(2026-11-26 추가).
  운영과 dev는 `true`, 로컬은 `false`다. Refresh Token과 Access Token 쿠키는 처음부터 이 설정을
  따랐지만, 가입 세션 쿠키(`SESSION`)는 Spring Session 기본값인 요청의 `isSecure()`를, `state` 만료
  쿠키는 아무 값도 따르지 않았다. 운영과 dev에서는 CloudFront가 HTTPS를 끝내고 백엔드는 nginx에게서 HTTP로
  요청을 받으므로([ADR 0009](0009-aws-deployment-topology.md)) `isSecure()`가 항상 `false`다. 가입 세션
  쿠키는 `SessionCookieConfig`의 `DefaultCookieSerializerCustomizer`로, `state` 만료 쿠키는
  `GithubOAuthCommandController`에서 지정한다. `XSRF-TOKEN`은
  [ADR 0005](0005-csrf-token-delivery.md)의 결정 7이 같은 방식으로 정한다.

## 후속 작업

- ~~`POST /api/auth/refresh`와 `POST /api/auth/logout`은 이 저장소를 사용해 검증, 회전, 폐기를
  구현한다.~~ 완료. 두 엔드포인트 모두 `AuthCommandController`에 있다.
- ~~만료된 Refresh Token을 정리하는 방법을 정한다.~~ **완료(2026-11-20).**
  [`RefreshTokenCleaner`](../../src/main/java/com/project/jarihana/auth/command/service/RefreshTokenCleaner.java)가
  1시간마다 다음 대상을 삭제한다.
  - 절대 만료(`absolute_expires_at`)에서 하루가 지난 패밀리와 그 패밀리의 토큰. 폐기된 패밀리도
    같은 기준을 쓰므로 폐기 사유는 절대 만료 뒤 하루까지 남는다.
  - 패밀리에 속하지 않는 이전 행 중 `expires_at`에서 하루가 지난 행

  아직 유효한 패밀리의 회전된 토큰은 개별 `expires_at`이 지나도 재사용 감지에 필요하므로 남긴다.
  만료 직전에 시작한 갱신 요청이나 앱 간 시계 차이 때문에 일찍 삭제하지 않도록 하루를 기다린다.

  한 트랜잭션에서 패밀리와 이전 행을 각각 최대 100개씩 삭제한다. 대상이 더 있으면 같은 실행 안에서
  새 트랜잭션으로 이어서 처리한다. Blue와 Green이 함께 실행되면 양쪽에서 작업하되
  `FOR UPDATE SKIP LOCKED`로 대상을 나눈다. 따라서 서로 기다리거나 같은 행을 두 번 삭제하지
  않는다. 삭제만 하는 작업이므로 푸시 워커가 사용하는 처리 권한(`worker_authority`)은 사용하지 않는다.

  주기, 여유 시간, 묶음 크기는 `jarihana.auth.refresh-token-cleanup`에서 설정한다. 여러 컨텍스트가
  DB를 공유하는 테스트에서는 `enabled: false`로 끈다.
- ~~운영 환경의 쿠키 도메인과 `Secure` 적용 범위를 배포 구성과 함께 확정한다.~~
  **닫힘(2026-08-27).** [ADR 0009](0009-aws-deployment-topology.md)가 CloudFront 단일 진입점을
  확정하면서 프론트엔드와 API가 같은 오리진이 됐다. 쿠키에 도메인을 지정하지 않고(host-only)
  `SameSite=Lax`를 쓰며, `Secure`는 운영 `true`, 로컬 `false`다. 상위 도메인을 공유해야 한다는
  전제가 사라졌으므로 도메인 값을 따로 정하지 않는다.
- ~~Access Token의 형식과 유효 기간은 `POST /api/auth/refresh` 구현 시 별도 ADR로 남긴다.~~
  완료. [백엔드 ADR 0002](0002-access-token-cookie.md)에서 유효 기간이 1시간인 HS256 JWT를
  사용하기로 했다.

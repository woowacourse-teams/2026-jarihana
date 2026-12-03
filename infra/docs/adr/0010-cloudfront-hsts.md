# 0010. CloudFront 응답 헤더 정책으로 HSTS를 적용한다

상태: 채택(2026-11-29 운영과 개발 배포판에 `max-age=604800`(7일) 적용, 30일 단계 전)

날짜: 2026-11-23 (2026-11-26 개정: `grafana.jarihana.com`의 HTTPS 적용 후 `includeSubDomains`를 포함하도록 결정 2를 바꾸었다)

관련 결정: [백엔드 ADR 0009](../../../backend/docs/adr/0009-aws-deployment-topology.md), [백엔드 ADR 0015](../../../backend/docs/adr/0015-separate-ec2-and-shared-rds.md), [인프라 ADR 0008](0008-shared-realtime-deployment.md)

적용 절차: [CloudFront HSTS 적용 절차](../operations/cloudfront-hsts.md)

## 배경

http로 접속하면 주소가 https로 바뀌기 때문에 HSTS가 이미 적용된 것처럼 보인다. 그러나 2026-11-23에 실제 응답 헤더를 확인한 결과, `Strict-Transport-Security` 헤더를 보내는 응답은 하나도 없었다.

| 요청 | 응답 | 응답한 곳 | `Strict-Transport-Security` |
| --- | --- | --- | --- |
| `http://jarihana.com/` | `301`, `Location: https://jarihana.com/` | CloudFront(`X-Cache: Redirect from cloudfront`) | 없음 |
| `https://jarihana.com/` | `200` | S3 원본 | 없음 |
| `https://jarihana.com/api/` | `401` | Nginx와 Spring 원본 | 없음 |
| `https://jarihana.com/groups/1` | `200` | CloudFront Function이 고른 백엔드 원본 | 없음 |
| `http://dev.jarihana.com/` | `301`, `Location: https://dev.jarihana.com/` | CloudFront | 없음 |
| `https://dev.jarihana.com/` | `200` | S3 원본 | 없음 |

http에서 https로의 전환은 CloudFront cache behavior의 Viewer protocol policy(`Redirect HTTP to HTTPS`)가 만든 301 응답이다. CloudFront 설정은 AWS 콘솔에서 관리하므로 저장소에 없으며([백엔드 ADR 0009](../../../backend/docs/adr/0009-aws-deployment-topology.md)), 저장소의 Nginx 설정과 백엔드 코드에도 HSTS 헤더를 보내는 설정이 없다.

백엔드는 Spring Security의 기본 보안 헤더를 그대로 사용한다. `/api/` 응답에 `X-Frame-Options: DENY`와 `X-Content-Type-Options: nosniff`가 붙는 것으로 이를 확인할 수 있다. Spring Security의 `HstsHeaderWriter`도 기본으로 켜져 있지만, `ServletRequest.isSecure()`가 `true`인 요청에만 헤더를 쓴다. CloudFront와 원본 사이는 평문 HTTP이고, [Nginx 템플릿](../../blue-green-deploy/nginx/nginx.conf.template)이 `X-Forwarded-Proto https`를 넘기더라도 백엔드에는 `server.forward-headers-strategy` 설정이 없다. 따라서 Spring은 요청을 http로 판단하여 HSTS 헤더를 쓰지 않는 것으로 보인다.

## 리다이렉트만으로 막지 못하는 구간

리다이렉트는 브라우저가 http 요청을 보낸 뒤에야 동작한다. 사용자가 주소창에 `jarihana.com`만 입력하거나 http 링크를 누르면, 첫 요청은 암호화되지 않은 채 네트워크로 나간다. 공용 Wi-Fi처럼 같은 네트워크에 공격자가 있으면 이 요청을 가로채 301 대신 자신이 만든 응답을 돌려줄 수 있다. 공격자는 사용자와는 http로, 서비스와는 https로 통신하면서 내용을 중계하거나 바꿀 수 있다(SSL stripping). 이때 서비스가 보내는 301은 사용자에게 도달하지 않으므로, 서버 쪽 리다이렉트 설정으로는 이 경우를 막을 수 없다.

인증 쿠키는 배포 환경에서 `Secure` 속성으로 발급하므로(`jarihana.auth.cookie.secure: true`) http 요청에는 실리지 않는다. 즉 HSTS가 없다고 해서 이미 받은 쿠키가 바로 평문으로 노출되는 것은 아니다. 남는 문제는 사용자가 보는 페이지 자체를 바꿀 수 있다는 점이다. 공격자는 로그인 버튼의 이동 주소를 바꾸거나 스크립트를 넣은 페이지를 보여 줄 수 있다.

HSTS는 이 첫 평문 요청을 없앤다. 브라우저가 https 응답에서 `Strict-Transport-Security` 헤더를 한 번 받으면, `max-age` 동안 그 호스트로 가는 http 요청을 네트워크로 보내지 않고 브라우저 안에서 https로 바꾸어 보낸다. 또한 HSTS 호스트에서 인증서 오류가 나면 브라우저는 경고를 무시하고 진행하는 선택지를 주지 않는다([RFC 6797](https://www.rfc-editor.org/rfc/rfc6797) 8.4절, 12.1절).

HSTS로도 남는 구간이 있다. 브라우저는 http 응답에 실린 헤더를 무시하므로(RFC 6797 8.1절), 정책은 https 응답을 한 번 받은 뒤부터 적용된다. 처음 방문하는 사용자와 마지막 방문 이후 `max-age`가 지난 사용자의 첫 요청은 여전히 평문이다. 이 구간은 브라우저에 내장된 preload 목록으로만 줄일 수 있다.

## 결정 1. HTTPS를 종료하는 CloudFront에서 HSTS 헤더를 붙인다

HSTS 설정만 담은 사용자 정의 response headers policy를 만들고, 운영과 개발 배포판의 모든 cache behavior에 연결한다.

브라우저가 가장 먼저 받는 https 응답은 대부분 S3 원본의 `index.html`이며, 이 응답에 헤더를 붙일 수 있는 곳은 CloudFront뿐이다. Response headers policy는 cache behavior 단위로 연결하므로([AWS 문서](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/modifying-response-headers.html)) 기본 behavior(S3), `/api/*`, `/ws/realtime`을 포함한 모든 behavior에 같은 정책을 연결해야 한다.

| 검토안 | 판단 |
| --- | --- |
| Spring Security가 보내도록 `server.forward-headers-strategy`를 설정 | `/api/*` 응답에만 붙고 S3의 HTML에는 붙지 않는다. 요청 scheme 판단이 바뀌므로 HSTS 외에 scheme을 사용하는 다른 동작에도 영향을 준다. |
| Nginx에서 `add_header`로 보냄 | `/api/*`에만 적용되고, Blue-Green 템플릿과 realtime 원본처럼 원본마다 설정이 흩어진다. |
| 관리형 정책 `SecurityHeadersPolicy`를 연결 | HSTS 값이 `max-age=31536000`으로 고정되어 짧은 값부터 늘려 갈 수 없다. `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, `X-XSS-Protection`도 함께 붙으므로 HSTS보다 넓은 변경이 된다. |
| HSTS만 담은 사용자 정의 정책(채택) | 한 곳에서 정적 파일, API와 realtime 응답을 모두 다룬다. 콘솔 설정이라 저장소에서 변경 이력을 추적할 수 없으므로, 적용 기록을 절차 문서에 남긴다. |

## 결정 2. 하위 도메인은 포함하고 preload는 포함하지 않는다

| 항목 | 값 | 이유 |
| --- | --- | --- |
| `max-age` | 300초에서 시작하여 31536000초(1년)까지 단계적으로 늘린다 | 문제가 생겼을 때 브라우저에 정책이 남는 기간을 짧게 유지한 채 확인한다 |
| `includeSubDomains` | 켠다 | 확인한 모든 하위 도메인이 유효한 인증서로 https를 제공한다(2026-11-26) |
| `preload` | 끈다 | 등록 후 되돌리기 어렵다. 1년 단계를 마친 뒤 다시 검토한다 |
| Origin override | 켠다 | 원본이 다른 HSTS 값을 보내더라도 CloudFront의 값을 사용한다 |

**`includeSubDomains`.** 이 결정을 처음 작성한 2026-11-23에는 `grafana.jarihana.com`이 CloudFront를 거치지 않고 모니터링 EC2의 Nginx로 직접 연결되었고, http에만 응답하고 https 연결은 실패하였다. 이 상태로 `includeSubDomains`를 켜면 운영 사이트를 방문한 브라우저가 Grafana도 https로만 접속하려 하므로 Grafana에 들어갈 수 없게 된다. 그래서 처음에는 `includeSubDomains`를 끄기로 하였다.

이후 [PR #715](https://github.com/woowacourse-teams/2026-jarihana/pull/715)로 모니터링 EC2의 Nginx가 Let's Encrypt 인증서를 받아 https를 제공하게 되었다. 2026-11-26 배포 후 확인한 하위 도메인은 다음과 같다.

| 호스트 | https를 제공하는 곳 | 인증서 | 갱신 |
| --- | --- | --- | --- |
| `jarihana.com` | 운영 CloudFront | ACM(`jarihana.com`), 2027-03-06 만료 | ACM |
| `dev.jarihana.com` | 개발 CloudFront | ACM(`*.jarihana.com`), 2027-03-06 만료 | ACM |
| `grafana.jarihana.com` | 모니터링 EC2 Nginx | Let's Encrypt, 2027-02-24 만료 | Nginx ACME 모듈이 80 포트 HTTP-01로 갱신 |

`grafana.jarihana.com`은 http 요청을 경로 그대로 https로 301 리다이렉트하며, `/api/health`만 배포 workflow와 컨테이너 헬스체크를 위해 http로 응답한다. 브라우저는 HSTS로 이 요청도 https로 바꾸지만, workflow의 curl은 HSTS 정보를 쓰지 않으므로 기존 확인에는 영향이 없다. `www`, `api` 같은 이름은 2026-11-23 조회 때 DNS 레코드가 없었다. 가비아 DNS의 전체 레코드 목록은 저장소에서 확인할 수 없으므로 [사전 확인](../operations/cloudfront-hsts.md#1-사전-확인)에서 다시 보았고, 2026-11-26 기준으로 ACM 검증용 CNAME을 제외한 하위 도메인은 위 표의 `dev`, `grafana` 두 개뿐이었다.

`includeSubDomains`를 켜면 `jarihana.com`에서 정책을 받은 브라우저는 모든 하위 도메인을 https로만 접속한다. 하위 도메인마다 HSTS 헤더를 따로 보내지 않아도 되고, 처음 접속하는 하위 도메인도 첫 요청부터 https로 나간다. 대신 하위 도메인 하나의 인증서가 만료되면 그 호스트는 우회할 수 없는 접속 장애가 된다.

**`preload`.** [hstspreload.org](https://hstspreload.org/)에 등록하려면 `max-age` 1년 이상, `includeSubDomains`와 `preload` 지시어가 모두 필요하다. 이번 결정으로 `includeSubDomains` 조건은 갖추지만, 목록에서 빠지는 데 수개월이 걸리고 모든 브라우저에서 빠진다는 보장도 없다. 1년 단계까지 문제없이 운영한 뒤 다시 검토한다.

**Origin override.** Spring Security `HstsHeaderWriter`의 기본값은 `max-age` 1년, `includeSubDomains` 켜짐이다([Javadoc](https://docs.spring.io/spring-security/reference/api/java/org/springframework/security/web/header/writers/HstsHeaderWriter.html)). 지금은 위의 이유로 헤더를 쓰지 않지만, 나중에 `server.forward-headers-strategy`를 켜면 `/api/*` 응답에 Spring의 헤더가 붙는다. Origin override를 끄면 원본 헤더가 우선하므로([AWS 문서](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/understanding-response-headers-policies.html)), 짧은 값부터 늘리려던 `max-age` 대신 Spring의 1년 값이 `/api/*` 응답으로 브라우저에 전달된다. Origin override를 켜서 HSTS 값의 출처를 CloudFront 하나로 둔다.

## 결정 3. 개발 배포판부터 짧은 `max-age`로 시작한다

개발 배포판에 `max-age=300`으로 먼저 적용하고, 운영 배포판에 같은 값을 적용한 뒤 7일, 30일, 1년 순서로 늘린다. 각 단계는 직전 `max-age` 이상 관찰한 뒤 넘어간다. 단계별 조건과 확인 명령은 [적용 절차](../operations/cloudfront-hsts.md#3-단계별-적용)에 둔다.

정책 연결을 해제해도 이미 정책을 받은 브라우저는 `max-age`가 끝날 때까지 https만 사용한다. 정책을 지우려면 `max-age=0`을 https 응답으로 보내야 하며(RFC 6797 6.1.1절), 이 값은 다시 방문한 브라우저에만 적용된다. 따라서 되돌릴 때는 연결을 해제하기 전에 `max-age=0`을 직전 `max-age` 기간 동안 유지한다.

## 결과

얻는 것은 다음과 같다.

- 한 번 방문한 브라우저는 `max-age` 동안 http 요청을 보내지 않으므로 SSL stripping 구간이 사라진다.
- 인증서 오류를 사용자가 무시하고 진행할 수 없다.

감수하는 것은 다음과 같다.

- 처음 방문하는 요청은 여전히 평문이다.
- 인증서가 만료되거나 도메인이 맞지 않으면 사용자가 우회할 수 없으므로 곧바로 접속 장애가 된다. 인증서 갱신 방식을 절차 문서의 사전 확인에 포함한다.
- `includeSubDomains`로 하위 도메인 전체가 이 조건을 따른다. `grafana.jarihana.com`의 인증서는 ACM이 아니라 Nginx ACME 모듈이 갱신하므로, 모니터링 EC2의 80 인바운드와 Nginx가 유지되어야 한다. 앞으로 추가하는 하위 도메인도 처음부터 https를 제공해야 하며, http로만 여는 임시 호스트는 운영 사이트에 들른 브라우저에서 열리지 않는다.
- `max-age`를 1년으로 올린 뒤에는 http로 되돌리는 데 최대 1년이 걸린다.
- 콘솔 설정이라 코드 리뷰와 CI로 검증되지 않는다. behavior를 새로 추가할 때 정책 연결을 빠뜨릴 수 있으므로, 절차 문서의 확인 명령으로 점검한다.
- Cache behavior에는 response headers policy ID를 하나만 지정한다. 이미 다른 정책이 연결된 behavior는 그 정책에 HSTS 설정을 더해야 한다.
- CloudFront가 직접 만든 응답(http 301, 오류 응답)에 정책 헤더가 붙는지는 AWS 문서에 나와 있지 않다. 2026-11-26 두 배포판에 적용한 뒤 확인한 결과, http 301에는 헤더가 붙지 않았고 원본이 돌려준 400, 401, 403, 404 응답에는 붙었다. http 301에 붙은 헤더는 브라우저가 어차피 무시하므로 영향이 없다.

## 후속 과제

- `max-age` 1년 단계를 마친 뒤 preload 등록을 검토한다.
- CloudFront의 behavior와 정책 연결 상태를 저장소 문서 또는 IaC로 기록한다([백엔드 ADR 0009](../../../backend/docs/adr/0009-aws-deployment-topology.md)의 남은 과제와 같다).

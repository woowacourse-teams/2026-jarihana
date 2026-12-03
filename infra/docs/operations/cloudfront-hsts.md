# CloudFront HSTS 적용 절차

이 문서는 [인프라 ADR 0010](../adr/0010-cloudfront-hsts.md)의 결정을 CloudFront에 적용하고 확인하는 절차를 다룬다. HSTS가 필요한 이유와 값의 근거는 ADR에 있다.

## 적용 대상

| 배포판 | ID | 도메인 | 연결할 behavior(2026-11-26 콘솔 기준) |
| --- | --- | --- | --- |
| 운영 | `E1YDHL1SDC4C1C` | `jarihana.com` | `/api/*`, `/images/*`, `/ws/realtime`, 기본(`*`) 4개 |
| 개발 | `E33XV6JTG8NPYF` | `dev.jarihana.com` | `/api/*`, `/images/groups/*`, `/images/*`, `/ws/realtime/*`, 기본(`*`) 5개 |

운영 배포판 ID는 [CloudFront Function 주석](../../cloudfront/group-share-preview.js)과 콘솔에서, 개발 배포판 ID는 콘솔에서 확인하였다. behavior를 새로 추가하면 이 표와 정책 연결을 함께 갱신한다.

`grafana.jarihana.com`은 CloudFront를 거치지 않으므로 정책을 연결할 대상은 아니다. 대신 `includeSubDomains` 때문에 `jarihana.com`에서 정책을 받은 브라우저는 이 호스트도 https로만 접속한다. 이 호스트는 모니터링 EC2의 Nginx가 Let's Encrypt 인증서로 https를 제공한다([PR #715](https://github.com/woowacourse-teams/2026-jarihana/pull/715)).

## 1. 사전 확인

1. **behavior 목록과 기존 정책.** CloudFront 콘솔의 Distributions에서 배포판을 고르고 Behaviors 탭을 연다. behavior마다 다음 두 값을 적어 둔다.
   - Viewer protocol policy: `Redirect HTTP to HTTPS` 또는 `HTTPS only`여야 한다.
   - Response headers policy: 이미 연결된 정책이 있는지 확인한다. behavior에는 정책을 하나만 지정할 수 있으므로, 사용자 정의 정책이 연결되어 있으면 그 정책에 아래 HSTS 설정을 더한다. 관리형 정책이 연결되어 있으면 같은 설정의 사용자 정의 정책을 만들어 HSTS를 더한 뒤 교체한다.
2. **인증서.** 배포판 General 탭의 Custom SSL certificate가 ACM 인증서인지, 만료일과 자동 갱신 상태(DNS 검증 레코드 유지 여부)를 확인한다. `grafana.jarihana.com`은 Nginx ACME 모듈이 80 포트의 HTTP-01로 갱신하므로, 모니터링 EC2 보안 그룹의 80 인바운드가 열려 있는지도 함께 본다. HSTS를 적용한 뒤에는 인증서 오류를 사용자가 우회할 수 없으므로 곧바로 접속 장애가 된다.
3. **하위 도메인.** 가비아 DNS의 레코드 목록에서 모든 하위 도메인이 유효한 인증서로 https를 제공하는지 확인한다. 하나라도 http로만 응답하면 그 호스트를 https로 바꾸기 전까지 정책의 `includeSubDomains`를 끄고 진행한다. 2026-11-26 기준으로 가비아 DNS의 하위 도메인은 ACM 검증용 CNAME을 제외하면 `dev.jarihana.com`(개발 CloudFront)과 `grafana.jarihana.com`(Nginx, Let's Encrypt) 두 개이며, 둘 다 https를 확인하였다.
4. **적용 전 상태.** [4. 확인](#4-확인)의 명령을 한 번 실행하여 모든 응답에 헤더가 없는 상태를 남긴다.

## 2. 정책 만들기

CloudFront 콘솔에서 Policies, Response headers 탭, Create response headers policy 순서로 들어가 다음과 같이 만든다.

| 항목 | 값 |
| --- | --- |
| Name | `jarihana-hsts` |
| Description | `HSTS only. infra/docs/adr/0010-cloudfront-hsts.md` |
| Cross-origin resource sharing(CORS) | 설정하지 않는다 |
| Security headers의 Strict-Transport-Security | 켠다 |
| max-age | `300` |
| includeSubDomains | 켠다 |
| preload | 끈다 |
| Origin override | 켠다 |
| 그 밖의 Security headers, Custom headers, Remove headers, Server-Timing | 설정하지 않는다 |

AWS CLI를 사용할 때는 다음 설정 파일로 같은 정책을 만든다.

```json
{
  "Name": "jarihana-hsts",
  "Comment": "HSTS only. infra/docs/adr/0010-cloudfront-hsts.md",
  "SecurityHeadersConfig": {
    "StrictTransportSecurity": {
      "AccessControlMaxAgeSec": 300,
      "IncludeSubdomains": true,
      "Preload": false,
      "Override": true
    }
  }
}
```

```bash
aws cloudfront create-response-headers-policy \
  --response-headers-policy-config file://hsts-policy.json
```

만든 정책의 ID를 [적용 기록](#적용-기록)에 남긴다.

## 3. 단계별 적용

| 단계 | 할 일 | max-age | 관찰 기간 | 다음 단계로 넘어가는 조건 |
| --- | --- | --- | --- | --- |
| 1 | 개발 배포판의 모든 behavior에 정책 연결 | `300`(5분) | 1일 | 개발 확인 명령 통과, 로그인, GitHub OAuth, 아지트 WebSocket 접속 정상 |
| 2 | 운영 배포판의 모든 behavior에 정책 연결 | `300` | 1일 | 운영 확인 명령 통과, `grafana.jarihana.com` 접속 정상, Sentry와 Grafana에서 오류 증가 없음 |
| 3 | 정책의 max-age 수정 | `604800`(7일) | 7일 | 확인 명령 통과, 접속 문의 없음 |
| 4 | 정책의 max-age 수정 | `2592000`(30일) | 30일 | 확인 명령 통과, 접속 문의 없음 |
| 5 | 정책의 max-age 수정 | `31536000`(1년) | 없음 | 없음 |

behavior에 정책을 연결하는 방법은 다음과 같다.

1. 배포판의 Behaviors 탭에서 behavior를 고르고 Edit를 누른다.
2. Response headers policy에서 `jarihana-hsts`를 고르고 Save changes를 누른다.
3. 배포판의 모든 behavior에 반복한다.
4. 배포판의 Last modified가 Deploying에서 날짜로 바뀐 뒤 [4. 확인](#4-확인)을 실행한다.

3단계부터는 정책만 수정한다. 2026-11-29 3단계에서는 정책을 수정해도 두 배포판의 Last modified가 바뀌지 않았고 Deploying 상태도 나타나지 않았다. 그러므로 배포판 상태가 아니라 확인 명령의 `max-age` 값으로 반영 여부를 점검한다. 이때는 저장 후 1분 안에 모든 확인 URL에 새 값이 나왔다.

## 4. 확인

### 응답 헤더

```bash
for url in \
  https://jarihana.com/ \
  https://jarihana.com/api/ \
  https://jarihana.com/groups/1 \
  https://jarihana.com/does-not-exist.png \
  https://dev.jarihana.com/ \
  https://dev.jarihana.com/api/; do
  printf '%s\t' "$url"
  curl -s -o /dev/null -D - --max-time 10 "$url" \
    | grep -i '^strict-transport-security' || echo '(없음)'
done
```

Windows PowerShell에서는 `curl` 대신 `curl.exe`로 실행한다.

모든 URL에서 현재 단계의 값(예: `strict-transport-security: max-age=300; includeSubDomains`)이 나와야 한다. `max-age`가 정책 값과 다르거나 `preload`가 붙어 있으면 Origin override 설정을 다시 확인한다. `/api/`의 `401`과 없는 파일의 `403`처럼 오류 응답에 헤더가 없으면 [적용 기록](#적용-기록)의 비고에 남긴다. HTML 응답에 헤더가 붙어 있으면 브라우저는 정책을 받으므로 다음 단계를 막는 조건은 아니다.

http 요청은 지금처럼 CloudFront의 `301`이 유지되어야 한다. http 응답에 붙은 HSTS 헤더는 브라우저가 무시하므로 확인하지 않는다.

```bash
curl -s -o /dev/null -D - http://jarihana.com/ | grep -i -E '^HTTP|^location'
```

### 브라우저

1. Chrome으로 `https://jarihana.com/`에 한 번 접속한다.
2. `chrome://net-internals/#hsts`의 Query HSTS/PKP domain에 `jarihana.com`을 입력한다. `dynamic_sts_expiry`가 현재 max-age만큼 뒤의 시각이고 `dynamic_sts_include_subdomains`가 `true`여야 한다.
3. 개발자 도구의 Network 탭을 연 채로 주소창에 `http://jarihana.com/`을 입력한다. 첫 요청이 네트워크로 나가지 않고 `307 Internal Redirect`로 표시되면 HSTS가 동작하는 것이다.
4. 같은 브라우저에서 `http://grafana.jarihana.com/`을 입력한다. 첫 요청이 `307 Internal Redirect`로 https로 바뀌고 Grafana 로그인 화면이 열려야 한다. 인증서 오류로 열리지 않으면 즉시 [5. 되돌리기](#5-되돌리기)를 따른다.

## 5. 되돌리기

정책 연결만 해제하면 새 응답에 헤더가 붙지 않을 뿐, 이미 정책을 받은 브라우저는 `max-age`가 끝날 때까지 https만 사용한다. 브라우저에 남은 정책을 지우려면 다음 순서를 따른다.

1. `jarihana-hsts` 정책의 max-age를 `0`으로 수정한다. Origin override는 켠 상태로 둔다.
2. 확인 명령으로 모든 응답에 `max-age=0`이 나오는지 확인한다.
3. 직전 max-age 기간 동안 이 상태를 유지한다. 그동안 다시 방문한 브라우저가 정책을 지운다.
4. 그 뒤에 behavior에서 정책 연결을 해제한다.

인증서 문제처럼 https 연결 자체가 실패하는 상황에서는 `max-age=0`도 브라우저에 전달되지 않는다. 이 경우에는 인증서를 고치는 것 외에 복구 방법이 없다.

## 적용 기록

| 날짜 | 단계 | 배포판 | 정책 ID | max-age | 확인한 사람 | 비고 |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-11-23 | 적용 전 | 운영, 개발 | 없음 | 없음 | 요크 | 모든 https 응답에 헤더 없음. `grafana.jarihana.com`은 http만 응답 |
| 2026-11-26 | 사전 확인 | 운영, 개발 | 없음 | 없음 | 요크 | #715 배포 후 `grafana.jarihana.com` https 확인(Let's Encrypt, 2027-02-24 만료). `includeSubDomains`를 켜도록 정책 값 변경 |
| 2026-11-26 | 사전 확인(콘솔) | 운영, 개발 | 없음 | 없음 | 요크 | 두 배포판 모든 behavior가 `Redirect HTTP to HTTPS`이고 response headers policy가 없음. ACM 인증서 `jarihana.com`(운영)과 `*.jarihana.com`(개발) 모두 2027-03-07 08:59(KST) 만료, 갱신 적격, DNS 검증 CNAME 조회됨. `grafana.jarihana.com`은 80 포트에서 301과 `/api/health` 200 응답. 가비아 DNS 전체 목록은 2단계 전에 확인 |
| 2026-11-26 | 정책 생성 | 해당 없음 | `a52b6350-b280-4834-9c4a-012d5a275685` | `300` | 요크 | `includeSubDomains` 켬, preload 끔, Origin override 켬, 다른 헤더 없음 |
| 2026-11-26 | 1 | 개발(`E33XV6JTG8NPYF`) | `a52b6350-b280-4834-9c4a-012d5a275685` | `300` | 요크 | behavior 5개에 연결, 13:17(KST) 배포 완료. `/`, `/groups/1`(200), `/api/`(401), `/api/oauth/github/callback`(400), 없는 파일, `/images/*`, `/images/groups/*`(403), `/ws/realtime/*`(404) 응답 모두 `max-age=300; includeSubDomains`. http 요청은 CloudFront 301 유지(헤더 없음). Chrome에서 `http://dev.jarihana.com/`이 `307`로 바뀌고, 로그인 세션, 아지트 realtime 연결, `grafana.jarihana.com` 접속 정상. GitHub OAuth 로그인 전체 흐름은 다시 실행하지 않음 |
| 2026-11-26 | 사전 확인(DNS) | 운영 | 없음 | 없음 | 요크 | 가비아 DNS의 하위 도메인은 ACM 검증용 CNAME을 제외하면 `dev`, `grafana` 두 개뿐임 |
| 2026-11-26 | 2 | 운영(`E1YDHL1SDC4C1C`) | `a52b6350-b280-4834-9c4a-012d5a275685` | `300` | 요크 | 1단계 관찰을 1일 대신 직전 max-age(5분) 이상인 약 10분으로 줄여 진행. behavior 4개에 연결, 13:29(KST) 배포 완료. `/`, `/groups/1`(200), `/api/`(401), `/api/oauth/github/callback`, `/ws/realtime`(400), 없는 파일, `/images/*`(403) 응답 모두 `max-age=300; includeSubDomains`. http 요청은 CloudFront 301 유지. Chrome에서 `http://jarihana.com/`이 `307`로 바뀌고 로그인 세션 정상. Grafana는 자체 HSTS 헤더가 없는데 `http://grafana.jarihana.com/`이 `307`로 바뀌어 `includeSubDomains` 적용을 확인, 화면 정상. 운영 아지트 realtime 접속은 실제 사용자에게 보이므로 확인하지 않음 |
| 2026-11-29 | 2단계 관찰 | 운영, 개발 | `a52b6350-b280-4834-9c4a-012d5a275685` | `300` | 요크 | 11-26 13:29부터 약 3일 관찰. Grafana의 `[prod]`, `[dev] HTTP 500 오류` 알림 상태 변화 없음. 헬스체크 알림은 11-26 12:30 prod 30초(HSTS 적용 전, Monitoring Deploy 직후)와 13:49 dev 20초(`Backend Development Deploy` 실행 중)뿐. 운영 백엔드 `http_server_requests_seconds_count`의 하루 합계(13:30 기준)는 적용 전 200 응답 2671, 2737, 2211건과 적용 후 2191, 2136, 2178건, 5xx는 적용 전 503 5건과 적용 후 0건. CloudFront 운영 배포판 1주 그래프에서 4xx 오류율 증가 없음, 5xx는 0 근처. 인증서 만료일 변화 없음. Sentry는 조직 멤버 비활성으로 확인하지 못함 |
| 2026-11-29 | 3 | 운영, 개발 | `a52b6350-b280-4834-9c4a-012d5a275685` | `604800` | 요크 | 16:32(KST) 정책 max-age만 수정. 16:33 확인 시 운영 `/`, `/groups/1`(200), `/api/`(401), `/ws/realtime`(400), 없는 파일, `/images/*`(403)와 개발 `/`, `/api/`, `/images/groups/*`, `/ws/realtime/*` 응답 모두 `max-age=604800; includeSubDomains`. http 요청은 CloudFront 301 유지. 두 배포판 Last modified는 11-26 값 그대로 |

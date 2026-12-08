# ADR 0001. 프론트엔드 기술 스택

- 상태: 채택
- 기준: 현재 저장소 구현과 `package.json`

## 배경

자리하나 프론트엔드는 브라우저에서 실행되는 React 앱이다. 코드는 JavaScript와 JSX로 작성하고,
Webpack과 Babel로 빌드하며 Jest로 테스트한다.

## 결정

- 개발과 빌드에는 Node.js `24.x`를 사용하고 npm `10+`로 패키지를 관리한다.
- 앱 코드는 JavaScript와 JSX로 작성한다.
- 화면은 React로 구성하고, 페이지 이동에는 React Router를, 서버 데이터 관리에는 TanStack Query를 쓴다.
- React Hook Form으로 폼을 관리하고 Zod로 입력값을 검증한다.
- HTTP 요청에는 `ky`를 사용한다.
- Webpack으로 번들을 만들고 Babel로 코드를 변환한다.
- 스타일은 Tailwind CSS와 PostCSS로 처리하고 공통 값은 CSS 사용자 지정 속성으로 관리한다.
- 단위 테스트와 컴포넌트 테스트에는 Jest와 React Testing Library를 사용한다.
- 브라우저 동작은 Playwright로, 접근성은 axe-core Playwright로 확인한다.
- ESLint로 코드를 검사하고 Prettier로 형식을 맞춘다.
- TypeScript, Vite, Vitest는 사용하지 않는다.

## 결과

- 의존성 버전은 `package.json`과 `package-lock.json`에서 관리한다.
- 프론트엔드를 구현할 때는 JavaScript와 JSX, 현재 Webpack과 Babel 구성을 기준으로 삼는다.
- 새 기술을 도입하기 전에 이 문서에 결정과 영향 범위를 기록한다.

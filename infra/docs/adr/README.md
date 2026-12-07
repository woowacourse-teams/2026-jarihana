# 인프라 ADR 목록

인프라 기술 결정과 적용 상태를 이 목록에 기록한다. 번호는 백엔드와 프론트엔드 ADR에서 쓰는
번호와 별도로 매긴다. 다른 영역에서 인프라 ADR을 참조할 때는 영역 이름과 번호를 함께 쓴다.
[ADR 문서 컨벤션](../../../docs/repository-conventions/adr.md)

## 기록된 결정

| 번호 | 제목 | 상태 | 날짜 | 대체 관계 |
| --- | --- | --- | --- | --- |
| 0001 | [로컬 Alloy에서 지표는 Prometheus로, 로그는 Loki로 보낸다](0001-local-alloy-observability.md) | 채택(초기 설정 작성, 미배포) | 2026-10-03 | Alloy, Prometheus, Loki, Grafana로 수집하고 조회한다. 기본 앱 로그 수집을 적용했다 |
| 0002 | [개발과 운영 환경에서 RDS PostgreSQL을 사용한다](0002-rds-deployment-database.md) | 채택(2026-10-12에 최신 develop 통합 후 개정) | 2026-10-05 | [백엔드 ADR 0009](../../../backend/docs/adr/0009-aws-deployment-topology.md)의 개발과 운영 호스트 공유 결정을 대체 |
| 0003 | [Java Agent와 로컬 Alloy로 수집한 트레이스를 Tempo에 저장한다](0003-tempo-tracing.md) | 채택 후 기본 비활성(ADR 0004) | 2026-10-09 | ADR 0001의 트레이스 도입 보류를 해제, 이후 선택 구성으로 변경 |
| 0004 | [Tempo를 기본 실행에서 제외하고 JDBC 메트릭으로 DB 호출을 관찰한다](0004-disable-tempo-by-default.md) | 채택(저장소 구성 반영, AWS 미배포) | 2026-10-13 | 메모리 부족으로 ADR 0003의 상시 실행을 중단하고 JDBC 지표로 대시보드를 유지 |
| 0005 | [별도 Nginx와 고정된 운영 EC2 두 대로 Blue-Green 배포한다](0005-nginx-ec2-blue-green-deployment.md) | 채택 | 2026-10-21 | A/B 교대, 5분 관찰, 롤백과 워커 인계, 호환성을 유지하는 DB 변경을 결정. 기존 이미지 공급 방식 유지 |
| 0006 | [프론트엔드 원본을 S3에 보관하고 백엔드와 함께 복구한다](0006-s3-paired-frontend-rollback.md) | 채택 | 2026-10-29 | ADR 0005의 prod 배포와 복구를 프론트엔드 릴리스 쌍으로 확장 |
| 0007 | [아지트 상태를 별도 Spring 실시간 앱에서 처리한다](0007-clubhouse-realtime-service.md) | 채택. 로컬 구현과 검증, 운영 적용 미확인 | 2026-11-12 | M1과 M2의 독립 앱, DB 직접 조회, 환경과 방의 분리, 입장 키 |
| 0008 | [기존 환경 설정으로 공용 realtime 컨테이너를 배포한다](0008-shared-realtime-deployment.md) | 채택. 구성 구현, 운영 적용 미확인 | 2026-11-13 | ADR 0007의 배포 상세. 기존 Environment 준비 작업, CloudFront 8080, 복구와 관측 |
| 0009 | [프로젝터 화면 공유는 LiveKit SFU를 사용하고 구현은 보류한다](0009-projector-livekit-direction.md) | 방향 채택. M3 구현과 네트워크 구성 보류 | 2026-11-13 | 초기 P2P와 coturn 구상을 변경. 현재 M1과 M2 배포에는 미포함 |
| 0010 | [CloudFront 응답 헤더 정책으로 HSTS를 적용한다](0010-cloudfront-hsts.md) | 채택(2026-11-29 운영, 개발 배포판 `max-age=604800` 적용, 30일 단계 전) | 2026-11-23 | 신규. 하위 도메인 포함(11-26 개정), preload 제외, max-age 단계적 확대, [적용 절차](../operations/cloudfront-hsts.md) |

아지트 논의의 전체 흐름과 상위 설계는
[아지트 멀티플레이 아키텍처와 결정 이력](../../../realtime/docs/clubhouse-realtime-architecture.md)에 있다.
인프라 ADR 0007~0009는 설계 결정과 저장소 구현 상태를 구분해 기록한다. 실제 실행 결과는
[M1과 M2 검증 기록](../../realtime/VERIFICATION.md)에서 확인할 수 있다.

## 배포 ADR의 운영 적용 상태

인프라 ADR 0005와 0006의 채택 여부는 설계 결정에 대한 기록이다. 실제 적용 버전과 운영에서
확인한 근거 및 아직 확인하지 못한 범위는 배포 문서에서 관리한다.
[배포 실행의 운영 적용 상태](../../blue-green-deploy/docs/deployment.md#운영-적용-상태)

## 문서 이동 이력

2026-10-05에 모니터링 문서를 인프라 영역으로 모으면서, 병합 전 백엔드 ADR 0015였던
문서를 인프라 ADR 0001로 옮겼다. 결정 내용과 최초 작성 날짜는 유지한다.

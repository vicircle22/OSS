# ADR-0002: AI SUMMIT 구현 스택을 TypeScript 단일 언어로 변경

- 상태: Proposed — 저장소 소유자가 2026-11-28 결정, 공동 작업자 확인 대기
- 제안일: 2026-11-28
- 제안자 / 검토자: 저장소 소유자 / 공동 작업자 확인 전
- 근거: `feature/ai-summit-mvp` PR, [PRD 9장 기술 구조](../AI-SUMMIT-PRD.md)
- 대체하는 기록: PRD 9장의 Java·Spring Boot 백엔드 안

## 배경과 해결할 문제

PRD는 React + Spring Boot + PostgreSQL 구성을 제안했다. 남은 9~13주차 과제(npm 패키지 배포, Jest 계열 단위 테스트 80%, Feature Flag, A/B 실험)의 마감이 모두 2026-12-13이다. 13주차 A/B는 2주 동안 운영해야 하므로 배포 가능한 앱이 11월 말에 필요하다.

## 판단 기준

- 남은 2주 안에 배포까지 마칠 수 있는가
- 과제가 요구하는 npm·Jest 계열 도구를 그대로 증빙할 수 있는가
- 프론트와 백엔드가 같은 검증·플래그 로직을 공유할 수 있는가
- 무료 등급으로 배포할 수 있는가

## 검토한 대안

| 대안 | 장점 | 단점·위험 | 채택/보류 이유 |
|---|---|---|---|
| PRD대로 Spring Boot | 원래 설계와 일치, 타입 안정성 | 언어 두 개, npm 과제는 프론트에서만 증빙, 작업량 증가 | 일정상 보류 |
| Node(Fastify) + React, 공용 TS 패키지 | 한 언어, 공용 패키지를 GitHub Packages로 배포, Vitest 하나로 전 영역 테스트 | PRD 스택과 달라짐 | 채택 |

## 결정 또는 제안

- `summit/packages/core`: URL 정규화, LLM 응답 검증, Feature Flag, A/B 할당, 진행률 계산. `@vicircle22/ai-summit-core`로 GitHub Packages에 배포
- `summit/apps/api`: Fastify + PostgreSQL. `DATABASE_URL`이 없으면 PGlite(WASM PostgreSQL)로 동작
- `summit/apps/web`: React + Vite
- 배포: API는 Docker 이미지 → GHCR → Render, 웹은 GitHub Pages(PR 프리뷰 포함)
- LLM: OpenAI. 키가 없거나 `real_llm` 플래그가 꺼져 있으면 오프라인 모의 분석

## 결과와 비용

- 얻는 점: 한 언어로 테스트·빌드·배포를 통일한다. 공용 로직이 패키지 하나에 모인다.
- 포기하는 점: PRD에 적은 Spring worker 대신 프로세스 내부 작업 실행기를 쓴다. 서버가 여러 대로 늘면 작업 큐가 필요하다.
- 남은 질문: Render 무료 등급의 유휴 슬립이 A/B 지표에 주는 영향

## 검증·되돌리기

- 검증: CI의 커버리지 80% 게이트, 컨테이너 `/health` 확인, 배포 후 `/health`의 version이 커밋 SHA와 같은지 확인
- 되돌리기: REST 계약(`/api/v1`)과 DB 스키마는 PRD 8장 초안을 따르므로 백엔드만 Spring Boot로 바꿔도 웹은 그대로 쓸 수 있다.

## 변경 기록

- 2026-11-28: 저장소 소유자 결정으로 제안. 공동 작업자 확인 후 Accepted로 변경 예정

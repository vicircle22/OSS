# AI SUMMIT 구현

AI 자료를 저장하면 구조화 요약과 Action Item을 만들어 주는 서비스의 MVP입니다. 요구사항은 [PRD](../docs/AI-SUMMIT-PRD.md), 기술 선택 이유는 [ADR-0002](../docs/adr/0002-ai-summit-typescript-stack.md)에 있습니다.

## 구성

| 경로 | 내용 |
|---|---|
| `packages/core` | 공용 로직 패키지 `@vicircle22/ai-summit-core`: URL 정규화, LLM 응답 검증, Feature Flag, A/B 할당, 진행률·태그 |
| `apps/api` | Fastify REST API (`/api/v1`), PostgreSQL, 비동기 분석 작업, `/health`, `/metrics` |
| `apps/web` | React + Vite 화면 4개(목록, 저장, 상세, 행동) |

## 로컬 실행

Node 22 이상이 필요합니다.

```bash
cd summit
npm ci
npm run build -w @vicircle22/ai-summit-core
npm run dev -w @ai-summit/api     # http://localhost:8080 (DB 없이 PGlite로 실행)
npm run dev -w @ai-summit/web     # http://localhost:5173
```

PostgreSQL까지 포함한 컨테이너 실행:

```bash
cd summit
docker compose up --build         # API http://localhost:8080, DB localhost:5432
```

`OPENAI_API_KEY`가 없으면 오프라인 모의 분석을 사용합니다. 실제 OpenAI 호출은 `APP_ENV`가 `production` 또는 `preview`이고 `real_llm` 플래그가 켜져 있을 때만 합니다. 키는 서버 환경변수로만 넣고 저장소에 올리지 않습니다.

## 테스트

```bash
npm run typecheck
npm run test:coverage             # 패키지별 커버리지 80% 미만이면 실패
```

core 패키지는 TDD로 만들었습니다. 기능마다 `test(core): ... (red)` 커밋 다음에 `feat(core): ... (green)` 커밋이 이어집니다.

## Feature Flag

| 키 | 종류 | 동작 |
|---|---|---|
| `summary_layout` | A/B 실험 | `classic`(요약 먼저) / `action_first`(행동 먼저), 50:50. 방문자 ID 해시로 항상 같은 그룹 |
| `auto_analysis` | 환경 토글 | 저장 직후 자동 분석. 끄면 분석 버튼을 눌러야 함 |
| `insights_panel` | 대상 사용자 + 점진 배포 | `BETA_USERS`의 방문자에게만 학습 현황 패널 표시, 비율로 확대 가능 |
| `real_llm` | 킬 스위치 | 끄면 OpenAI 대신 모의 분석 |

운영 중에는 `FLAG_OVERRIDES` 환경변수로 바꿉니다. 예: `real_llm=off,insights_panel=25`.

A/B 결과는 `GET /api/v1/experiments/summary_layout`에서 그룹별 `summary_viewed → action_completed` 방문자 전환율로 확인합니다.

## 배포

`.github/workflows/summit-ci.yml`이 다음을 수행합니다.

1. 타입 검사, 테스트, 커버리지 게이트
2. Docker 이미지 빌드 후 컨테이너를 띄워 `/health`와 저장 API 확인
3. main에서 GHCR(`ghcr.io/vicircle22/ai-summit-api`) 푸시 → Render 배포 훅 호출 → 새 버전의 `/health` 확인
4. main에서 웹을 GitHub Pages에 배포, PR마다 `pr-preview/pr-번호/`에 프리뷰

배포에 필요한 저장소 설정:

| 이름 | 종류 | 값 |
|---|---|---|
| `RENDER_DEPLOY_HOOK_URL` | Secret | Render 서비스의 Deploy Hook URL |
| `SUMMIT_API_URL` | Variable | Render API 주소 (예: `https://ai-summit-api.onrender.com`) |

Render 서비스 환경변수: `APP_ENV=production`, `DATABASE_URL`, `OPENAI_API_KEY`, `CORS_ORIGINS=https://vicircle22.github.io`.

# OSS — AI SUMMIT

OSS 개발 과목 프로젝트 REPO

컴퓨터공학과 이승원, 컴퓨터공학과 이규호 공동 작업

## AI SUMMIT 구현 (9~13주차 과제 기반)

- [구현 안내·실행·플래그·배포 설정](summit/README.md)
- [기술 스택 변경 기록 ADR-0002](docs/adr/0002-ai-summit-typescript-stack.md)
- [CI/CD 실행 내역](https://github.com/vicircle22/OSS/actions/workflows/summit-ci.yml)

## 8주차 — 워크플로우 최적화

- [구현·제출 안내](docs/Week8-Submission.md): 9개 Matrix, Reusable Workflow·Composite Action, 캐시, 변경 파일 기반 선택 배포
- [실측 전후 비교 리포트](docs/Week8-Performance.md)
- [캐시 비교 실행·보고서](https://github.com/vicircle22/OSS/actions/workflows/cache-benchmark.yml)
- [최적화 CI/CD 실행](https://github.com/vicircle22/OSS/actions/workflows/python-ci-cd.yml)

## 7주차 — Python CI/CD

- [Workflow YAML](.github/workflows/python-ci-cd.yml) · [Actions 실행 내역](https://github.com/vicircle22/OSS/actions/workflows/python-ci-cd.yml)
- [요구사항·Secrets·Matrix·아티팩트·배포 설명](docs/Week7-Submission.md)
- [검증된 다운로드 패키지](https://github.com/vicircle22/OSS/releases): Build → 6개 Python/OS Lint·Test → main에서 Release 배포

## 6주차 — 오픈소스 실습 및 Inner Source 계획

- [MIT 라이선스](LICENSE)에서 사용·수정·재배포 조건을 확인할 수 있습니다.
- [기여 안내](CONTRIBUTING.md)에서 이슈 등록, 로컬 검증, PR 제출 절차를 확인할 수 있습니다.
- [행동 강령](CODE_OF_CONDUCT.md)에서 협업 기준과 위반 신고 절차를 확인할 수 있습니다.
- [라이선스 비교 및 Inner Source 로드맵](docs/Week6-OSS-Inner-Source.md)에 선택 과제를 정리했습니다.

## 5주차 — 비동기 협업 체계

- [제출용 Wiki 홈](https://github.com/vicircle22/OSS/wiki)
- [Getting Started](https://github.com/vicircle22/OSS/wiki/Getting-Started) · [Development Guide](https://github.com/vicircle22/OSS/wiki/Development-Guide) · [Troubleshooting](https://github.com/vicircle22/OSS/wiki/Troubleshooting)
- [Wiki 문서 사본](docs/wiki/) · [ADR 템플릿과 기록](docs/adr/)
- [자동응답·SLA·주간 요약 초안](docs/automation/) · [RFC·카테고리 설계 초안](docs/rfc/0001-async-response-policy.md)
- [실행·검증·선택 항목 상태](docs/Week5-Submission.md)

## 4주차 — GitHub Flow와 코드 리뷰

- [기여·브랜치·커밋·검증·병합 안내](CONTRIBUTING.md)
- [공동 검토 담당자](.github/CODEOWNERS)
- [4주차 작업·리뷰·검증 기록과 남은 절차](docs/Week4-Submission.md)
- [PR #17: Conventional Commits와 PR 제목 검사](https://github.com/vicircle22/OSS/pull/17)
- [PR #18: PR 템플릿·리뷰 가이드](https://github.com/vicircle22/OSS/pull/18)

서로 다른 PR 3건에 실제 검토 근거와 `[MUST]`·`[SHOULD]` 피드백을 남깁니다.
AI·작성자 자체 점검과 동료의 독립 리뷰는 구분하며, 동료 리뷰 후 병합합니다.
보호 규칙은 저장소 소유자 설정이 필요하며, 문서·CODEOWNERS만으로 강제되지 않습니다.

## AI SUMMIT — 기획 산출물

AI 정보 저장·구조화 요약·Action Item 관리 서비스의 16주 MVP 설계입니다.

- [PRD](docs/AI-SUMMIT-PRD.md): 사용자·범위·요구사항·인수 조건·데이터 모델·API·16주 완료 기준
- [와이어프레임 화면 명세](docs/AI-SUMMIT-Wireframes.md): 네 화면, 모바일 배치, 상태·상호작용, 검토 시나리오
- [인터랙티브 와이어프레임](docs/wireframes/index.html): 설치나 외부 라이브러리 없이 브라우저에서 열기

`docs/wireframes/index.html`을 브라우저에서 열고 화면 선택·Desktop/Mobile·상태 예시로 검토할 수 있습니다. 일반 버튼으로도 검색·저장·편집·행동 완료·삭제 흐름을 확인할 수 있습니다. 예시 데이터만 사용하며 새로고침하면 초기화됩니다.

로컬 미리보기가 필요하면 Python이 설치된 환경에서 프로젝트 루트 기준으로 실행하세요.

```powershell
python -m http.server 8765 --bind 127.0.0.1 --directory docs
```

이후 `http://127.0.0.1:8765/wireframes/`를 엽니다. 이 명령은 로컬 검토용이며 배포 명령이 아닙니다.

원래 제안에 없던 로그인 범위·입력 제한·재분석 정책·평가 수치는 PRD에서 가정 또는 제안으로 구분했습니다. 실제 서비스 구현·LLM 연결·공개 배포는 포함되지 않습니다.

## 기존 자료

- [AI_SUMMIT](AI_SUMMIT): 기존 AI 관련 자료

## 2주차 — DORA 메트릭 수집 자동화

GitHub Actions로 **Lead Time, Deployment Frequency, MTTR, Change Failure Rate**를 수집한다. 최근 28일·주별 지표와 원본 근거를 주간 보고서로 생성하며 JSON·보고서·HTML/SVG 대시보드를 실행 아티팩트에 저장한다. 매주 월요일 09:00 KST에 자동 실행하고 배포 상태 및 장애 이슈 변경 시 갱신한다.

- [자동 수집 워크플로우](.github/workflows/metrics.yml)
- [Actions 실행 결과 및 주간 보고서](https://github.com/vicircle22/OSS/actions/workflows/metrics.yml)
- [수집 코드](scripts/dora/collect.py)
- [측정 정의·실행·배포/장애 연동·백업 복원 안내](docs/dora/README.md)
- [대시보드 HTML 시안](docs/dora/example/index.html) / [JSON 예시](docs/dora/example/metrics.json)

아래는 **예시 데이터로 만든 대시보드 시안**이다. 실제 운영 수치는 Actions 실행의 Summary와 `dora-metrics-*` 아티팩트에서 확인한다. 운영 배포 또는 장애 기록이 없으면 **데이터 없음**으로 표시한다.

![DORA 4개 지표 대시보드 시안 — 예시 데이터](docs/dora/dashboard-preview.jpg)

[자동 생성 SVG 원본](docs/dora/example/dashboard.svg)

변경 전 저장소 스냅샷: [`backup-pre-dora-20261012-ebdd019`](https://github.com/vicircle22/OSS/tree/backup-pre-dora-20261012-ebdd019) (원래 커밋 `ebdd019`). 복원 절차는 위 안내에 포함되어 있다.

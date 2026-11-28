import type { FlagDefinition } from '@vicircle22/ai-summit-core';

export const SUMMARY_LAYOUT_EXPERIMENT = 'summary_layout';

/**
 * Flag catalogue. Runtime overrides come from FLAG_OVERRIDES (e.g. "real_llm=off,insights_panel=25"),
 * beta testers from BETA_USERS (comma separated visitor IDs).
 */
export function flagDefinitions(betaUsers: string[]): FlagDefinition[] {
  return [
    {
      key: SUMMARY_LAYOUT_EXPERIMENT,
      description: 'A/B: 요약 화면 배치. classic=요약 먼저, action_first=행동 먼저. 지표: 행동 완료율',
      enabled: true,
      variants: [
        { name: 'classic', weight: 50 },
        { name: 'action_first', weight: 50 },
      ],
    },
    {
      key: 'auto_analysis',
      description: '저장 직후 자동으로 AI 분석 시작. 끄면 사용자가 분석 버튼을 눌러야 함',
      enabled: true,
      environments: ['production', 'preview', 'development', 'test'],
    },
    {
      key: 'insights_panel',
      description: '베타: 목록 상단 학습 현황 패널. 대상 사용자 + 점진 배포',
      enabled: true,
      allowUsers: betaUsers,
      rolloutPercent: 0,
    },
    {
      key: 'real_llm',
      description: '킬 스위치: 켜면 OpenAI, 끄면 오프라인 모의 분석. API 키가 없으면 항상 모의 분석',
      enabled: true,
      environments: ['production', 'preview'],
    },
  ];
}

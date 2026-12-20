import type { CSSProperties } from 'react';
import type { AgentId } from '../agents/agentRegistry';

export interface AgentTheme {
  readonly id: AgentId | 'split-studio';
  readonly wordmark: string;
  readonly promptRoleLabel: string;
  readonly bgHex: string;
  readonly bgAccentHex: string;
  readonly inkHex: string;
  readonly inkMutedHex: string;
  readonly pillBgHex: string;
  readonly pillInkHex: string;
  readonly accentHex: string;
  readonly dropletHex: string;
  readonly dropletAttenuationHex: string;
}

export interface DayTimelineSlot {
  readonly id: string;
  readonly timeLabel: string;
  readonly agentId: AgentId;
  readonly prompt: string;
  readonly caption: string;
  readonly theme: AgentTheme;
}

export const AGENT_THEMES: Readonly<Record<AgentId, AgentTheme>> = {
  'main-assistant': {
    id: 'main-assistant',
    wordmark: 'Jellico',
    promptRoleLabel: 'assistant',
    bgHex: '#ffb8cd',
    bgAccentHex: '#ff9ebb',
    inkHex: '#4b0d23',
    inkMutedHex: '#6c243c',
    pillBgHex: '#3f0a1d',
    pillInkHex: '#fff9fb',
    accentHex: '#ff2f68',
    dropletHex: '#ff85a6',
    dropletAttenuationHex: '#f0083e',
  },
  research: {
    id: 'research',
    wordmark: 'Research',
    promptRoleLabel: 'researcher',
    bgHex: '#f2c4a2',
    bgAccentHex: '#eab28a',
    inkHex: '#3f1e08',
    inkMutedHex: '#633519',
    pillBgHex: '#361806',
    pillInkHex: '#fff9f5',
    accentHex: '#e66c27',
    dropletHex: '#ffd7bc',
    dropletAttenuationHex: '#ff8c42',
  },
  coding: {
    id: 'coding',
    wordmark: 'Coding',
    promptRoleLabel: 'coder',
    bgHex: '#f7b97c',
    bgAccentHex: '#f0a660',
    inkHex: '#421d04',
    inkMutedHex: '#663412',
    pillBgHex: '#381803',
    pillInkHex: '#fff8f2',
    accentHex: '#ea5c0c',
    dropletHex: '#ffd4ab',
    dropletAttenuationHex: '#ff6414',
  },
  analytics: {
    id: 'analytics',
    wordmark: 'Analytics',
    promptRoleLabel: 'analyst',
    bgHex: '#f2cb44',
    bgAccentHex: '#e7bd2c',
    inkHex: '#382702',
    inkMutedHex: '#5a410b',
    pillBgHex: '#2f2002',
    pillInkHex: '#fffdf4',
    accentHex: '#c98e00',
    dropletHex: '#fff4ab',
    dropletAttenuationHex: '#f5b800',
  },
  design: {
    id: 'design',
    wordmark: 'Design',
    promptRoleLabel: 'designer',
    bgHex: '#c7abff',
    bgAccentHex: '#b492fa',
    inkHex: '#25104d',
    inkMutedHex: '#452877',
    pillBgHex: '#1f0c42',
    pillInkHex: '#faf7ff',
    accentHex: '#7d3cff',
    dropletHex: '#e4d4ff',
    dropletAttenuationHex: '#a34cff',
  },
  writing: {
    id: 'writing',
    wordmark: 'Writing',
    promptRoleLabel: 'writer',
    bgHex: '#f5add4',
    bgAccentHex: '#eb93c3',
    inkHex: '#480b2c',
    inkMutedHex: '#6d254c',
    pillBgHex: '#3c0824',
    pillInkHex: '#fff7fb',
    accentHex: '#e0288c',
    dropletHex: '#ffd0ea',
    dropletAttenuationHex: '#ff3fa8',
  },
  automation: {
    id: 'automation',
    wordmark: 'Automation',
    promptRoleLabel: 'automator',
    bgHex: '#84e0c8',
    bgAccentHex: '#6ad2b7',
    inkHex: '#07362b',
    inkMutedHex: '#195446',
    pillBgHex: '#062c23',
    pillInkHex: '#f4fffb',
    accentHex: '#009f7a',
    dropletHex: '#c7fff0',
    dropletAttenuationHex: '#00cf9c',
  },
};

export const SPLIT_STUDIO_THEME: AgentTheme = {
  id: 'split-studio',
  wordmark: 'Teamwork',
  promptRoleLabel: 'team',
  bgHex: '#cbe4ff',
  bgAccentHex: '#a8d1ff',
  inkHex: '#0b284d',
  inkMutedHex: '#264975',
  pillBgHex: '#0b284d',
  pillInkHex: '#f4f9ff',
  accentHex: '#1d75e8',
  dropletHex: '#cde6ff',
  dropletAttenuationHex: '#3b95ff',
};

export const DAY_TIMELINE_SLOTS: ReadonlyArray<DayTimelineSlot> = [
  {
    id: '9am',
    timeLabel: '9 am',
    agentId: 'research',
    prompt: 'Summarize the top 3 product signals from overnight notes',
    caption: 'Morning starts with quiet synthesis before your first stand-up.',
    theme: {
      ...AGENT_THEMES.research,
      wordmark: '9 am',
      bgHex: '#e6b08a',
      bgAccentHex: '#dc9f74',
    },
  },
  {
    id: '11am',
    timeLabel: '11 am',
    agentId: 'analytics',
    prompt: 'Compare weekly retention across new onboarding cohorts',
    caption: 'Mid-morning numbers turn into clean takeaways without a spreadsheet hunt.',
    theme: {
      ...AGENT_THEMES.analytics,
      wordmark: '11 am',
      bgHex: '#a8e058',
      bgAccentHex: '#94d040',
      inkHex: '#1f3b04',
      inkMutedHex: '#385c13',
      pillBgHex: '#1a3303',
      pillInkHex: '#f8fff0',
      accentHex: '#5ca800',
    },
  },
  {
    id: '2pm',
    timeLabel: '2 pm',
    agentId: 'coding',
    prompt: 'Patch the webhook retry loop and add edge-case tests',
    caption: 'Afternoon focus shifts straight into building, checking, and shipping.',
    theme: {
      ...AGENT_THEMES.coding,
      wordmark: '2 pm',
      bgHex: '#8ec4ff',
      bgAccentHex: '#73b4ff',
      inkHex: '#08274d',
      inkMutedHex: '#204978',
      pillBgHex: '#072242',
      pillInkHex: '#f5faff',
      accentHex: '#1b6fe0',
    },
  },
  {
    id: '6pm',
    timeLabel: '6 pm',
    agentId: 'writing',
    prompt: 'Draft the release wrap-up note in our friendly studio voice',
    caption: 'By evening he folds the whole day into a crisp note ready for review.',
    theme: {
      ...AGENT_THEMES.writing,
      wordmark: '6 pm',
      bgHex: '#f4c842',
      bgAccentHex: '#eab92a',
      inkHex: '#3b2402',
      inkMutedHex: '#5e3c0b',
      pillBgHex: '#321e02',
      pillInkHex: '#fffcf2',
      accentHex: '#cf8000',
    },
  },
];

export function getAgentTheme(agentId: AgentId): AgentTheme {
  return AGENT_THEMES[agentId];
}

export function getThemeCssVars(theme: AgentTheme): CSSProperties {
  return {
    '--theme-bg': theme.bgHex,
    '--theme-bg-accent': theme.bgAccentHex,
    '--theme-ink': theme.inkHex,
    '--theme-ink-muted': theme.inkMutedHex,
    '--theme-pill-bg': theme.pillBgHex,
    '--theme-pill-ink': theme.pillInkHex,
    '--theme-accent': theme.accentHex,
  } as CSSProperties;
}

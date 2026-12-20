import type { AgentId } from '../agents/agentRegistry';

export const MAX_SUB_AGENTS = 4;
export const PULL_SPLIT_THRESHOLD = 0.78;
export const MERGE_PROXIMITY = 1.15;

export type IntroPhase = 'entering' | 'chorus' | 'interactive';

export interface StoryStepDefinition {
  readonly index: number;
  readonly stepNumber: string;
  readonly title: string;
  readonly description: string;
  readonly stageLabel: string;
}

export const STORY_STEPS: ReadonlyArray<StoryStepDefinition> = [
  {
    index: 0,
    stepNumber: '01',
    title: 'One assistant starts the work',
    description:
      'Every request begins with one calm companion who listens, maps the goal, and plans the first move.',
    stageLabel: 'Main Assistant ready',
  },
  {
    index: 1,
    stepNumber: '02',
    title: 'He changes into the right specialist',
    description:
      'When a task calls for focused skill, he reshapes into the exact tool and mind for the job.',
    stageLabel: 'Morphed into Research Agent',
  },
  {
    index: 2,
    stepNumber: '03',
    title: 'He splits into a team when work grows',
    description:
      'Too many threads for one? He divides cleanly into parallel helpers without losing his shape or focus.',
    stageLabel: 'Split into 3 parallel agents',
  },
  {
    index: 3,
    stepNumber: '04',
    title: 'Each agent handles a separate part',
    description:
      'Research gathers sources, Coding builds the logic, and Analytics verifies the numbers side by side.',
    stageLabel: 'Specialists working in parallel',
  },
  {
    index: 4,
    stepNumber: '05',
    title: 'They merge back into one outcome',
    description:
      'Finished work folds seamlessly back into one assistant, handing you a single unified answer.',
    stageLabel: 'Merged into one clear result',
  },
];

export interface SubAgentInstance {
  readonly instanceId: string;
  readonly roleId: AgentId;
  readonly homePos: readonly [number, number, number];
  readonly spawnFrom: readonly [number, number, number];
  readonly scale: number;
  readonly phaseOffset: number;
  readonly merging: boolean;
}

export interface JellicoDebugSnapshot {
  readonly activeRole: AgentId;
  readonly renderedRoleId: AgentId;
  readonly subAgentCount: number;
  readonly subAgentRoles: ReadonlyArray<AgentId>;
  readonly selectedId: string | null;
  readonly introPhase?: IntroPhase;
  readonly primaryScreenPos: readonly [number, number];
  readonly subScreenPositions: ReadonlyArray<{
    readonly instanceId: string;
    readonly roleId: AgentId;
    readonly x: number;
    readonly y: number;
  }>;
}

export interface JellicoStoryDebugSnapshot {
  readonly activeStep: number;
  readonly visibleAgents: ReadonlyArray<AgentId>;
}

declare global {
  interface Window {
    __JELLICO_DEBUG__?: () => JellicoDebugSnapshot;
    __JELLICO_STORY_DEBUG__?: () => JellicoStoryDebugSnapshot;
  }
}

export function getPrimaryHomePosition(hasSubAgents: boolean, isPortrait: boolean): readonly [number, number, number] {
  if (isPortrait) {
    return hasSubAgents ? [0, 1.38, 0] : [0, 0.35, 0];
  }
  return [0, 0.08, 0];
}

/**
 * Computes clean, non-overlapping flanking resting slots around the primary character
 * for both desktop (1280x800) and portrait mobile (390x844) stages.
 */
export function computeSubAgentSlots(
  count: number,
  isPortrait: boolean
): ReadonlyArray<readonly [number, number, number]> {
  if (isPortrait) {
    switch (count) {
      case 1:
        return [[0, 0.14, 0.25]];
      case 2:
        return [
          [-0.9, 0.14, 0.22],
          [0.9, 0.14, 0.22],
        ];
      case 3:
        return [
          [-0.9, 0.14, 0.22],
          [0.9, 0.14, 0.22],
          [0, 2.72, -0.05],
        ];
      default:
        return [
          [-0.9, 0.14, 0.22],
          [0.9, 0.14, 0.22],
          [-0.86, 2.72, -0.05],
          [0.86, 2.72, -0.05],
        ];
    }
  }

  switch (count) {
    case 1:
      return [[2.05, 0.08, 0.16]];
    case 2:
      return [
        [-2.05, 0.08, 0.16],
        [2.05, 0.08, 0.16],
      ];
    case 3:
      return [
        [-2.12, 0.08, 0.22],
        [2.12, 0.08, 0.22],
        [-1.25, 1.56, -0.52],
      ];
    default:
      return [
        [-2.12, 0.08, 0.24],
        [2.12, 0.08, 0.24],
        [-1.36, 1.56, -0.52],
        [1.36, 1.56, -0.52],
      ];
  }
}

export function getSubAgentScale(isPortrait: boolean): number {
  return isPortrait ? 0.56 : 0.68;
}

import {
  createGummyPreset,
  STRAWBERRY_JELLY_PRESET,
  type AgentGeometryBundle,
  type JellyMaterialPreset,
} from '../geometry/jellyGeometries';
import type { AgentAnimationConfig } from '../animations/jellyMotion';
import {
  createAnalyticsBundle,
  createAutomationBundle,
  createCodingBundle,
  createDesignBundle,
  createMainAssistantBundle,
  createResearchBundle,
  createWritingBundle,
} from './geometries';

export type AgentId =
  | 'main-assistant'
  | 'research'
  | 'coding'
  | 'analytics'
  | 'design'
  | 'writing'
  | 'automation';

export interface AgentLayoutSlot {
  readonly desktopPos: readonly [number, number, number];
  readonly desktopScale: number;
  readonly mobilePos: readonly [number, number, number];
  readonly mobileScale: number;
  readonly mobileShowShadow: boolean;
  readonly baseFloatY: number;
}

export interface AgentDefinition {
  readonly id: AgentId;
  readonly name: string;
  readonly shortLabel: string;
  readonly role: string;
  readonly description: string;
  readonly preset: JellyMaterialPreset;
  readonly animation: AgentAnimationConfig;
  readonly layout: AgentLayoutSlot;
  readonly createGeometry: () => AgentGeometryBundle;
}

/**
 * Central registry for all 7 Jellico agent characters.
 * Light crystal-jelly colors match the translucent candy aesthetic of the Jellico reference sheet.
 */
export const AGENT_REGISTRY: ReadonlyArray<AgentDefinition> = [
  {
    id: 'main-assistant',
    name: 'Main Assistant',
    shortLabel: 'Main',
    role: 'Central orchestrator',
    description: 'Starts every task, reads the room, and pulls in help when needed.',
    preset: STRAWBERRY_JELLY_PRESET,
    animation: {
      floatAmp: 0.06,
      floatDuration: 1.45,
      squashMin: 0.984,
      squashMax: 1.02,
      wobbleZ: 0.012,
      wobbleX: 0.008,
      phaseOffset: 0,
    },
    layout: {
      desktopPos: [0, 0.72, -1.15],
      desktopScale: 0.98,
      mobilePos: [0, 3.05, 0],
      mobileScale: 0.8,
      mobileShowShadow: false,
      baseFloatY: 0.08,
    },
    createGeometry: createMainAssistantBundle,
  },
  {
    id: 'research',
    name: 'Research Agent',
    shortLabel: 'Research',
    role: 'Discovery & synthesis',
    description: 'Digs through sources, compares findings, and surfaces clear answers.',
    preset: createGummyPreset({
      id: 'research-peach',
      color: '#ffeadb',
      attenuationColor: '#ff9452',
      attenuationDistance: 1.75,
      thickness: 1.0,
      contactColor: '#f29568',
      causticColor: '#ffd1b3',
      shadowOpacity: 0.26,
    }),
    animation: {
      floatAmp: 0.072,
      floatDuration: 1.55,
      squashMin: 0.986,
      squashMax: 1.018,
      wobbleZ: 0.026,
      wobbleX: 0.012,
      phaseOffset: 0.14,
    },
    layout: {
      desktopPos: [-2.45, 0.74, -1.05],
      desktopScale: 0.92,
      mobilePos: [-1.26, 1.56, 0.12],
      mobileScale: 0.66,
      mobileShowShadow: false,
      baseFloatY: 0.08,
    },
    createGeometry: createResearchBundle,
  },
  {
    id: 'coding',
    name: 'Coding Agent',
    shortLabel: 'Coding',
    role: 'Implementation & debugging',
    description: 'Writes clean code, tracks down bugs, and keeps builds moving.',
    preset: createGummyPreset({
      id: 'coding-orange',
      color: '#ffd9b8',
      attenuationColor: '#ff6a1a',
      attenuationDistance: 1.35,
      thickness: 1.15,
      contactColor: '#f07136',
      causticColor: '#ffbe8a',
      shadowOpacity: 0.28,
    }),
    animation: {
      floatAmp: 0.065,
      floatDuration: 1.32,
      squashMin: 0.982,
      squashMax: 1.022,
      wobbleZ: 0.03,
      wobbleX: 0.012,
      phaseOffset: 0.31,
    },
    layout: {
      desktopPos: [-1.2, 0.05, 0.95],
      desktopScale: 0.9,
      mobilePos: [0, 1.52, 0.16],
      mobileScale: 0.66,
      mobileShowShadow: false,
      baseFloatY: 0.08,
    },
    createGeometry: createCodingBundle,
  },
  {
    id: 'analytics',
    name: 'Analytics Agent',
    shortLabel: 'Analytics',
    role: 'Metrics & forecasting',
    description: 'Spots trends in messy numbers and turns data into decisions.',
    preset: createGummyPreset({
      id: 'analytics-yellow',
      color: '#fffbd4',
      attenuationColor: '#ffd919',
      attenuationDistance: 2.0,
      thickness: 0.95,
      contactColor: '#e8c42e',
      causticColor: '#fff58a',
      shadowOpacity: 0.26,
    }),
    animation: {
      floatAmp: 0.052,
      floatDuration: 1.62,
      squashMin: 0.986,
      squashMax: 1.018,
      wobbleZ: 0.014,
      wobbleX: 0.008,
      phaseOffset: 0.48,
    },
    layout: {
      desktopPos: [2.45, 0.74, -1.05],
      desktopScale: 0.92,
      mobilePos: [1.26, 1.56, 0.12],
      mobileScale: 0.66,
      mobileShowShadow: false,
      baseFloatY: 0.08,
    },
    createGeometry: createAnalyticsBundle,
  },
  {
    id: 'design',
    name: 'Design Agent',
    shortLabel: 'Design',
    role: 'Visual systems & craft',
    description: 'Shapes layouts, palettes, and motion until every detail feels right.',
    preset: createGummyPreset({
      id: 'design-palette',
      color: '#f2e0ff',
      attenuationColor: '#b05cff',
      attenuationDistance: 1.55,
      thickness: 0.95,
      contactColor: '#b26ef0',
      causticColor: '#eac4ff',
      shadowOpacity: 0.28,
    }),
    animation: {
      floatAmp: 0.062,
      floatDuration: 1.48,
      squashMin: 0.984,
      squashMax: 1.02,
      wobbleZ: 0.022,
      wobbleX: 0.01,
      phaseOffset: 0.63,
    },
    layout: {
      desktopPos: [-3.52, 0.04, 0.85],
      desktopScale: 0.88,
      mobilePos: [-1.26, 0.14, 0.24],
      mobileScale: 0.66,
      mobileShowShadow: true,
      baseFloatY: 0.08,
    },
    createGeometry: createDesignBundle,
  },
  {
    id: 'writing',
    name: 'Writing Agent',
    shortLabel: 'Writing',
    role: 'Copy & stories',
    description: 'Drafts sharp copy, crisp docs, and stories in your voice.',
    preset: createGummyPreset({
      id: 'writing-book',
      color: '#ffe0f1',
      attenuationColor: '#ff47ad',
      attenuationDistance: 1.45,
      thickness: 1.05,
      contactColor: '#eb5ca8',
      causticColor: '#ffbae0',
      shadowOpacity: 0.28,
    }),
    animation: {
      floatAmp: 0.066,
      floatDuration: 1.42,
      squashMin: 0.984,
      squashMax: 1.02,
      wobbleZ: 0.024,
      wobbleX: 0.012,
      phaseOffset: 0.77,
    },
    layout: {
      desktopPos: [1.2, 0.05, 0.95],
      desktopScale: 0.9,
      mobilePos: [0, 0.12, 0.24],
      mobileScale: 0.66,
      mobileShowShadow: true,
      baseFloatY: 0.08,
    },
    createGeometry: createWritingBundle,
  },
  {
    id: 'automation',
    name: 'Automation Agent',
    shortLabel: 'Automation',
    role: 'Workflows & pipelines',
    description: 'Connects tools and runs repetitive steps smoothly in the background.',
    preset: createGummyPreset({
      id: 'automation-mint',
      color: '#d9fff5',
      attenuationColor: '#00e0a8',
      attenuationDistance: 1.85,
      thickness: 0.95,
      contactColor: '#2ecfa6',
      causticColor: '#9effea',
      shadowOpacity: 0.26,
    }),
    animation: {
      floatAmp: 0.058,
      floatDuration: 1.52,
      squashMin: 0.986,
      squashMax: 1.018,
      wobbleZ: 0.012,
      wobbleX: 0.008,
      spinOscillation: 0.075,
      phaseOffset: 0.89,
    },
    layout: {
      desktopPos: [3.52, 0.04, 0.85],
      desktopScale: 0.88,
      mobilePos: [1.26, 0.14, 0.24],
      mobileScale: 0.66,
      mobileShowShadow: true,
      baseFloatY: 0.08,
    },
    createGeometry: createAutomationBundle,
  },
];

export function getAgentById(id: string): AgentDefinition | undefined {
  return AGENT_REGISTRY.find((agent) => agent.id === id);
}

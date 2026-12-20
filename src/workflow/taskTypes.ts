import { AGENT_REGISTRY, type AgentId } from '../agents/agentRegistry';

export type AgentActivityStatus =
  | 'idle'
  | 'assigned'
  | 'working'
  | 'waiting'
  | 'completed'
  | 'failed';

export type TaskStatus =
  | 'loading'
  | 'proposed'
  | 'running'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type TaskMode = 'single' | 'multi';

export type ExecutionMode = 'live' | 'demo';

export type ExternalActionKind = 'send_message' | 'publish' | 'external_change';

export type ExternalActionApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface ExternalActionProposal {
  readonly id: string;
  readonly kind: ExternalActionKind;
  readonly description: string;
  readonly requiresApproval: true;
  readonly approvalStatus: ExternalActionApprovalStatus;
  readonly executed: false;
}

export interface AgentSource {
  readonly title: string;
  readonly url: string;
}

export interface TokenUsage {
  readonly inputTokens?: number;
  readonly outputTokens?: number;
  readonly totalTokens?: number;
}

export interface StructuredDeliverable {
  readonly summary: string;
  readonly deliverable: string;
  readonly keyPoints: ReadonlyArray<string>;
  readonly sources: ReadonlyArray<AgentSource>;
  readonly model: string;
  readonly usage?: TokenUsage;
}

export interface AgentRuntimeState {
  readonly status: AgentActivityStatus;
  readonly activeTaskId: string | null;
  readonly note: string;
}

export interface SubtaskItem {
  readonly id: string;
  readonly title: string;
  readonly ownerId: AgentId;
  readonly contextFocus?: string;
  readonly status: AgentActivityStatus;
  readonly output: string | null;
  readonly structured?: StructuredDeliverable | null;
  readonly error: string | null;
}

export interface WorkflowTask {
  readonly id: string;
  readonly prompt: string;
  readonly createdAt: number;
  readonly mode: TaskMode;
  readonly executionMode: ExecutionMode;
  readonly assignedAgentId: AgentId;
  readonly status: TaskStatus;
  readonly simulateFailure: boolean;
  readonly isSimulated: boolean;
  readonly rationale?: string | null;
  readonly subtasks: ReadonlyArray<SubtaskItem>;
  readonly singleOutput: string | null;
  readonly combinedSummary: string | null;
  readonly structuredResult: StructuredDeliverable | null;
  readonly externalActions: ReadonlyArray<ExternalActionProposal>;
  readonly error: string | null;
  readonly errorCode?: string | null;
}

export interface PersistedWorkspaceState {
  readonly version: 2;
  readonly executionMode: ExecutionMode;
  readonly selectedAgentId: AgentId;
  readonly activeTaskId: string | null;
  readonly tasks: ReadonlyArray<WorkflowTask>;
  readonly agentStates: Record<AgentId, AgentRuntimeState>;
}

export const ACTIVITY_STATUS_LABELS: Readonly<Record<AgentActivityStatus, string>> = {
  idle: 'Idle',
  assigned: 'Assigned',
  working: 'Working',
  waiting: 'Waiting',
  completed: 'Completed',
  failed: 'Failed',
};

export const TASK_STATUS_LABELS: Readonly<Record<TaskStatus, string>> = {
  loading: 'Loading',
  proposed: 'Proposed',
  running: 'Running',
  completed: 'Completed',
  failed: 'Failed',
  cancelled: 'Cancelled',
};

export const EXTERNAL_ACTION_LABELS: Readonly<Record<ExternalActionKind, string>> = {
  send_message: 'Send message',
  publish: 'Publish content',
  external_change: 'External change',
};

export const SPECIALIST_AGENT_IDS: ReadonlyArray<AgentId> = [
  'research',
  'coding',
  'analytics',
  'design',
  'writing',
  'automation',
];

export function createInitialAgentStates(): Record<AgentId, AgentRuntimeState> {
  const entries = AGENT_REGISTRY.map(
    (agent) =>
      [
        agent.id,
        {
          status: 'idle' as const,
          activeTaskId: null,
          note: 'Ready for a task',
        },
      ] as const
  );
  return Object.fromEntries(entries) as Record<AgentId, AgentRuntimeState>;
}

export interface JellicoWorkspaceDebugSnapshot {
  readonly executionMode?: ExecutionMode;
  readonly backendConfigured?: boolean;
  readonly selectedAgentId: AgentId;
  readonly activeTaskId: string | null;
  readonly taskCount: number;
  readonly activeTaskStatus: TaskStatus | null;
  readonly stageAgents: ReadonlyArray<AgentId>;
  readonly agentStatuses: Readonly<Record<AgentId, AgentActivityStatus>>;
}

declare global {
  interface Window {
    __JELLICO_WORKSPACE_DEBUG__?: () => JellicoWorkspaceDebugSnapshot;
  }
}

import { getAgentById, type AgentId } from '../agents/agentRegistry';
import {
  createInitialAgentStates,
  type AgentActivityStatus,
  type AgentRuntimeState,
  type AgentSource,
  type ExecutionMode,
  type ExternalActionApprovalStatus,
  type ExternalActionKind,
  type ExternalActionProposal,
  type PersistedWorkspaceState,
  type StructuredDeliverable,
  type SubtaskItem,
  type TaskMode,
  type TaskStatus,
  type TokenUsage,
  type WorkflowTask,
} from './taskTypes';

const STORAGE_KEY = 'jellico.workspace.v2';

const VALID_ACTIVITY_STATUSES = new Set<AgentActivityStatus>([
  'idle',
  'assigned',
  'working',
  'waiting',
  'completed',
  'failed',
]);

const VALID_TASK_STATUSES = new Set<TaskStatus>([
  'loading',
  'proposed',
  'running',
  'completed',
  'failed',
  'cancelled',
]);

const VALID_TASK_MODES = new Set<TaskMode>(['single', 'multi']);
const VALID_EXECUTION_MODES = new Set<ExecutionMode>(['live', 'demo']);
const VALID_ACTION_KINDS = new Set<ExternalActionKind>([
  'send_message',
  'publish',
  'external_change',
]);
const VALID_APPROVAL_STATES = new Set<ExternalActionApprovalStatus>([
  'pending',
  'approved',
  'rejected',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isAgentId(value: unknown): value is AgentId {
  return typeof value === 'string' && Boolean(getAgentById(value));
}

function isActivityStatus(value: unknown): value is AgentActivityStatus {
  return typeof value === 'string' && VALID_ACTIVITY_STATUSES.has(value as AgentActivityStatus);
}

function isTaskStatus(value: unknown): value is TaskStatus {
  return typeof value === 'string' && VALID_TASK_STATUSES.has(value as TaskStatus);
}

function isTaskMode(value: unknown): value is TaskMode {
  return typeof value === 'string' && VALID_TASK_MODES.has(value as TaskMode);
}

function parseTokenUsage(raw: unknown): TokenUsage | undefined {
  if (!isRecord(raw)) return undefined;
  const inputTokens = typeof raw['inputTokens'] === 'number' ? raw['inputTokens'] : undefined;
  const outputTokens =
    typeof raw['outputTokens'] === 'number' ? raw['outputTokens'] : undefined;
  const totalTokens = typeof raw['totalTokens'] === 'number' ? raw['totalTokens'] : undefined;
  if (inputTokens === undefined && outputTokens === undefined && totalTokens === undefined) {
    return undefined;
  }
  return { inputTokens, outputTokens, totalTokens };
}

function parseSources(raw: unknown): ReadonlyArray<AgentSource> {
  if (!Array.isArray(raw)) return [];
  const out: AgentSource[] = [];
  for (const item of raw) {
    if (isRecord(item) && typeof item['title'] === 'string' && typeof item['url'] === 'string') {
      if (/^https?:\/\//i.test(item['url'])) {
        out.push({ title: item['title'], url: item['url'] });
      }
    }
  }
  return out;
}

function parseStructuredDeliverable(raw: unknown): StructuredDeliverable | null {
  if (!isRecord(raw)) return null;
  if (
    typeof raw['summary'] !== 'string' ||
    typeof raw['deliverable'] !== 'string' ||
    typeof raw['model'] !== 'string'
  ) {
    return null;
  }
  const keyPoints = Array.isArray(raw['keyPoints'])
    ? raw['keyPoints'].filter((k): k is string => typeof k === 'string')
    : [];
  return {
    summary: raw['summary'],
    deliverable: raw['deliverable'],
    keyPoints,
    sources: parseSources(raw['sources']),
    model: raw['model'],
    usage: parseTokenUsage(raw['usage']),
  };
}

function parseExternalActions(raw: unknown): ReadonlyArray<ExternalActionProposal> {
  if (!Array.isArray(raw)) return [];
  const out: ExternalActionProposal[] = [];
  for (const item of raw) {
    if (
      !isRecord(item) ||
      typeof item['id'] !== 'string' ||
      typeof item['description'] !== 'string' ||
      typeof item['kind'] !== 'string' ||
      !VALID_ACTION_KINDS.has(item['kind'] as ExternalActionKind)
    ) {
      continue;
    }
    const approvalStatus =
      typeof item['approvalStatus'] === 'string' &&
      VALID_APPROVAL_STATES.has(item['approvalStatus'] as ExternalActionApprovalStatus)
        ? (item['approvalStatus'] as ExternalActionApprovalStatus)
        : 'pending';
    out.push({
      id: item['id'],
      kind: item['kind'] as ExternalActionKind,
      description: item['description'],
      requiresApproval: true,
      approvalStatus,
      executed: false,
    });
  }
  return out;
}

function parseSubtask(raw: unknown): SubtaskItem | null {
  if (!isRecord(raw)) return null;
  if (
    typeof raw['id'] !== 'string' ||
    typeof raw['title'] !== 'string' ||
    !isAgentId(raw['ownerId']) ||
    !isActivityStatus(raw['status'])
  ) {
    return null;
  }
  return {
    id: raw['id'],
    title: raw['title'],
    ownerId: raw['ownerId'],
    contextFocus: typeof raw['contextFocus'] === 'string' ? raw['contextFocus'] : undefined,
    status: raw['status'],
    output: typeof raw['output'] === 'string' ? raw['output'] : null,
    structured: parseStructuredDeliverable(raw['structured']),
    error: typeof raw['error'] === 'string' ? raw['error'] : null,
  };
}

function parseTask(raw: unknown): WorkflowTask | null {
  if (!isRecord(raw)) return null;
  if (
    typeof raw['id'] !== 'string' ||
    typeof raw['prompt'] !== 'string' ||
    typeof raw['createdAt'] !== 'number' ||
    !isTaskMode(raw['mode']) ||
    !isAgentId(raw['assignedAgentId']) ||
    !isTaskStatus(raw['status']) ||
    !Array.isArray(raw['subtasks'])
  ) {
    return null;
  }

  const executionMode: ExecutionMode =
    typeof raw['executionMode'] === 'string' &&
    VALID_EXECUTION_MODES.has(raw['executionMode'] as ExecutionMode)
      ? (raw['executionMode'] as ExecutionMode)
      : 'demo';

  const subtasks: SubtaskItem[] = [];
  for (const item of raw['subtasks']) {
    const parsed = parseSubtask(item);
    if (parsed) {
      subtasks.push(parsed);
    }
  }

  const interrupted = raw['status'] === 'loading' || raw['status'] === 'running';
  const recoveredSubtasks = interrupted
    ? subtasks.map((sub) =>
        sub.status === 'working' || sub.status === 'assigned'
          ? { ...sub, status: 'failed' as const, error: 'Interrupted by page refresh.' }
          : sub
      )
    : subtasks;

  return {
    id: raw['id'],
    prompt: raw['prompt'],
    createdAt: raw['createdAt'],
    mode: raw['mode'],
    executionMode,
    assignedAgentId: raw['assignedAgentId'],
    status: interrupted ? 'failed' : raw['status'],
    simulateFailure: Boolean(raw['simulateFailure']),
    isSimulated: executionMode === 'demo',
    rationale: typeof raw['rationale'] === 'string' ? raw['rationale'] : null,
    subtasks: recoveredSubtasks,
    singleOutput: typeof raw['singleOutput'] === 'string' ? raw['singleOutput'] : null,
    combinedSummary: typeof raw['combinedSummary'] === 'string' ? raw['combinedSummary'] : null,
    structuredResult: parseStructuredDeliverable(raw['structuredResult']),
    externalActions: parseExternalActions(raw['externalActions']),
    error: interrupted
      ? 'Run was interrupted by a page refresh. Click Retry task to run it again.'
      : typeof raw['error'] === 'string'
        ? raw['error']
        : null,
    errorCode: typeof raw['errorCode'] === 'string' ? raw['errorCode'] : null,
  };
}

export function loadPersistedWorkspace(): PersistedWorkspaceState | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    const rawJson = window.localStorage.getItem(STORAGE_KEY);
    if (!rawJson) {
      return null;
    }
    const parsed: unknown = JSON.parse(rawJson);
    if (!isRecord(parsed) || parsed['version'] !== 2 || !Array.isArray(parsed['tasks'])) {
      return null;
    }

    const executionMode: ExecutionMode =
      typeof parsed['executionMode'] === 'string' &&
      VALID_EXECUTION_MODES.has(parsed['executionMode'] as ExecutionMode)
        ? (parsed['executionMode'] as ExecutionMode)
        : 'live';

    const selectedAgentId: AgentId = isAgentId(parsed['selectedAgentId'])
      ? parsed['selectedAgentId']
      : 'main-assistant';

    const tasks: WorkflowTask[] = [];
    for (const item of parsed['tasks']) {
      const task = parseTask(item);
      if (task) {
        tasks.push(task);
      }
    }

    const interruptedTaskIds = new Set<string>(
      tasks
        .filter(
          (t) =>
            t.status === 'failed' &&
            t.error?.includes('interrupted by a page refresh') === true
        )
        .map((t) => t.id)
    );

    const agentStates = createInitialAgentStates();
    if (isRecord(parsed['agentStates'])) {
      for (const [key, value] of Object.entries(parsed['agentStates'])) {
        if (!isAgentId(key) || !isRecord(value) || !isActivityStatus(value['status'])) {
          continue;
        }
        const activeTaskId =
          typeof value['activeTaskId'] === 'string' ? value['activeTaskId'] : null;
        const note = typeof value['note'] === 'string' ? value['note'] : 'Ready for a task';
        const wasInterrupted =
          activeTaskId !== null &&
          interruptedTaskIds.has(activeTaskId) &&
          (value['status'] === 'working' ||
            value['status'] === 'assigned' ||
            value['status'] === 'waiting');

        const nextState: AgentRuntimeState = wasInterrupted
          ? {
              status: 'failed',
              activeTaskId,
              note: 'Interrupted by refresh — retry ready',
            }
          : {
              status: value['status'],
              activeTaskId,
              note,
            };
        agentStates[key] = nextState;
      }
    }

    const activeTaskRaw = parsed['activeTaskId'];
    const activeTaskId =
      typeof activeTaskRaw === 'string' && tasks.some((t) => t.id === activeTaskRaw)
        ? activeTaskRaw
        : (tasks[0]?.id ?? null);

    return {
      version: 2,
      executionMode,
      selectedAgentId,
      activeTaskId,
      tasks,
      agentStates,
    };
  } catch {
    return null;
  }
}

export function savePersistedWorkspace(state: PersistedWorkspaceState): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private-browsing errors cleanly.
  }
}

export function clearPersistedWorkspace(): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors cleanly.
  }
}

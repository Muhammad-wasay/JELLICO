import { getAgentById, type AgentId } from '../agents/agentRegistry';
import {
  createInitialAgentStates,
  type AgentActivityStatus,
  type AgentRuntimeState,
  type PersistedWorkspaceState,
  type SubtaskItem,
  type TaskMode,
  type TaskStatus,
  type WorkflowTask,
} from './taskTypes';

const STORAGE_KEY = 'jellico.workspace.v1';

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
]);

const VALID_TASK_MODES = new Set<TaskMode>(['single', 'multi']);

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
  const output = typeof raw['output'] === 'string' ? raw['output'] : null;
  const error = typeof raw['error'] === 'string' ? raw['error'] : null;
  return {
    id: raw['id'],
    title: raw['title'],
    ownerId: raw['ownerId'],
    status: raw['status'],
    output,
    error,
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
          ? {
              ...sub,
              status: 'failed' as const,
              error: 'Interrupted by page refresh.',
            }
          : sub
      )
    : subtasks;

  return {
    id: raw['id'],
    prompt: raw['prompt'],
    createdAt: raw['createdAt'],
    mode: raw['mode'],
    assignedAgentId: raw['assignedAgentId'],
    status: interrupted ? 'failed' : raw['status'],
    simulateFailure: Boolean(raw['simulateFailure']),
    isSimulated: true,
    subtasks: recoveredSubtasks,
    singleOutput: typeof raw['singleOutput'] === 'string' ? raw['singleOutput'] : null,
    combinedSummary: typeof raw['combinedSummary'] === 'string' ? raw['combinedSummary'] : null,
    error: interrupted
      ? 'Simulated run was interrupted by a page refresh. Click Retry task to run it again.'
      : typeof raw['error'] === 'string'
        ? raw['error']
        : null,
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
    if (!isRecord(parsed) || parsed['version'] !== 1 || !Array.isArray(parsed['tasks'])) {
      return null;
    }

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
        const note =
          typeof value['note'] === 'string' ? value['note'] : 'Ready for a task';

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
              note: 'Interrupted by refresh — retry available',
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
      version: 1,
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

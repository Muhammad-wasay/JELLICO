import type { AgentId } from '../agents/agentRegistry';
import type {
  AgentSource,
  ExternalActionProposal,
  TokenUsage,
} from './taskTypes';

export interface BackendLimits {
  readonly maxSubtasks: number;
  readonly maxPromptChars: number;
  readonly maxOutputTokens: number;
  readonly timeoutMs: number;
  readonly maxDelegationDepth: 1;
}

export interface BackendHealth {
  readonly ok: boolean;
  readonly configured: boolean;
  readonly model: string;
  readonly researchSearchEnabled: boolean;
  readonly limits: BackendLimits;
}

export interface PlannedSubtaskPayload {
  readonly id: string;
  readonly title: string;
  readonly ownerId: AgentId;
  readonly contextFocus: string;
}

export interface DelegationPlanResponse {
  readonly mode: 'single' | 'multi';
  readonly rationale: string;
  readonly subtasks: ReadonlyArray<PlannedSubtaskPayload>;
  readonly model: string;
  readonly usage?: TokenUsage;
}

export interface ExecuteResultResponse {
  readonly agentId: AgentId;
  readonly summary: string;
  readonly deliverable: string;
  readonly keyPoints: ReadonlyArray<string>;
  readonly sources: ReadonlyArray<AgentSource>;
  readonly proposedExternalActions: ReadonlyArray<{
    readonly id: string;
    readonly kind: ExternalActionProposal['kind'];
    readonly description: string;
    readonly requiresApproval: true;
    readonly executed: false;
  }>;
  readonly model: string;
  readonly usage?: TokenUsage;
}

export class ApiClientError extends Error {
  readonly code: string;
  readonly status: number;
  readonly setupHint?: string;

  constructor(code: string, message: string, status: number, setupHint?: string) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.status = status;
    this.setupHint = setupHint;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function parseJsonResponse<T>(res: Response): Promise<T> {
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }

  if (!res.ok) {
    if (isRecord(body)) {
      throw new ApiClientError(
        typeof body['code'] === 'string' ? body['code'] : `HTTP_${res.status}`,
        typeof body['message'] === 'string'
          ? body['message']
          : `Request failed with status ${res.status}.`,
        res.status,
        typeof body['setupHint'] === 'string' ? body['setupHint'] : undefined
      );
    }
    throw new ApiClientError(
      `HTTP_${res.status}`,
      `Request failed with status ${res.status}.`,
      res.status
    );
  }

  return body as T;
}

/**
 * Same-origin API client talking exclusively to the local/server-side /api/* proxy.
 * Zero API keys or @google/genai imports exist in the browser bundle.
 */
export async function fetchBackendHealth(signal?: AbortSignal): Promise<BackendHealth> {
  try {
    const res = await fetch('/api/health', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });
    return await parseJsonResponse<BackendHealth>(res);
  } catch (err) {
    if (err instanceof ApiClientError) {
      throw err;
    }
    throw new ApiClientError(
      'SERVER_UNREACHABLE',
      'Jellico API server is not running on /api (port 8787). Start it with npm run dev:server.',
      0,
      'Run npm run dev:server in a separate terminal (see SETUP.md).'
    );
  }
}

export async function planTaskApi(
  prompt: string,
  signal?: AbortSignal
): Promise<DelegationPlanResponse> {
  const res = await fetch('/api/tasks/plan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ prompt }),
    signal,
  });
  return parseJsonResponse<DelegationPlanResponse>(res);
}

export async function executeTaskApi(
  payload: {
    readonly agentId: AgentId;
    readonly prompt: string;
    readonly subtaskTitle?: string;
    readonly contextFocus?: string;
    readonly delegationDepth: 0 | 1;
  },
  signal?: AbortSignal
): Promise<ExecuteResultResponse> {
  const res = await fetch('/api/tasks/execute', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
  return parseJsonResponse<ExecuteResultResponse>(res);
}

export async function synthesizeTaskApi(
  payload: {
    readonly prompt: string;
    readonly results: ReadonlyArray<{
      readonly ownerId: AgentId;
      readonly title: string;
      readonly summary: string;
      readonly deliverable: string;
      readonly keyPoints: ReadonlyArray<string>;
      readonly sources: ReadonlyArray<AgentSource>;
      readonly proposedExternalActions: ReadonlyArray<{
        readonly kind: ExternalActionProposal['kind'];
        readonly description: string;
      }>;
    }>;
  },
  signal?: AbortSignal
): Promise<ExecuteResultResponse> {
  const res = await fetch('/api/tasks/synthesize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
  return parseJsonResponse<ExecuteResultResponse>(res);
}

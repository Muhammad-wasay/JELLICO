export type AgentId =
  | 'main-assistant'
  | 'research'
  | 'coding'
  | 'analytics'
  | 'design'
  | 'writing'
  | 'automation';

export type SpecialistAgentId = Exclude<AgentId, 'main-assistant'>;

export const ALL_AGENT_IDS: ReadonlyArray<AgentId> = [
  'main-assistant',
  'research',
  'coding',
  'analytics',
  'design',
  'writing',
  'automation',
];

export const SPECIALIST_AGENT_IDS: ReadonlyArray<SpecialistAgentId> = [
  'research',
  'coding',
  'analytics',
  'design',
  'writing',
  'automation',
];

export type ExternalActionKind = 'send_message' | 'publish' | 'external_change';

export interface ProposedExternalAction {
  readonly id: string;
  readonly kind: ExternalActionKind;
  readonly description: string;
  readonly requiresApproval: true;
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

export interface StructuredAgentResult {
  readonly agentId: AgentId;
  readonly summary: string;
  readonly deliverable: string;
  readonly keyPoints: ReadonlyArray<string>;
  readonly sources: ReadonlyArray<AgentSource>;
  readonly proposedExternalActions: ReadonlyArray<ProposedExternalAction>;
  readonly model: string;
  readonly usage?: TokenUsage;
}

export interface PlannedSubtask {
  readonly id: string;
  readonly title: string;
  readonly ownerId: SpecialistAgentId;
  readonly contextFocus: string;
}

export interface DelegationPlan {
  readonly mode: 'single' | 'multi';
  readonly rationale: string;
  readonly subtasks: ReadonlyArray<PlannedSubtask>;
  readonly model: string;
  readonly usage?: TokenUsage;
}

export interface ServerLimits {
  readonly maxSubtasks: number;
  readonly maxPromptChars: number;
  readonly maxOutputTokens: number;
  readonly timeoutMs: number;
  readonly maxDelegationDepth: 1;
}

export interface ServerConfig {
  readonly apiKey: string;
  readonly model: string;
  readonly port: number;
  readonly timeoutMs: number;
  readonly maxOutputTokens: number;
  readonly maxSubtasks: number;
  readonly maxPromptChars: number;
  readonly enableResearchSearch: boolean;
  readonly serveStatic: boolean;
}

export interface HealthResponse {
  readonly ok: true;
  readonly configured: boolean;
  readonly model: string;
  readonly researchSearchEnabled: boolean;
  readonly limits: ServerLimits;
}

export type OrchestratorErrorCode =
  | 'API_KEY_MISSING'
  | 'INVALID_REQUEST'
  | 'PAYLOAD_TOO_LARGE'
  | 'LOOP_BLOCKED'
  | 'TIMEOUT'
  | 'CANCELLED'
  | 'UPSTREAM_ERROR'
  | 'INVALID_MODEL_OUTPUT';

export class OrchestratorError extends Error {
  readonly code: OrchestratorErrorCode;
  readonly httpStatus: number;
  readonly setupHint?: string;

  constructor(
    code: OrchestratorErrorCode,
    message: string,
    httpStatus: number,
    setupHint?: string
  ) {
    super(message);
    this.name = 'OrchestratorError';
    this.code = code;
    this.httpStatus = httpStatus;
    this.setupHint = setupHint;
  }
}

export interface LlmCompletionParams {
  readonly agentId: AgentId;
  readonly systemInstruction: string;
  readonly userPrompt: string;
  readonly maxOutputTokens: number;
  readonly timeoutMs: number;
  readonly enableGoogleSearch: boolean;
}

export interface LlmCompletionResponse {
  readonly rawText: string;
  readonly model: string;
  readonly usage?: TokenUsage;
  readonly sources?: ReadonlyArray<AgentSource>;
}

export interface LlmTransport {
  completeJson(
    params: LlmCompletionParams,
    signal?: AbortSignal
  ): Promise<LlmCompletionResponse>;
}

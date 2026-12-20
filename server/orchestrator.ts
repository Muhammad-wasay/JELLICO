import {
  AGENT_SYSTEM_INSTRUCTIONS,
  buildExecuteUserPrompt,
  buildPlanUserPrompt,
  buildSynthesizeUserPrompt,
} from './agentPrompts.js';
import {
  ALL_AGENT_IDS,
  OrchestratorError,
  SPECIALIST_AGENT_IDS,
  type AgentId,
  type AgentSource,
  type DelegationPlan,
  type ExternalActionKind,
  type LlmTransport,
  type PlannedSubtask,
  type ProposedExternalAction,
  type ServerConfig,
  type SpecialistAgentId,
  type StructuredAgentResult,
} from './types.js';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isAgentId(value: unknown): value is AgentId {
  return typeof value === 'string' && (ALL_AGENT_IDS as ReadonlyArray<string>).includes(value);
}

function isSpecialistId(value: unknown): value is SpecialistAgentId {
  return (
    typeof value === 'string' &&
    (SPECIALIST_AGENT_IDS as ReadonlyArray<string>).includes(value)
  );
}

function isActionKind(value: unknown): value is ExternalActionKind {
  return value === 'send_message' || value === 'publish' || value === 'external_change';
}

export function extractJsonObject(rawText: string): Record<string, unknown> {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch?.[1]?.trim() ?? trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');

  if (firstBrace < 0 || lastBrace <= firstBrace) {
    throw new OrchestratorError(
      'INVALID_MODEL_OUTPUT',
      'Model did not return a valid JSON object.',
      502
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
  } catch {
    throw new OrchestratorError(
      'INVALID_MODEL_OUTPUT',
      'Failed to parse JSON output from the model.',
      502
    );
  }

  if (!isRecord(parsed)) {
    throw new OrchestratorError(
      'INVALID_MODEL_OUTPUT',
      'Model JSON root must be an object.',
      502
    );
  }

  return parsed;
}

function normalizePrompt(prompt: unknown, maxPromptChars: number): string {
  if (typeof prompt !== 'string') {
    throw new OrchestratorError('INVALID_REQUEST', 'Prompt must be a string.', 400);
  }
  const trimmed = prompt.trim();
  if (!trimmed) {
    throw new OrchestratorError('INVALID_REQUEST', 'Prompt cannot be empty.', 400);
  }
  if (trimmed.length > maxPromptChars) {
    throw new OrchestratorError(
      'PAYLOAD_TOO_LARGE',
      `Prompt exceeds the ${maxPromptChars}-character limit.`,
      413
    );
  }
  return trimmed;
}

function parseSources(
  modelSources: unknown,
  toolSources?: ReadonlyArray<AgentSource>
): ReadonlyArray<AgentSource> {
  const merged: AgentSource[] = [];
  const seen = new Set<string>();

  const pushSource = (title: string, url: string): void => {
    const cleanUrl = url.trim();
    if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl) || seen.has(cleanUrl)) {
      return;
    }
    seen.add(cleanUrl);
    merged.push({ title: title.trim() || cleanUrl, url: cleanUrl });
  };

  if (toolSources) {
    for (const s of toolSources) {
      pushSource(s.title, s.url);
    }
  }
  if (Array.isArray(modelSources)) {
    for (const item of modelSources) {
      if (isRecord(item) && typeof item['url'] === 'string') {
        pushSource(
          typeof item['title'] === 'string' ? item['title'] : item['url'],
          item['url']
        );
      }
    }
  }
  return merged.slice(0, 8);
}

function parseProposedActions(
  rawActions: unknown,
  idPrefix: string
): ReadonlyArray<ProposedExternalAction> {
  if (!Array.isArray(rawActions)) {
    return [];
  }
  const out: ProposedExternalAction[] = [];
  for (let i = 0; i < rawActions.length && out.length < 5; i += 1) {
    const item = rawActions[i];
    if (!isRecord(item) || typeof item['description'] !== 'string') {
      continue;
    }
    const description = item['description'].trim();
    if (!description) {
      continue;
    }
    const kind: ExternalActionKind = isActionKind(item['kind'])
      ? item['kind']
      : 'external_change';
    // Force explicit approval gate & executed: false on every external proposal.
    out.push({
      id: `${idPrefix}-act-${out.length + 1}`,
      kind,
      description,
      requiresApproval: true,
      executed: false,
    });
  }
  return out;
}

function parseKeyPoints(raw: unknown): ReadonlyArray<string> {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim())
    .slice(0, 8);
}

function parseStructuredResult(
  agentId: AgentId,
  parsed: Record<string, unknown>,
  model: string,
  actionPrefix: string,
  usage?: StructuredAgentResult['usage'],
  toolSources?: ReadonlyArray<AgentSource>
): StructuredAgentResult {
  const summary =
    typeof parsed['summary'] === 'string' && parsed['summary'].trim().length > 0
      ? parsed['summary'].trim()
      : 'Completed agent analysis.';
  const deliverable =
    typeof parsed['deliverable'] === 'string' && parsed['deliverable'].trim().length > 0
      ? parsed['deliverable'].trim()
      : summary;

  return {
    agentId,
    summary,
    deliverable,
    keyPoints: parseKeyPoints(parsed['keyPoints']),
    sources: parseSources(parsed['sources'], toolSources),
    proposedExternalActions: parseProposedActions(
      parsed['proposedExternalActions'],
      actionPrefix
    ),
    model,
    usage,
  };
}

export async function planTask(
  rawPrompt: unknown,
  config: ServerConfig,
  transport: LlmTransport,
  signal?: AbortSignal
): Promise<DelegationPlan> {
  const prompt = normalizePrompt(rawPrompt, config.maxPromptChars);
  const completion = await transport.completeJson(
    {
      agentId: 'main-assistant',
      systemInstruction: AGENT_SYSTEM_INSTRUCTIONS['main-assistant'],
      userPrompt: buildPlanUserPrompt(prompt, config.maxSubtasks),
      maxOutputTokens: config.maxOutputTokens,
      timeoutMs: config.timeoutMs,
      enableGoogleSearch: false,
    },
    signal
  );

  const parsed = extractJsonObject(completion.rawText);
  const rawSubtasks = Array.isArray(parsed['subtasks']) ? parsed['subtasks'] : [];
  const usedOwners = new Set<SpecialistAgentId>();
  const subtasks: PlannedSubtask[] = [];

  for (const item of rawSubtasks) {
    if (subtasks.length >= config.maxSubtasks) {
      break;
    }
    if (!isRecord(item) || !isSpecialistId(item['ownerId'])) {
      continue;
    }
    if (usedOwners.has(item['ownerId'])) {
      continue;
    }
    const title =
      typeof item['title'] === 'string' && item['title'].trim().length > 0
        ? item['title'].trim()
        : '';
    if (!title) {
      continue;
    }
    usedOwners.add(item['ownerId']);
    subtasks.push({
      id: `sub-${subtasks.length + 1}`,
      title,
      ownerId: item['ownerId'],
      contextFocus:
        typeof item['contextFocus'] === 'string' ? item['contextFocus'].trim() : title,
    });
  }

  const mode: 'single' | 'multi' =
    parsed['mode'] === 'multi' && subtasks.length > 0 ? 'multi' : 'single';
  const rationale =
    typeof parsed['rationale'] === 'string' && parsed['rationale'].trim().length > 0
      ? parsed['rationale'].trim()
      : mode === 'multi'
        ? 'Split across specialized agents for parallel clarity.'
        : 'Best handled by Main Assistant directly.';

  return {
    mode,
    rationale,
    subtasks: mode === 'multi' ? subtasks : [],
    model: completion.model,
    usage: completion.usage,
  };
}

export interface ExecuteAgentInput {
  readonly agentId: unknown;
  readonly prompt: unknown;
  readonly subtaskTitle?: unknown;
  readonly contextFocus?: unknown;
  readonly delegationDepth?: unknown;
}

export async function executeAgentTask(
  input: ExecuteAgentInput,
  config: ServerConfig,
  transport: LlmTransport,
  signal?: AbortSignal
): Promise<StructuredAgentResult> {
  if (!isAgentId(input.agentId)) {
    throw new OrchestratorError('INVALID_REQUEST', 'Unknown or missing agentId.', 400);
  }
  const depth =
    typeof input.delegationDepth === 'number' && Number.isFinite(input.delegationDepth)
      ? input.delegationDepth
      : 0;

  // Hard anti-loop guard: strictly 1-level delegation (depth 0 = main, depth 1 = specialist).
  if (depth > 1 || depth < 0) {
    throw new OrchestratorError(
      'LOOP_BLOCKED',
      'Delegation loop blocked: maximum delegation depth is 1.',
      400
    );
  }

  const prompt = normalizePrompt(input.prompt, config.maxPromptChars);
  const subtaskTitle =
    typeof input.subtaskTitle === 'string' && input.subtaskTitle.trim().length > 0
      ? input.subtaskTitle.trim().slice(0, 300)
      : undefined;
  const contextFocus =
    typeof input.contextFocus === 'string' && input.contextFocus.trim().length > 0
      ? input.contextFocus.trim().slice(0, 600)
      : undefined;

  const enableGoogleSearch =
    input.agentId === 'research' && config.enableResearchSearch;

  const completion = await transport.completeJson(
    {
      agentId: input.agentId,
      systemInstruction: AGENT_SYSTEM_INSTRUCTIONS[input.agentId],
      userPrompt: buildExecuteUserPrompt({ prompt, subtaskTitle, contextFocus }),
      maxOutputTokens: config.maxOutputTokens,
      timeoutMs: config.timeoutMs,
      enableGoogleSearch,
    },
    signal
  );

  const parsed = extractJsonObject(completion.rawText);
  return parseStructuredResult(
    input.agentId,
    parsed,
    completion.model,
    `${input.agentId}-${Date.now()}`,
    completion.usage,
    completion.sources
  );
}

export interface SynthesizeInput {
  readonly prompt: unknown;
  readonly results: unknown;
}

export async function synthesizeResults(
  input: SynthesizeInput,
  config: ServerConfig,
  transport: LlmTransport,
  signal?: AbortSignal
): Promise<StructuredAgentResult> {
  const prompt = normalizePrompt(input.prompt, config.maxPromptChars);
  if (!Array.isArray(input.results) || input.results.length === 0) {
    throw new OrchestratorError(
      'INVALID_REQUEST',
      'At least one completed specialist result is required to synthesize.',
      400
    );
  }

  const boundedResults = input.results.slice(0, config.maxSubtasks);
  const validResults: Array<{
    readonly ownerId: string;
    readonly title: string;
    readonly summary: string;
    readonly deliverable: string;
    readonly keyPoints: ReadonlyArray<string>;
  }> = [];
  const inheritedSources: AgentSource[] = [];
  const inheritedActions: ProposedExternalAction[] = [];

  for (const raw of boundedResults) {
    if (!isRecord(raw)) {
      continue;
    }
    const ownerId = typeof raw['ownerId'] === 'string' ? raw['ownerId'] : 'specialist';
    const title = typeof raw['title'] === 'string' ? raw['title'] : 'Subtask';
    const summary = typeof raw['summary'] === 'string' ? raw['summary'] : '';
    const deliverable = typeof raw['deliverable'] === 'string' ? raw['deliverable'] : summary;
    const keyPoints = parseKeyPoints(raw['keyPoints']);
    validResults.push({ ownerId, title, summary, deliverable, keyPoints });

    for (const s of parseSources(raw['sources'])) {
      if (!inheritedSources.some((existing) => existing.url === s.url)) {
        inheritedSources.push(s);
      }
    }
    for (const a of parseProposedActions(
      raw['proposedExternalActions'],
      `${ownerId}-synth`
    )) {
      inheritedActions.push(a);
    }
  }

  if (validResults.length === 0) {
    throw new OrchestratorError(
      'INVALID_REQUEST',
      'No valid specialist results supplied for synthesis.',
      400
    );
  }

  const completion = await transport.completeJson(
    {
      agentId: 'main-assistant',
      systemInstruction: AGENT_SYSTEM_INSTRUCTIONS['main-assistant'],
      userPrompt: buildSynthesizeUserPrompt(prompt, validResults),
      maxOutputTokens: config.maxOutputTokens,
      timeoutMs: config.timeoutMs,
      enableGoogleSearch: false,
    },
    signal
  );

  const parsed = extractJsonObject(completion.rawText);
  const base = parseStructuredResult(
    'main-assistant',
    parsed,
    completion.model,
    `synth-${Date.now()}`,
    completion.usage,
    inheritedSources
  );

  const mergedActions: ProposedExternalAction[] = [...base.proposedExternalActions];
  for (const inherited of inheritedActions) {
    if (
      !mergedActions.some((existing) => existing.description === inherited.description) &&
      mergedActions.length < 8
    ) {
      mergedActions.push({
        ...inherited,
        id: `synth-act-${mergedActions.length + 1}`,
        requiresApproval: true,
        executed: false,
      });
    }
  }

  return {
    ...base,
    proposedExternalActions: mergedActions,
  };
}

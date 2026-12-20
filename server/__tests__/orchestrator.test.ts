import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { AGENT_SYSTEM_INSTRUCTIONS } from '../agentPrompts.js';
import { createJellicoServer } from '../app.js';
import {
  executeAgentTask,
  extractJsonObject,
  planTask,
  synthesizeResults,
} from '../orchestrator.js';
import {
  ALL_AGENT_IDS,
  OrchestratorError,
  type LlmCompletionParams,
  type LlmCompletionResponse,
  type LlmTransport,
  type ServerConfig,
} from '../types.js';

const BASE_CONFIG: ServerConfig = {
  apiKey: 'test-only-placeholder-key',
  model: 'gemini-4-hydrogen',
  port: 0,
  timeoutMs: 2000,
  maxOutputTokens: 1024,
  maxSubtasks: 3,
  maxPromptChars: 4000,
  enableResearchSearch: false,
  serveStatic: false,
};

function createStubTransport(
  handler: (
    params: LlmCompletionParams,
    signal?: AbortSignal
  ) => Promise<LlmCompletionResponse>
): LlmTransport {
  return { completeJson: handler };
}

test('all 7 agent roles have distinct safety-bounded instructions', () => {
  const seen = new Set<string>();
  for (const id of ALL_AGENT_IDS) {
    const instr = AGENT_SYSTEM_INSTRUCTIONS[id];
    assert.ok(instr.length > 80, `Missing instruction for ${id}`);
    assert.ok(instr.includes('proposedExternalActions'), `${id} must mention external approvals`);
    assert.ok(!seen.has(instr), `Duplicate instruction detected for ${id}`);
    seen.add(instr);
  }
});

test('extractJsonObject parses plain and markdown-fenced JSON', () => {
  const a = extractJsonObject('{"summary":"ok","deliverable":"done"}');
  assert.equal(a['summary'], 'ok');

  const b = extractJsonObject('```json\n{"summary":"fenced","deliverable":"yes"}\n```');
  assert.equal(b['summary'], 'fenced');

  assert.throws(
    () => extractJsonObject('No json here'),
    (err: unknown) => err instanceof OrchestratorError && err.code === 'INVALID_MODEL_OUTPUT'
  );
});

test('planTask clamps subtasks to maxSubtasks, deduplicates specialists, and excludes main-assistant', async () => {
  const transport = createStubTransport(async () => ({
    rawText: JSON.stringify({
      mode: 'multi',
      rationale: 'Use distinct specialists.',
      subtasks: [
        { title: 'Plan 1', ownerId: 'main-assistant', contextFocus: 'invalid' },
        { title: 'Research sources', ownerId: 'research', contextFocus: 'sources' },
        { title: 'Duplicate research', ownerId: 'research', contextFocus: 'dup' },
        { title: 'Code sketch', ownerId: 'coding', contextFocus: 'code' },
        { title: 'Metrics', ownerId: 'analytics', contextFocus: 'data' },
        { title: 'Extra design', ownerId: 'design', contextFocus: 'overflow' },
      ],
    }),
    model: 'gemini-4-hydrogen',
  }));

  const plan = await planTask('Build a launch plan', BASE_CONFIG, transport);
  assert.equal(plan.mode, 'multi');
  assert.equal(plan.subtasks.length, 3);
  assert.deepEqual(
    plan.subtasks.map((s) => s.ownerId),
    ['research', 'coding', 'analytics']
  );
});

test('planTask rejects prompts exceeding maxPromptChars', async () => {
  const transport = createStubTransport(async () => ({
    rawText: '{"mode":"single","rationale":"ok","subtasks":[]}',
    model: 'gemini-4-hydrogen',
  }));

  await assert.rejects(
    () => planTask('a'.repeat(4001), BASE_CONFIG, transport),
    (err: unknown) => err instanceof OrchestratorError && err.code === 'PAYLOAD_TOO_LARGE'
  );
});

test('executeAgentTask blocks delegation loops when delegationDepth > 1', async () => {
  const transport = createStubTransport(async () => ({
    rawText: '{"summary":"x","deliverable":"y"}',
    model: 'gemini-4-hydrogen',
  }));

  await assert.rejects(
    () =>
      executeAgentTask(
        { agentId: 'coding', prompt: 'Hello', delegationDepth: 2 },
        BASE_CONFIG,
        transport
      ),
    (err: unknown) => err instanceof OrchestratorError && err.code === 'LOOP_BLOCKED'
  );
});

test('executeAgentTask enforces requiresApproval=true and executed=false on external actions', async () => {
  const transport = createStubTransport(async (params) => {
    assert.equal(params.enableGoogleSearch, false);
    return {
      rawText: JSON.stringify({
        summary: 'Draft ready',
        deliverable: 'Email copy drafted',
        keyPoints: ['Clear subject line'],
        sources: [{ title: 'Invalid', url: 'javascript:alert(1)' }, { title: 'Docs', url: 'https://example.com' }],
        proposedExternalActions: [
          { kind: 'send_message', description: 'Send email to launch list', executed: true },
        ],
      }),
      model: 'gemini-4-hydrogen',
      usage: { inputTokens: 100, outputTokens: 80, totalTokens: 180 },
    };
  });

  const res = await executeAgentTask(
    { agentId: 'writing', prompt: 'Draft and send email', delegationDepth: 1 },
    BASE_CONFIG,
    transport
  );
  assert.equal(res.sources.length, 1);
  assert.equal(res.sources[0]?.url, 'https://example.com');
  assert.equal(res.proposedExternalActions.length, 1);
  assert.equal(res.proposedExternalActions[0]?.requiresApproval, true);
  assert.equal(res.proposedExternalActions[0]?.executed, false);
});

test('synthesizeResults aggregates specialist outputs and pending external actions', async () => {
  const transport = createStubTransport(async () => ({
    rawText: JSON.stringify({
      summary: 'Combined summary',
      deliverable: 'Unified answer',
      keyPoints: ['Research done', 'Copy done'],
      sources: [],
      proposedExternalActions: [],
    }),
    model: 'gemini-4-hydrogen',
  }));

  const res = await synthesizeResults(
    {
      prompt: 'Launch update',
      results: [
        {
          ownerId: 'writing',
          title: 'Write post',
          summary: 'Post drafted',
          deliverable: 'Draft body',
          keyPoints: ['Concise'],
          sources: [{ title: 'Guide', url: 'https://example.org/guide' }],
          proposedExternalActions: [{ kind: 'publish', description: 'Publish blog post' }],
        },
      ],
    },
    BASE_CONFIG,
    transport
  );
  assert.equal(res.deliverable, 'Unified answer');
  assert.equal(res.sources.length, 1);
  assert.equal(res.proposedExternalActions.length, 1);
  assert.equal(res.proposedExternalActions[0]?.kind, 'publish');
  assert.equal(res.proposedExternalActions[0]?.executed, false);
});

test('HTTP server returns 503 API_KEY_MISSING when unconfigured and handles full flow with stub transport', async () => {
  // 1. Unconfigured server
  const unconfigured = createJellicoServer({
    config: { ...BASE_CONFIG, apiKey: '' },
    transport: null,
  });
  await new Promise<void>((resolve) => unconfigured.listen(0, '127.0.0.1', resolve));
  const unconfPort = (unconfigured.address() as AddressInfo).port;

  try {
    const healthRes = await fetch(`http://127.0.0.1:${unconfPort}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = (await healthRes.json()) as { configured: boolean; ok: boolean };
    assert.equal(health.ok, true);
    assert.equal(health.configured, false);

    const planRes = await fetch(`http://127.0.0.1:${unconfPort}/api/tasks/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'Hello' }),
    });
    assert.equal(planRes.status, 503);
    const errBody = (await planRes.json()) as { code: string };
    assert.equal(errBody.code, 'API_KEY_MISSING');
  } finally {
    await new Promise<void>((resolve) => unconfigured.close(() => resolve()));
  }

  // 2. Configured server end-to-end with controlled test transport
  const transport = createStubTransport(async (params) => {
    if (params.userPrompt.includes('Analyze this user request')) {
      return {
        rawText: JSON.stringify({
          mode: 'multi',
          rationale: 'Split into research and coding.',
          subtasks: [
            { title: 'Research API', ownerId: 'research', contextFocus: 'API facts' },
            { title: 'Draft code', ownerId: 'coding', contextFocus: 'Snippet' },
          ],
        }),
        model: 'gemini-4-hydrogen',
      };
    }
    return {
      rawText: JSON.stringify({
        summary: 'Stub summary',
        deliverable: 'Stub deliverable',
        keyPoints: ['Point A'],
        sources: [],
        proposedExternalActions: [],
      }),
      model: 'gemini-4-hydrogen',
      usage: { inputTokens: 12, outputTokens: 8, totalTokens: 20 },
    };
  });

  const configured = createJellicoServer({ config: BASE_CONFIG, transport });
  await new Promise<void>((resolve) => configured.listen(0, '127.0.0.1', resolve));
  const confPort = (configured.address() as AddressInfo).port;

  try {
    const planRes = await fetch(`http://127.0.0.1:${confPort}/api/tasks/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'Plan and code a health check' }),
    });
    assert.equal(planRes.status, 200);
    const plan = (await planRes.json()) as { mode: string; subtasks: Array<{ ownerId: string; title: string }> };
    assert.equal(plan.mode, 'multi');
    assert.equal(plan.subtasks.length, 2);

    const execRes = await fetch(`http://127.0.0.1:${confPort}/api/tasks/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agentId: 'research',
        prompt: 'Plan and code a health check',
        subtaskTitle: 'Research API',
        delegationDepth: 1,
      }),
    });
    assert.equal(execRes.status, 200);
    const execBody = (await execRes.json()) as { deliverable: string; usage?: { totalTokens?: number } };
    assert.equal(execBody.deliverable, 'Stub deliverable');
    assert.equal(execBody.usage?.totalTokens, 20);

    const loopRes = await fetch(`http://127.0.0.1:${confPort}/api/tasks/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agentId: 'coding',
        prompt: 'Loop test',
        delegationDepth: 2,
      }),
    });
    assert.equal(loopRes.status, 400);
    const loopErr = (await loopRes.json()) as { code: string };
    assert.equal(loopErr.code, 'LOOP_BLOCKED');

    const synthRes = await fetch(`http://127.0.0.1:${confPort}/api/tasks/synthesize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: 'Plan and code a health check',
        results: [
          {
            ownerId: 'research',
            title: 'Research API',
            summary: 'Stub summary',
            deliverable: 'Stub deliverable',
            keyPoints: ['Point A'],
          },
        ],
      }),
    });
    assert.equal(synthRes.status, 200);
  } finally {
    await new Promise<void>((resolve) => configured.close(() => resolve()));
  }
});

test('transport abort cancellation propagates cleanly', async () => {
  const ac = new AbortController();
  const transport = createStubTransport(async (_params, signal) => {
    if (signal?.aborted) {
      throw new OrchestratorError('CANCELLED', 'Aborted', 499);
    }
    throw new OrchestratorError('TIMEOUT', 'Timed out', 504);
  });
  ac.abort();

  await assert.rejects(
    () =>
      executeAgentTask(
        { agentId: 'analytics', prompt: 'Analyze data', delegationDepth: 0 },
        BASE_CONFIG,
        transport,
        ac.signal
      ),
    (err: unknown) => err instanceof OrchestratorError && err.code === 'CANCELLED'
  );
});

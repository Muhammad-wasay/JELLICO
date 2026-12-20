import { GoogleGenAI } from '@google/genai';
import {
  OrchestratorError,
  type AgentSource,
  type LlmCompletionParams,
  type LlmCompletionResponse,
  type LlmTransport,
  type TokenUsage,
} from './types.js';

export interface GeminiClientOptions {
  readonly apiKey: string;
  readonly model: string;
  readonly maxRetries?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function extractStatusCode(err: unknown): number | undefined {
  if (!isRecord(err)) {
    return undefined;
  }
  const direct = err['status'] ?? err['statusCode'];
  if (typeof direct === 'number') {
    return direct;
  }
  if (typeof err['message'] === 'string') {
    const match = err['message'].match(/\b(429|500|502|503|504)\b/);
    if (match?.[1]) {
      return Number.parseInt(match[1], 10);
    }
  }
  return undefined;
}

function isTransientError(err: unknown): boolean {
  const status = extractStatusCode(err);
  if (status === 429 || (status !== undefined && status >= 500 && status <= 504)) {
    return true;
  }
  if (err instanceof Error) {
    return /ECONNRESET|ETIMEDOUT|EAI_AGAIN|fetch failed|network/i.test(err.message);
  }
  return false;
}

function extractTokenUsage(usage: unknown): TokenUsage | undefined {
  if (!isRecord(usage)) {
    return undefined;
  }
  const inputTokens =
    typeof usage['total_input_tokens'] === 'number'
      ? usage['total_input_tokens']
      : undefined;
  const outputTokens =
    typeof usage['total_output_tokens'] === 'number'
      ? usage['total_output_tokens']
      : undefined;
  const totalTokens =
    typeof usage['total_tokens'] === 'number'
      ? usage['total_tokens']
      : inputTokens !== undefined && outputTokens !== undefined
        ? inputTokens + outputTokens
        : undefined;

  if (
    inputTokens === undefined &&
    outputTokens === undefined &&
    totalTokens === undefined
  ) {
    return undefined;
  }
  return { inputTokens, outputTokens, totalTokens };
}

function extractSearchSources(steps: unknown): ReadonlyArray<AgentSource> {
  if (!Array.isArray(steps)) {
    return [];
  }
  const out: AgentSource[] = [];
  const seen = new Set<string>();

  for (const step of steps) {
    if (!isRecord(step) || step['type'] !== 'google_search_result') {
      continue;
    }
    const result = step['result'];
    if (!Array.isArray(result)) {
      continue;
    }
    for (const item of result) {
      if (!isRecord(item) || typeof item['url'] !== 'string') {
        continue;
      }
      const url = item['url'].trim();
      if (!/^https?:\/\//i.test(url) || seen.has(url)) {
        continue;
      }
      seen.add(url);
      const title =
        typeof item['title'] === 'string' && item['title'].trim().length > 0
          ? item['title'].trim()
          : url;
      out.push({ title, url });
    }
  }
  return out;
}

function delayWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason ?? new Error('Aborted'));
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(signal.reason ?? new Error('Aborted'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Official @google/genai transport backed by the Gemini Interactions API (v1).
 * Uses gemini-4-hydrogen defaults: no deprecated temperature/top_p/top_k fields,
 * thinking_level: 'low', store: false, AbortController timeout, and at most 1 retry.
 */
export class GeminiInteractionsTransport implements LlmTransport {
  private readonly client: GoogleGenAI;
  private readonly model: string;
  private readonly maxRetries: number;

  constructor(options: GeminiClientOptions) {
    this.client = new GoogleGenAI({ apiKey: options.apiKey });
    this.model = options.model;
    this.maxRetries = Math.min(1, Math.max(0, options.maxRetries ?? 1));
  }

  async completeJson(
    params: LlmCompletionParams,
    externalSignal?: AbortSignal
  ): Promise<LlmCompletionResponse> {
    if (externalSignal?.aborted) {
      throw new OrchestratorError('CANCELLED', 'Task was cancelled before calling Gemini.', 499);
    }

    const combined = new AbortController();
    let timedOut = false;

    const timeoutId = setTimeout(() => {
      timedOut = true;
      combined.abort(new Error('Request timed out'));
    }, params.timeoutMs);

    const onExternalAbort = (): void => {
      combined.abort(externalSignal?.reason ?? new Error('Cancelled'));
    };
    externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
        try {
          const interaction = await this.client.interactions.create(
            {
              model: this.model,
              input: params.userPrompt,
              system_instruction: params.systemInstruction,
              store: false,
              generation_config: {
                thinking_level: 'low',
                max_output_tokens: params.maxOutputTokens,
              },
              ...(params.enableGoogleSearch
                ? { tools: [{ type: 'google_search' as const }] }
                : {}),
            },
            {
              timeout_ms: params.timeoutMs,
              fetch_options: { signal: combined.signal },
            }
          );

          const rawText = interaction.output_text ?? '';
          if (!rawText.trim()) {
            throw new OrchestratorError(
              'INVALID_MODEL_OUTPUT',
              'Gemini returned an empty response.',
              502
            );
          }

          return {
            rawText,
            model: this.model,
            usage: extractTokenUsage(interaction.usage),
            sources: extractSearchSources(interaction.steps),
          };
        } catch (err) {
          if (combined.signal.aborted) {
            throw timedOut
              ? new OrchestratorError(
                'TIMEOUT',
                `Gemini request timed out after ${params.timeoutMs}ms.`,
                504
              )
              : new OrchestratorError('CANCELLED', 'Task cancelled by user.', 499);
          }
          if (err instanceof OrchestratorError) {
            throw err;
          }
          if (attempt < this.maxRetries && isTransientError(err)) {
            await delayWithAbort(450, combined.signal);
            continue;
          }
          const detail =
            err instanceof Error ? err.message : 'Upstream Gemini API error.';
          throw new OrchestratorError(
            'UPSTREAM_ERROR',
            `Gemini request failed: ${detail.slice(0, 220)}`,
            502
          );
        }
      }

      throw new OrchestratorError('UPSTREAM_ERROR', 'Gemini request exhausted retries.', 502);
    } finally {
      clearTimeout(timeoutId);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    }
  }
}

import { OpenRouter } from "@openrouter/sdk";

const openrouter = new OpenRouter({
  apiKey: "<OPENROUTER_API_KEY>"
});

// Stream the response to get reasoning tokens in usage
const stream = await openrouter.chat.send({
  chatRequest: {
    model: "prime-intellect/intellect-4:free",
    messages: [
      {
        role: "user",
        content: "How many r's are in the word 'strawberry'?"
      }
    ],
    stream: true
  }
});

let response = "";
for await (const chunk of stream) {
  const content = chunk.choices[0]?.delta?.content;
  if (content) {
    response += content;
    process.stdout.write(content);
  }

  // Usage information comes in the final chunk
  if (chunk.usage) {
    console.log("\nReasoning tokens:", chunk.usage.completionTokensDetails?.reasoningTokens);
  }
}


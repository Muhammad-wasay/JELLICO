import fs from 'node:fs';
import path from 'node:path';
import type { ServerConfig } from './types.js';

const DEFAULT_MODEL = 'gemini-4-hydrogen';
const DEFAULT_PORT = 8787;
const DEFAULT_TIMEOUT_MS = 25000;
const DEFAULT_MAX_OUTPUT_TOKENS = 4096;
const DEFAULT_MAX_SUBTASKS = 3;
const DEFAULT_MAX_PROMPT_CHARS = 4000;

/**
 * Loads key=value pairs from a local .env file without overriding existing
 * process environment variables and without ever logging secret values.
 */
export function loadLocalDotEnv(envPath = path.resolve(process.cwd(), '.env')): void {
  if (!fs.existsSync(envPath)) {
    return;
  }

  let content: string;
  try {
    content = fs.readFileSync(envPath, 'utf8');
  } catch {
    return;
  }

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const key = line.slice(0, eqIndex).trim();
    if (!/^[A-Z_][A-Z0-9_]*$/i.test(key)) {
      continue;
    }
    if (process.env[key] !== undefined) {
      continue;
    }
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

function parsePositiveInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  if (!raw) {
    return fallback;
  }
  const num = Number.parseInt(raw, 10);
  if (!Number.isFinite(num)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, num));
}

export function loadServerConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const apiKey = (env['GEMINI_API_KEY'] ?? '').trim();
  const model = (env['GEMINI_MODEL'] ?? '').trim() || DEFAULT_MODEL;
  const port = parsePositiveInt(env['JELLICO_API_PORT'] ?? env['PORT'], DEFAULT_PORT, 1, 65535);
  const timeoutMs = parsePositiveInt(env['JELLICO_REQUEST_TIMEOUT_MS'], DEFAULT_TIMEOUT_MS, 1000, 120000);
  const maxOutputTokens = parsePositiveInt(
    env['JELLICO_MAX_OUTPUT_TOKENS'],
    DEFAULT_MAX_OUTPUT_TOKENS,
    256,
    32768
  );
  const enableResearchSearch =
    (env['JELLICO_ENABLE_RESEARCH_SEARCH'] ?? '').trim().toLowerCase() === 'true';
  const serveStatic =
    (env['JELLICO_SERVE_STATIC'] ?? '').trim().toLowerCase() === 'true';

  return {
    apiKey,
    model,
    port,
    timeoutMs,
    maxOutputTokens,
    maxSubtasks: DEFAULT_MAX_SUBTASKS,
    maxPromptChars: DEFAULT_MAX_PROMPT_CHARS,
    enableResearchSearch,
    serveStatic,
  };
}

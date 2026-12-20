import fs from 'node:fs';
import http, { type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import path from 'node:path';
import {
  executeAgentTask,
  planTask,
  synthesizeResults,
} from './orchestrator.js';
import {
  OrchestratorError,
  type HealthResponse,
  type LlmTransport,
  type ServerConfig,
} from './types.js';

const MAX_BODY_BYTES = 64 * 1024;

const MIME_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

function setSecurityHeaders(res: ServerResponse): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  setSecurityHeaders(res);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let bytes = 0;
    const chunks: Buffer[] = [];

    req.on('data', (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > MAX_BODY_BYTES) {
        reject(
          new OrchestratorError(
            'PAYLOAD_TOO_LARGE',
            `Request body exceeds ${MAX_BODY_BYTES} bytes.`,
            413
          )
        );
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (!text) {
        resolve({});
        return;
      }
      try {
        const parsed: unknown = JSON.parse(text);
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
          reject(new OrchestratorError('INVALID_REQUEST', 'JSON body must be an object.', 400));
          return;
        }
        resolve(parsed as Record<string, unknown>);
      } catch {
        reject(new OrchestratorError('INVALID_REQUEST', 'Invalid JSON body.', 400));
      }
    });

    req.on('error', () => {
      reject(new OrchestratorError('CANCELLED', 'Client connection closed.', 499));
    });
  });
}

function requireConfigured(config: ServerConfig): void {
  if (!config.apiKey) {
    throw new OrchestratorError(
      'API_KEY_MISSING',
      'GEMINI_API_KEY is not configured on the server.',
      503,
      'Copy .env.example to .env, add GEMINI_API_KEY, and restart the API server (see SETUP.md).'
    );
  }
}

function serveStaticFile(
  distDir: string,
  pathname: string,
  res: ServerResponse
): boolean {
  const safePath = pathname === '/' ? '/index.html' : pathname;
  const resolved = path.resolve(distDir, `.${safePath}`);
  const rootPrefix = `${path.resolve(distDir)}${path.sep}`;

  if (resolved !== path.resolve(distDir) && !resolved.startsWith(rootPrefix)) {
    return false;
  }

  let filePath = resolved;
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    const ext = path.extname(safePath);
    if (ext) {
      return false;
    }
    filePath = path.resolve(distDir, 'index.html');
    if (!fs.existsSync(filePath)) {
      return false;
    }
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
  setSecurityHeaders(res);
  res.statusCode = 200;
  res.setHeader('Content-Type', contentType);
  fs.createReadStream(filePath).pipe(res);
  return true;
}

export interface CreateServerOptions {
  readonly config: ServerConfig;
  readonly transport: LlmTransport | null;
  readonly distDir?: string;
}

export function createJellicoServer(options: CreateServerOptions): Server {
  const { config, transport } = options;
  const distDir = options.distDir ?? path.resolve(process.cwd(), 'dist');

  return http.createServer(async (req, res) => {
    const method = req.method ?? 'GET';
    const rawUrl = req.url ?? '/';
    const url = new URL(rawUrl, 'http://127.0.0.1');

    if (url.pathname === '/api/health' && method === 'GET') {
      const health: HealthResponse = {
        ok: true,
        configured: Boolean(config.apiKey && transport),
        model: config.model,
        researchSearchEnabled: config.enableResearchSearch,
        limits: {
          maxSubtasks: config.maxSubtasks,
          maxPromptChars: config.maxPromptChars,
          maxOutputTokens: config.maxOutputTokens,
          timeoutMs: config.timeoutMs,
          maxDelegationDepth: 1,
        },
      };
      sendJson(res, 200, health);
      return;
    }

    if (url.pathname.startsWith('/api/tasks/') && method === 'POST') {
      const abortController = new AbortController();
      const onClose = (): void => {
        if (!res.writableEnded) {
          abortController.abort();
        }
      };
      res.on('close', onClose);

      try {
        requireConfigured(config);
        if (!transport) {
          throw new OrchestratorError(
            'API_KEY_MISSING',
            'Gemini transport is not initialized.',
            503,
            'Set GEMINI_API_KEY in .env and restart the API server.'
          );
        }

        const body = await readJsonBody(req);

        if (url.pathname === '/api/tasks/plan') {
          const plan = await planTask(body['prompt'], config, transport, abortController.signal);
          sendJson(res, 200, plan);
          return;
        }

        if (url.pathname === '/api/tasks/execute') {
          const result = await executeAgentTask(
            {
              agentId: body['agentId'],
              prompt: body['prompt'],
              subtaskTitle: body['subtaskTitle'],
              contextFocus: body['contextFocus'],
              delegationDepth: body['delegationDepth'],
            },
            config,
            transport,
            abortController.signal
          );
          sendJson(res, 200, result);
          return;
        }

        if (url.pathname === '/api/tasks/synthesize') {
          const result = await synthesizeResults(
            {
              prompt: body['prompt'],
              results: body['results'],
            },
            config,
            transport,
            abortController.signal
          );
          sendJson(res, 200, result);
          return;
        }

        sendJson(res, 404, { code: 'INVALID_REQUEST', message: 'API route not found.' });
      } catch (err) {
        if (err instanceof OrchestratorError) {
          sendJson(res, err.httpStatus, {
            code: err.code,
            message: err.message,
            setupHint: err.setupHint,
          });
        } else {
          sendJson(res, 500, {
            code: 'UPSTREAM_ERROR',
            message: 'Unexpected server error while processing the task.',
          });
        }
      } finally {
        res.off('close', onClose);
      }
      return;
    }

    if (url.pathname.startsWith('/api/')) {
      sendJson(res, 404, { code: 'INVALID_REQUEST', message: 'API endpoint not found.' });
      return;
    }

    if (config.serveStatic && method === 'GET' && serveStaticFile(distDir, url.pathname, res)) {
      return;
    }

    sendJson(res, 404, {
      code: 'INVALID_REQUEST',
      message: 'Not found. Use Vite dev server at http://localhost:5173 or set JELLICO_SERVE_STATIC=true.',
    });
  });
}

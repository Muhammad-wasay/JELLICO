# Jellico Setup Guide

This guide explains how to configure the secure server-side Gemini API layer, run the Jellico frontend and API server locally, execute tests, and understand which features still need external credentials.

## 1. Security Model
- The browser frontend **never** imports `@google/genai` and **never** reads `GEMINI_API_KEY`.
- All Gemini requests run through the Node HTTP server (`server/`) on `127.0.0.1:8787`, proxied via Vite `/api/*` during development.
- `.env` is ignored by `.gitignore`. Only commit `.env.example` (never real API keys).
- When `GEMINI_API_KEY` is unset, the API returns `503 API_KEY_MISSING` honestly instead of inventing AI outputs. Users can explicitly opt into **Simulated demo** mode in the UI.

## 2. Environment Configuration
1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Add your Gemini API key in `.env`:
   ```env
   GEMINI_API_KEY=your_key_here
   GEMINI_MODEL=gemini-4-hydrogen
   JELLICO_API_PORT=8787
   JELLICO_REQUEST_TIMEOUT_MS=25000
   JELLICO_MAX_OUTPUT_TOKENS=4096
   JELLICO_ENABLE_RESEARCH_SEARCH=false
   JELLICO_SERVE_STATIC=false
   ```
   - `GEMINI_MODEL`: Defaults to `gemini-4-hydrogen` (current Gemini 4 model via the Interactions API; never legacy `gemini-1.5/2.0/2.5`).
   - `JELLICO_ENABLE_RESEARCH_SEARCH`: Set to `true` only if you want the Research agent to invoke Gemini `google_search` grounding.
   - `JELLICO_SERVE_STATIC`: Set to `true` to serve the built `dist/` frontend and `/api/*` from the single Node server (`npm run start`).

## 3. Running Locally (Development)
Start both servers in separate terminals:
```bash
# Terminal 1 — Secure Gemini API server (127.0.0.1:8787)
npm run dev:server

# Terminal 2 — Vite React + Three.js frontend (http://localhost:5173)
npm run dev
```

Verify server health without exposing secrets:
```bash
curl http://127.0.0.1:8787/api/health
```

## 4. Orchestration Limits & Safety Guards
- **Anti-loop protection**: Strictly 1-level delegation (`Main Assistant` depth `0` → specialists depth `1` → synthesis). Any request with `delegationDepth > 1` is rejected with `LOOP_BLOCKED`.
- **Hard limits**: Max `3` subtasks per plan, max `4,000` characters per prompt, `64 KiB` max JSON body, configurable request timeout (`25s` default), `max_output_tokens` cap (`4,096` default), and max `1` automatic retry for transient `429`/`5xx` errors.
- **User approval gate**: External side effects (`send_message`, `publish`, `external_change`) are returned as draft proposals with `requiresApproval: true` and `executed: false`. Approving a draft records your decision locally and never silently executes an external call.

## 5. Checks & Tests
```bash
npm run typecheck         # Frontend strict TypeScript check
npm run typecheck:server  # Server strict TypeScript check
npm test                  # Server unit & HTTP integration tests (node --test)
npm run build             # Typechecks + compiles server + builds Vite bundle
```

## 6. Features Requiring External Credentials or Services
- **Live Gemini responses**: Requires `GEMINI_API_KEY` in `.env` (free or paid tier key from Google AI Studio).
- **Grounded web search (Research agent)**: Requires `GEMINI_API_KEY` plus `JELLICO_ENABLE_RESEARCH_SEARCH=true`.
- **Executing approved external actions**: Sending emails, Slack/Discord messages, publishing blog posts/CMS pages, or modifying external GitHub repositories are intentionally **not wired**. They require separate provider OAuth tokens/API credentials and explicit action handlers before execution can occur.

## 7. Production & Deployment Checklist
1. Build frontend and server: `npm run build`.
2. Set `GEMINI_API_KEY`, `GEMINI_MODEL`, and `JELLICO_SERVE_STATIC=true` via your host's secret manager (never commit `.env`).
3. Start the server behind HTTPS / a reverse proxy: `npm run start`.
4. Confirm `GET /api/health` returns `{ ok: true, configured: true }` and keep `127.0.0.1` / reverse-proxy access controls enabled (plus add authentication and rate limiting before exposing publicly).

# Jellico Roadmap

This roadmap tracks every development phase, its deliverables, and its acceptance criteria for the Jellico interactive 3D AI Agent Playground.

## Phase 1 — Approved Main Assistant 3D Prototype
- **Goal**: Establish React + Vite + strict TypeScript + R3F + Three.js + Drei + GSAP studio scene and perfect the strawberry-red Main Assistant gummy character.
- **Acceptance Criteria**:
  - Translucent crystal/gummy strawberry-red ball with organic contour and no dark maroon eye-refraction patch.
  - Clean glossy obsidian eyes excluded from `transmissionSamplerMap`.
  - Soft pink cyclorama studio lighting and diffused Gaussian contact shading.
  - Smooth idle floating, squash-and-stretch, blinking, and spring drag.

## Phase 2 — Complete 3D Agent Character Family
- **Goal**: Build all 7 distinct, recognizable 3D crystal-jelly characters sharing the approved material and studio system.
- **Agents**:
  1. Main Assistant — Strawberry-red organic jelly ball
  2. Research Agent — Peach magnifying glass with biconvex lens & handle
  3. Coding Agent — Orange pencil with hex-fluted barrel, ferrule, eraser & lead tip
  4. Analytics Agent — Sunny yellow 3-bar ascending chart with connected base
  5. Design Agent — Lavender paint palette with thumbhole & 5 glossy paint drops
  6. Writing Agent — Crystal-pink 3D curved Open Book *(user-approved Phase 3 replacement for the Phase 2 fountain-pen nib)*
  7. Automation Agent — Mint-teal 8-tooth rounded gear with recessed hub
- **Acceptance Criteria**: Recognizable 3D geometry per role (no sphere + icon), light crystal-jelly clarity, `THREE.Raycaster`-based eye placement, central `agentRegistry.ts`.

## Phase 3 — Physics, Role Morphing, Drag, Pull-to-Split & Merge
- **Goal**: Add interactive physics and Shape-Locked split/merge behavior across all 7 roles.
- **Acceptance Criteria**:
  - Pre-cached zero-hitch role morphing across all 7 roles with coalesced rapid switching.
  - Controlled idle float, hover response, 1:1 mouse/touch drag, squash-and-stretch, and spring settle.
  - Pull-to-split past `PULL_SPLIT_THRESHOLD` (`0.78`) spawns up to 4 independently draggable sub-agents.
  - **Shape-Lock Rule**: Sub-agents always keep the active role's 3D shape during split, morph, and merge.
  - Drag-to-merge onto primary + visible `Merge (N)` action (`M` hotkey) restoring role cleanly.

## Phase 4 — Jellico-Inspired Website Experience
- **Goal**: Wrap the approved 3D agents in the floating intro, Hero Swapper, main copy, and 5-step 3D storytelling timeline.
- **Acceptance Criteria**:
  - Calm full-screen pastel pink opening choreography with `Replay intro`.
  - Interactive Hero Swapper for all 7 roles updating actual 3D character, name, role, and description.
  - Exact copy: `"He changes with your day."` and `"Too big for one? He splits."`
  - 5-step scroll-linked + stepper-driven 3D story (start → morph → split → parallel team → merge).
  - Responsive `1280×800` and `390×844` layout, `prefers-reduced-motion` support, zero dark wordmark refraction artifacts.

## Phase 5 — Interactive Agent Playground
- **Goal**: Functional workspace UI with live status tracking, task composer, team decomposition, history, and local persistence.
- **Acceptance Criteria**:
  - Selectable 7-agent roster with live `Idle`, `Assigned`, `Working`, `Waiting`, `Completed`, `Failed` states and `Return to Main Assistant`.
  - Task composer with prompt input, starter chips, agent selector, submit, failure simulation toggle, and task history.
  - Main Assistant team proposal with editable owners, `Approve & run team`, `Run solo instead`, progress bar, retry, and combined result panel.
  - `localStorage` persistence with interrupted-run recovery and explicit disclosure of simulated demo behavior.

## Phase 6 — Real AI Agent Intelligence & Orchestration
- **Goal**: Integrate the official Gemini API (`@google/genai`, `gemini-4-hydrogen` via Interactions API) securely behind a Node server-side layer without exposing secrets or inventing results.
- **Acceptance Criteria**:
  - Secure `server/` HTTP API proxied via Vite `/api/*`; `GEMINI_API_KEY` read only on the server from env / `.env`; `.env` ignored in `.gitignore`; safe `.env.example` committed.
  - Distinct system instructions and structured JSON contracts for all 7 agent roles.
  - Strictly 1-level delegation (`Main Assistant` depth 0 → specialists depth 1 → synthesis), anti-loop guard, max 3 subtasks, prompt/token/timeout/retry limits.
  - User approval gate for proposed external actions (`executed: false`), `Cancel task` via `AbortController`, graceful `503 API_KEY_MISSING` handling, explicit opt-in `Simulated demo` mode (never silent fallback).
  - Automated server unit + HTTP integration tests (`node --test`), `SETUP.md`, typecheck, build, and browser verification.

## Phase 7 — Final Polish, Performance, Accessibility & Deployment Prep
- **Goal**: Optimize bundle splitting and WebGL resource usage, polish accessibility, prepare single-server production serving, and run full final verification.
- **Acceptance Criteria**:
  - Code-split production chunks eliminating avoidable monolithic app bundle warning.
  - Lazy WebGL `<Canvas>` mounting so initial load at `scrollY = 0` mounts only 1 WebGL context (`Hero`).
  - Keyboard skip link, `:focus-visible`, ARIA landmarks, and `prefers-reduced-motion: reduce`.
  - Production static + API serving verified locally via `JELLICO_SERVE_STATIC=true` (no public deploy).
  - Full typecheck, server typecheck, tests, build, desktop/mobile screenshots, final `JELLICO_PROGRESS.md`, and Git checkpoint.

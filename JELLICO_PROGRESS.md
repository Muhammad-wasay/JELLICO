# Jellico Progress Tracker

## Summary
- **Current Status**: Phases 1–5 complete and verified; **Phase 6 (`in_progress`)**; Phase 7 (`pending`).
- **Active Blockers**: Live external Gemini API calls require the user to set `GEMINI_API_KEY` in a local `.env` file (not committed). No keys are hardcoded or fabricated.

---

## Completed Phases

### Phase 1 — Main Assistant 3D Prototype ✅
- **Implemented**: React 19 + Vite 8 + strict TypeScript + Three.js (`0.187.0`) + R3F + Drei + GSAP studio scene; strawberry-red Main Assistant gummy ball; glossy obsidian eyes excluded from `transmissionSamplerMap`; diffused Gaussian contact shadow; idle float, blink, and spring drag.
- **Key Files**: `src/components/StudioEnvironment.tsx`, `src/components/JellyCharacter.tsx`, `src/components/JellyEyes.tsx`, `src/agents/MainAssistant.tsx`, `src/shaders/causticShadowShader.ts`.
- **Verification**: Typecheck, build, and visual inspection passed (dark maroon patch & stray eye dot eliminated).

### Phase 2 — Complete 3D Agent Character Family ✅
- **Implemented**: All 7 unique 3D agents (`main-assistant`, `research`, `coding`, `analytics`, `design`, `writing`, `automation`) driven by `src/agents/agentRegistry.ts` and procedural builders in `src/agents/geometries/`.
- **Note**: Upgraded in Phase 3 from muted pastel to luminous crystal-jelly (`transmission: 0.96`, `ior: 1.50`), and replaced the Writing fountain-pen nib with the user-approved 3D curved Crystal-Pink Open Book.
- **Screenshots**: Artifact directory `phase2-*.png`, `phase2_review.md`.

### Phase 3 — Physics, Role Morphing, Pull-to-Split & Merge ✅
- **Implemented**: Pre-cached geometry bundle hook (`useAgentGeometryCache.ts`), coalesced rapid-switch role morphing (`PlaygroundAgent.tsx`), 1:1 mouse & touch drag, pull-to-split tether (`PULL_SPLIT_THRESHOLD = 0.78`), Shape-Lock enforcement across up to 4 sub-agents, drag-to-merge & visible `Merge (N)` action (`M` hotkey).
- **Tests & Build**: `tsc --noEmit` (0 errors), `vite build` (835ms), Chrome CDP `ALL_PHASE3_CHECKS_PASSED` (`WEBGL_ERROR_CODE: 0`, 0 console errors).
- **Screenshots**: `phase3-main.png`, `phase3-research.png`, `phase3-coding.png`, `phase3-analytics.png`, `phase3-design.png`, `phase3-automation.png`, `phase3-writing-book.png`, `phase3-writing-split.png`, `phase3-coding-split.png`, `phase3-merged.png`, `phase3-research-mobile-split.png`, `phase3_review.md`.

### Phase 4 — Jellico-Inspired Website Experience ✅
- **Implemented**: Full-screen floating intro choreography + `Replay intro`, tonal non-refracted `Jellico` studio watermark (`StudioWordmarkBackdrop.tsx`), Hero Swapper for all 7 roles, main copy (`"He changes with your day."`, `"Too big for one? He splits."`), 5-step scroll-linked + stepper-driven 3D story (`StorySection.tsx`, `StoryScene.tsx`), responsive header/footer, single active WebGL canvas gating.
- **Tests & Build**: `tsc --noEmit` (0 errors), `vite build` (1.28s), Chrome CDP desktop/mobile/reduced-motion passed (`WEBGL_ERROR_CODE: 0`, 0 console/page errors, `1265/1280` desktop, `390/390` mobile).
- **Screenshots**: `phase4-desktop-hero-intro.png`, `phase4-desktop-hero-swap-coding.png`, `phase4-desktop-hero-swap-writing.png`, `phase4-desktop-hero-split.png`, `phase4-story-step2-morph.png`–`phase4-story-step5-merge.png`, `phase4-mobile-hero.png`, `phase4-mobile-story-team.png`, `phase4_review.md`.

### Phase 5 — Interactive Agent Playground ✅
- **Implemented**: Selectable 7-agent roster (`AgentRoster.tsx`), live activity states + subtle motion (`speedScale`, `triggerErrorWobble`), `TaskComposer.tsx`, `TaskInspector.tsx` with team proposals / editable owners / failure retry / combined results, `TaskHistory.tsx`, `localStorage` persistence (`workspaceStorage.ts`) with interrupted-run recovery, and honest simulated-demo disclosure.
- **Tests & Build**: `tsc --noEmit` (0 errors), `vite build` (1.56s), Chrome CDP desktop/mobile/reload persistence passed (`WEBGL_ERROR_CODE: 0`, 0 console/page errors).
- **Screenshots**: `phase5-desktop-failed-retry.png`, `phase5-desktop-proposal.png`, `phase5-desktop-combined-result.png`, `phase5-mobile-workspace.png`, `phase5-mobile-result.png`, `phase5-mobile-hero-nav.png`, `phase5_review.md`.

---

## Current Phase

### Phase 6 — Real AI Agent Intelligence & Orchestration (`in_progress`)
- **Planned**: Secure `server/` Node HTTP API using official `@google/genai` SDK (`gemini-4-hydrogen` via Interactions API), 7 role-specific instructions, 1-level delegation with anti-loop guard, limits (3 subtasks, 4000 chars, timeout, 1 retry, `max_output_tokens`), external-action approval gate (`executed: false`), `Cancel task`, graceful `503 API_KEY_MISSING`, explicit opt-in Demo mode, `SETUP.md`, automated tests (`node --test`).
- **Next**: Initialize Git baseline, install `@google/genai`, inspect SDK types, and implement `server/`.

### Phase 7 — Final Polish (`pending`)
- **Planned**: Vite chunk splitting, lazy WebGL `<Canvas>` mounting (`1` context at initial load), skip-link & a11y audit, static+API local production check (`JELLICO_SERVE_STATIC=true`), full desktop/mobile regression pass, final Git checkpoint.

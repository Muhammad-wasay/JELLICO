import { useEffect, useRef, useState } from 'react';
import { getAgentById, type AgentId } from '../agents/agentRegistry';
import { WorkspaceStageScene } from '../components/WorkspaceStageScene';
import { getAgentTheme, getThemeCssVars } from '../theme/agentThemes';
import { ACTIVITY_STATUS_LABELS } from '../workflow/taskTypes';
import { useWorkspaceController } from '../workflow/useWorkspaceController';
import { AgentRoster } from './AgentRoster';
import { TaskComposer } from './TaskComposer';
import { TaskHistory } from './TaskHistory';
import { TaskInspector } from './TaskInspector';

export interface WorkspaceSectionProps {
  readonly initialAgentId?: AgentId;
  readonly standalonePage?: boolean;
  readonly onSelectedAgentChange?: (agentId: AgentId) => void;
  readonly onBackToShowcase?: () => void;
}

/**
 * Dedicated Interactive Agent Playground supporting secure server-side Gemini AI
 * orchestration and explicit opt-in simulated demo mode.
 */
export function WorkspaceSection({
  initialAgentId,
  standalonePage = false,
  onSelectedAgentChange,
  onBackToShowcase,
}: WorkspaceSectionProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const appliedInitialRef = useRef<boolean>(!initialAgentId);
  const [isInView, setIsInView] = useState<boolean>(standalonePage);
  const [hasEnteredView, setHasEnteredView] = useState<boolean>(standalonePage);
  const controller = useWorkspaceController();

  useEffect(() => {
    if (!appliedInitialRef.current && initialAgentId) {
      appliedInitialRef.current = true;
      if (controller.selectedAgentId !== initialAgentId) {
        controller.selectAgent(initialAgentId);
      }
      return;
    }
    onSelectedAgentChange?.(controller.selectedAgentId);
  }, [initialAgentId, controller.selectedAgentId, controller.selectAgent, onSelectedAgentChange]);

  // Lazy-mount Workspace WebGL canvas near viewport, and pause off-screen frames.
  useEffect(() => {
    const node = sectionRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setHasEnteredView(true);
      setIsInView(true);
      return;
    }

    const mountObserver = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setHasEnteredView(true);
          mountObserver.disconnect();
        }
      },
      { rootMargin: '0px', threshold: 0.01 }
    );
    mountObserver.observe(node);

    const frameObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setIsInView(entry.isIntersecting);
        }
      },
      { rootMargin: '0px', threshold: 0.05 }
    );
    frameObserver.observe(node);

    return () => {
      mountObserver.disconnect();
      frameObserver.disconnect();
    };
  }, []);

  const selectedDef = getAgentById(controller.selectedAgentId);
  const selectedRuntime = controller.agentStates[controller.selectedAgentId];
  const isTeamRunning =
    controller.activeTask !== null &&
    controller.activeTask.mode === 'multi' &&
    controller.activeTask.status === 'running' &&
    controller.activeTask.subtasks.length >= 3;

  const stageCaption = isTeamRunning
    ? controller.activeTask?.executionMode === 'demo'
      ? 'Simulated team running subtasks'
      : 'Gemini specialist team running subtasks'
    : `${selectedDef?.name ?? 'Main Assistant'} — ${ACTIVITY_STATUS_LABELS[selectedRuntime.status]}`;

  const healthLabel =
    controller.backendStatus === 'ready'
      ? `Live Gemini ready (${controller.backendHealth?.model ?? 'gemini-4-hydrogen'})`
      : controller.backendStatus === 'checking'
        ? 'Checking local API server...'
        : controller.backendStatus === 'missing_key'
          ? 'API key missing — add GEMINI_API_KEY in .env'
          : 'API server offline — run npm run dev:server';

  const selectedTheme = getAgentTheme(controller.selectedAgentId);

  return (
    <section
      id="workspace"
      ref={sectionRef}
      className={`workspace-section${standalonePage ? ' is-standalone' : ''}`}
      style={getThemeCssVars(selectedTheme)}
      aria-labelledby="workspace-heading"
    >
      <div className="workspace-container">
        <div className="workspace-header">
          {standalonePage && onBackToShowcase ? (
            <button
              type="button"
              className="workspace-back-link"
              onClick={onBackToShowcase}
            >
              &#8592; Back to Jellico showcase
            </button>
          ) : null}
          {standalonePage ? (
            <h1 id="workspace-heading" className="workspace-heading">
              Interactive Agent Workspace
            </h1>
          ) : (
            <h2 id="workspace-heading" className="workspace-heading">
              Interactive Agent Playground
            </h2>
          )}
          <p className="workspace-subtitle">
            Delegate tasks to specialized Gemini agents through a secure server-side API layer,
            or switch explicitly to Simulated demo mode without an API key.
          </p>

          <div className="backend-status-bar" role="status" aria-live="polite">
            <span
              className={`status-pill ${
                controller.backendStatus === 'ready'
                  ? 'status-completed'
                  : controller.backendStatus === 'checking'
                    ? 'status-waiting'
                    : 'status-assigned'
              }`}
            >
              {healthLabel}
            </span>

            <div className="backend-bar-actions">
              <div className="mode-toggle" role="group" aria-label="Execution mode">
                <button
                  type="button"
                  className={`mode-btn${controller.executionMode === 'live' ? ' is-active' : ''}`}
                  aria-pressed={controller.executionMode === 'live'}
                  onClick={() => controller.setExecutionMode('live')}
                >
                  Live AI
                </button>
                <button
                  type="button"
                  className={`mode-btn${controller.executionMode === 'demo' ? ' is-active' : ''}`}
                  aria-pressed={controller.executionMode === 'demo'}
                  onClick={() => controller.setExecutionMode('demo')}
                >
                  Simulated demo
                </button>
              </div>
              <button
                type="button"
                className="clear-history-btn"
                onClick={controller.refreshHealth}
              >
                Check status
              </button>
            </div>
          </div>

          {controller.executionMode === 'live' &&
          controller.backendStatus !== 'ready' &&
          controller.backendStatus !== 'checking' &&
          controller.backendMessage ? (
            <p className="simulation-disclosure" role="note">
              {controller.backendMessage}
            </p>
          ) : controller.executionMode === 'demo' ? (
            <p className="simulation-disclosure" role="note">
              Simulated demo mode active — runs locally in your browser with no external AI calls.
            </p>
          ) : null}
        </div>

        <div className="workspace-grid">
          <div className="workspace-left-column">
            <div className="workspace-stage-card">
              <div className="workspace-canvas-frame">
                {hasEnteredView ? (
                  <WorkspaceStageScene
                    selectedAgentId={controller.selectedAgentId}
                    activeTask={controller.activeTask}
                    taskCount={controller.tasks.length}
                    agentStates={controller.agentStates}
                    isInView={isInView}
                    onSelectAgent={controller.selectAgent}
                  />
                ) : (
                  <div className="canvas-placeholder" aria-hidden="true">
                    Loading 3D agent stage...
                  </div>
                )}
              </div>
              <div className="workspace-stage-bar">
                <span className="workspace-stage-caption" aria-live="polite">
                  {stageCaption}
                </span>
                {controller.selectedAgentId !== 'main-assistant' ? (
                  <button
                    type="button"
                    className="return-main-btn"
                    onClick={controller.returnToMainAssistant}
                  >
                    Return to Main Assistant
                  </button>
                ) : null}
              </div>
            </div>

            <AgentRoster
              selectedAgentId={controller.selectedAgentId}
              agentStates={controller.agentStates}
              onSelectAgent={controller.selectAgent}
            />
          </div>

          <div className="workspace-right-column">
            <TaskComposer
              executionMode={controller.executionMode}
              selectedAgentId={controller.selectedAgentId}
              onSelectAgent={controller.selectAgent}
              onSubmitTask={controller.submitTask}
            />

            <TaskInspector
              task={controller.activeTask}
              onReassignSubtask={controller.reassignSubtaskOwner}
              onApproveTeam={controller.approveAndRunTeam}
              onRunSolo={controller.runProposedSolo}
              onCancelTask={controller.cancelTask}
              onDecideAction={controller.decideExternalAction}
              onRetryTask={controller.retryTask}
            />

            <TaskHistory
              tasks={controller.tasks}
              activeTaskId={controller.activeTaskId}
              onSelectTask={controller.selectTask}
              onClearHistory={controller.clearHistory}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

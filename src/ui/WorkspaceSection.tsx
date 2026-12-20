import { useEffect, useRef, useState } from 'react';
import { getAgentById } from '../agents/agentRegistry';
import { WorkspaceStageScene } from '../components/WorkspaceStageScene';
import { SIMULATION_DISCLOSURE } from '../workflow/simulatedRunner';
import { ACTIVITY_STATUS_LABELS } from '../workflow/taskTypes';
import { useWorkspaceController } from '../workflow/useWorkspaceController';
import { AgentRoster } from './AgentRoster';
import { TaskComposer } from './TaskComposer';
import { TaskHistory } from './TaskHistory';
import { TaskInspector } from './TaskInspector';

/**
 * Phase 5 interactive agent playground and simulated multi-agent task workflow.
 * Persists tasks and agent runtime states in localStorage across page reloads.
 */
export function WorkspaceSection() {
  const sectionRef = useRef<HTMLElement>(null);
  const [isInView, setIsInView] = useState<boolean>(false);
  const controller = useWorkspaceController();

  // Keep only the visible WebGL canvas running for smooth integrated-GPU performance.
  useEffect(() => {
    const node = sectionRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setIsInView(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setIsInView(entry.isIntersecting);
        }
      },
      { rootMargin: '0px', threshold: 0.05 }
    );
    observer.observe(node);

    return () => {
      observer.disconnect();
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
    ? 'Simulated team running subtasks in parallel'
    : `${selectedDef?.name ?? 'Main Assistant'} — ${ACTIVITY_STATUS_LABELS[selectedRuntime.status]}`;

  return (
    <section
      id="workspace"
      ref={sectionRef}
      className="workspace-section"
      aria-labelledby="workspace-heading"
    >
      <div className="workspace-container">
        <div className="workspace-header">
          <h2 id="workspace-heading" className="workspace-heading">
            Interactive Agent Playground
          </h2>
          <p className="workspace-subtitle">
            Select an agent, assign a task, or let Main Assistant propose a 3-agent team plan
            and combine the finished demo results.
          </p>
          <p className="simulation-disclosure" role="note">
            {SIMULATION_DISCLOSURE}
          </p>
        </div>

        <div className="workspace-grid">
          <div className="workspace-left-column">
            <div className="workspace-stage-card">
              <div className="workspace-canvas-frame">
                <WorkspaceStageScene
                  selectedAgentId={controller.selectedAgentId}
                  activeTask={controller.activeTask}
                  taskCount={controller.tasks.length}
                  agentStates={controller.agentStates}
                  isInView={isInView}
                  onSelectAgent={controller.selectAgent}
                />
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
              selectedAgentId={controller.selectedAgentId}
              onSelectAgent={controller.selectAgent}
              onSubmitTask={controller.submitTask}
            />

            <TaskInspector
              task={controller.activeTask}
              onReassignSubtask={controller.reassignSubtaskOwner}
              onApproveTeam={controller.approveAndRunTeam}
              onRunSolo={controller.runProposedSolo}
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

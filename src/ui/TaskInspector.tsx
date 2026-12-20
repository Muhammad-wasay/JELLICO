import { getAgentById, type AgentId } from '../agents/agentRegistry';
import {
  ACTIVITY_STATUS_LABELS,
  SPECIALIST_AGENT_IDS,
  TASK_STATUS_LABELS,
  type WorkflowTask,
} from '../workflow/taskTypes';

export interface TaskInspectorProps {
  readonly task: WorkflowTask | null;
  readonly onReassignSubtask: (
    taskId: string,
    subtaskId: string,
    newOwnerId: AgentId
  ) => void;
  readonly onApproveTeam: (taskId: string) => void;
  readonly onRunSolo: (taskId: string) => void;
  readonly onRetryTask: (taskId: string) => void;
}

/**
 * Live inspector for the active workflow task: shows loading state, editable
 * Main Assistant team proposal, per-subtask progress, failure retry, and
 * clearly labeled simulated combined results.
 */
export function TaskInspector({
  task,
  onReassignSubtask,
  onApproveTeam,
  onRunSolo,
  onRetryTask,
}: TaskInspectorProps) {
  if (!task) {
    return (
      <div className="inspector-card inspector-empty">
        <h3 className="panel-heading">Active task</h3>
        <p className="empty-state-copy">
          Submit a prompt above to watch a single agent run or have Main Assistant propose
          a 3-agent breakdown.
        </p>
      </div>
    );
  }

  const ownerDef = getAgentById(task.assignedAgentId);
  const completedCount = task.subtasks.filter((s) => s.status === 'completed').length;
  const totalCount = task.subtasks.length;
  const progressPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  return (
    <section className="inspector-card" aria-label="Active task details" aria-live="polite">
      <div className="inspector-head">
        <div className="inspector-title-block">
          <h3 className="panel-heading">Active task</h3>
          <span className="inspector-owner">
            {task.mode === 'multi'
              ? 'Main Assistant team'
              : (ownerDef?.name ?? 'Main Assistant')}
          </span>
        </div>
        <span className={`status-pill status-${task.status}`}>
          {TASK_STATUS_LABELS[task.status]}
        </span>
      </div>

      <p className="inspector-prompt">{task.prompt}</p>

      {task.status === 'loading' ? (
        <p className="inline-status-note">
          Preparing simulated workflow in your browser...
        </p>
      ) : null}

      {task.mode === 'multi' && totalCount > 0 ? (
        <div className="subtask-block">
          <div className="progress-header">
            <span className="progress-label">
              {completedCount} of {totalCount} subtasks completed
            </span>
            <span className="progress-pct">{progressPct}%</span>
          </div>
          <div
            className="progress-track"
            role="progressbar"
            aria-label="Subtask progress"
            aria-valuemin={0}
            aria-valuemax={totalCount}
            aria-valuenow={completedCount}
          >
            <div
              className="progress-fill"
              style={{ transform: `scaleX(${totalCount > 0 ? completedCount / totalCount : 0})` }}
            />
          </div>

          <ul className="subtask-list">
            {task.subtasks.map((sub) => {
              const subOwner = getAgentById(sub.ownerId);
              return (
                <li key={sub.id} className="subtask-item">
                  <div className="subtask-item-top">
                    <span className="subtask-title">{sub.title}</span>
                    <span className={`status-pill status-${sub.status}`}>
                      {ACTIVITY_STATUS_LABELS[sub.status]}
                    </span>
                  </div>

                  <div className="subtask-owner-row">
                    {task.status === 'proposed' ? (
                      <label className="subtask-select-wrap">
                        <span className="field-label">Owner</span>
                        <select
                          className="agent-select agent-select-compact"
                          value={sub.ownerId}
                          onChange={(e) =>
                            onReassignSubtask(task.id, sub.id, e.target.value as AgentId)
                          }
                        >
                          {SPECIALIST_AGENT_IDS.map((specId) => {
                            const specDef = getAgentById(specId);
                            return (
                              <option key={specId} value={specId}>
                                {specDef?.name ?? specId}
                              </option>
                            );
                          })}
                        </select>
                      </label>
                    ) : (
                      <span className="subtask-owner-name">
                        Owner: {subOwner?.name ?? sub.ownerId}
                      </span>
                    )}
                  </div>

                  {sub.output ? <p className="subtask-output">{sub.output}</p> : null}
                  {sub.error ? <p className="subtask-error">{sub.error}</p> : null}
                </li>
              );
            })}
          </ul>

          {task.status === 'proposed' ? (
            <div className="inspector-actions">
              <button
                type="button"
                className="composer-submit-btn"
                onClick={() => onApproveTeam(task.id)}
              >
                Approve &amp; run team
              </button>
              <button
                type="button"
                className="secondary-action-btn"
                onClick={() => onRunSolo(task.id)}
              >
                Run solo instead
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {task.status === 'failed' ? (
        <div className="error-panel" role="alert">
          <p className="error-panel-text">
            {task.error ?? 'Simulated task failed. Try running it again.'}
          </p>
          <button
            type="button"
            className="secondary-action-btn"
            onClick={() => onRetryTask(task.id)}
          >
            Retry task
          </button>
        </div>
      ) : null}

      {task.status === 'completed' ? (
        <div className="result-panel">
          <span className="result-label">Simulated demo result</span>
          <p className="result-text">
            {task.combinedSummary ?? task.singleOutput ?? 'Completed simulated task.'}
          </p>
        </div>
      ) : null}
    </section>
  );
}

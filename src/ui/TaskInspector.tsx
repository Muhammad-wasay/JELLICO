import { getAgentById, type AgentId } from '../agents/agentRegistry';
import {
  ACTIVITY_STATUS_LABELS,
  EXTERNAL_ACTION_LABELS,
  SPECIALIST_AGENT_IDS,
  TASK_STATUS_LABELS,
  type ExternalActionApprovalStatus,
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
  readonly onCancelTask: (taskId: string) => void;
  readonly onDecideAction: (
    taskId: string,
    actionId: string,
    decision: Exclude<ExternalActionApprovalStatus, 'pending'>
  ) => void;
  readonly onRetryTask: (taskId: string) => void;
}

/**
 * Live task inspector showing Live AI vs Simulated demo badges, delegation plan,
 * Cancel / Approve / Retry controls, structured deliverables, grounded sources,
 * and explicit user approval gates for any proposed external actions.
 */
export function TaskInspector({
  task,
  onReassignSubtask,
  onApproveTeam,
  onRunSolo,
  onCancelTask,
  onDecideAction,
  onRetryTask,
}: TaskInspectorProps) {
  if (!task) {
    return (
      <div className="inspector-card inspector-empty">
        <h3 className="panel-heading">Active task</h3>
        <p className="empty-state-copy">
          Submit a prompt above to run a live Gemini task (when configured) or switch to
          Simulated demo mode to explore the workflow locally.
        </p>
      </div>
    );
  }

  const ownerDef = getAgentById(task.assignedAgentId);
  const completedCount = task.subtasks.filter((s) => s.status === 'completed').length;
  const totalCount = task.subtasks.length;
  const progressPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
  const canCancel =
    task.status === 'loading' || task.status === 'proposed' || task.status === 'running';
  const structured = task.structuredResult;
  const isDemo = task.executionMode === 'demo';

  return (
    <section className="inspector-card" aria-label="Active task details" aria-live="polite">
      <div className="inspector-head">
        <div className="inspector-title-block">
          <div className="inspector-title-row">
            <h3 className="panel-heading">Active task</h3>
            <span className={`mode-badge ${isDemo ? 'mode-badge-demo' : 'mode-badge-live'}`}>
              {isDemo ? 'Simulated demo' : 'Live Gemini AI'}
            </span>
          </div>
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
      {task.rationale ? <p className="inline-status-note">{task.rationale}</p> : null}

      {task.status === 'loading' ? (
        <p className="inline-status-note">
          {isDemo
            ? 'Preparing simulated workflow in your browser...'
            : 'Contacting server-side Gemini orchestrator...'}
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
              style={{
                transform: `scaleX(${totalCount > 0 ? completedCount / totalCount : 0})`,
              }}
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
        </div>
      ) : null}

      {task.status === 'proposed' || canCancel ? (
        <div className="inspector-actions">
          {task.status === 'proposed' ? (
            <>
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
            </>
          ) : null}
          {canCancel ? (
            <button
              type="button"
              className="secondary-action-btn"
              onClick={() => onCancelTask(task.id)}
            >
              Cancel task
            </button>
          ) : null}
        </div>
      ) : null}

      {task.status === 'failed' || task.status === 'cancelled' ? (
        <div
          className={task.status === 'failed' ? 'error-panel' : 'cancelled-panel'}
          role={task.status === 'failed' ? 'alert' : 'status'}
        >
          <p className={task.status === 'failed' ? 'error-panel-text' : 'cancelled-panel-text'}>
            {task.error ??
              (task.status === 'cancelled'
                ? 'Task was cancelled before completion.'
                : 'Task failed. Try running it again.')}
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
          <div className="result-head">
            <span className="result-label">
              {isDemo ? 'Simulated demo result' : 'Gemini AI result'}
            </span>
            {structured ? (
              <span className="result-meta">
                {structured.model}
                {structured.usage?.totalTokens !== undefined
                  ? ` (${structured.usage.totalTokens} tokens)`
                  : ''}
              </span>
            ) : null}
          </div>

          <p className="result-text">
            {structured?.deliverable ??
              task.combinedSummary ??
              task.singleOutput ??
              'Completed task.'}
          </p>

          {structured && structured.keyPoints.length > 0 ? (
            <ul className="result-points">
              {structured.keyPoints.map((pt) => (
                <li key={pt}>{pt}</li>
              ))}
            </ul>
          ) : null}

          {structured && structured.sources.length > 0 ? (
            <div className="result-sources">
              <span className="result-sources-label">Sources</span>
              <ul className="sources-list">
                {structured.sources.map((src) => (
                  <li key={src.url}>
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="source-link"
                    >
                      {src.title}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}

      {task.externalActions.length > 0 ? (
        <div className="approval-panel" role="region" aria-label="External action approvals">
          <span className="approval-heading">Approval required — not executed</span>
          <p className="approval-note">
            Jellico never sends messages, publishes content, or changes external systems
            automatically. Approve or reject each draft proposal below.
          </p>
          <ul className="approval-list">
            {task.externalActions.map((act) => (
              <li key={act.id} className="approval-item">
                <div className="approval-item-top">
                  <span className="approval-kind">{EXTERNAL_ACTION_LABELS[act.kind]}</span>
                  <span
                    className={`status-pill ${
                      act.approvalStatus === 'approved'
                        ? 'status-completed'
                        : act.approvalStatus === 'rejected'
                          ? 'status-failed'
                          : 'status-waiting'
                    }`}
                  >
                    {act.approvalStatus === 'pending'
                      ? 'Pending approval'
                      : act.approvalStatus === 'approved'
                        ? 'Draft approved (not executed)'
                        : 'Rejected'}
                  </span>
                </div>
                <p className="approval-desc">{act.description}</p>
                {act.approvalStatus === 'pending' ? (
                  <div className="approval-actions">
                    <button
                      type="button"
                      className="return-main-btn"
                      onClick={() => onDecideAction(task.id, act.id, 'approved')}
                    >
                      Approve draft
                    </button>
                    <button
                      type="button"
                      className="clear-history-btn"
                      onClick={() => onDecideAction(task.id, act.id, 'rejected')}
                    >
                      Reject
                    </button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

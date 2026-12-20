import { getAgentById } from '../agents/agentRegistry';
import { TASK_STATUS_LABELS, type WorkflowTask } from '../workflow/taskTypes';

export interface TaskHistoryProps {
  readonly tasks: ReadonlyArray<WorkflowTask>;
  readonly activeTaskId: string | null;
  readonly onSelectTask: (taskId: string) => void;
  readonly onClearHistory: () => void;
}

/**
 * Locally persisted task history list with Live AI vs Demo badges and clear action.
 */
export function TaskHistory({
  tasks,
  activeTaskId,
  onSelectTask,
  onClearHistory,
}: TaskHistoryProps) {
  return (
    <div className="history-card">
      <div className="history-head">
        <h3 className="panel-heading">Task history</h3>
        {tasks.length > 0 ? (
          <button
            type="button"
            className="clear-history-btn"
            onClick={onClearHistory}
          >
            Clear history
          </button>
        ) : null}
      </div>

      {tasks.length === 0 ? (
        <p className="empty-state-copy">
          Tasks you run are saved locally in this browser across refreshes.
        </p>
      ) : (
        <ul className="history-list" aria-label="Task history">
          {tasks.map((task) => {
            const isSelected = task.id === activeTaskId;
            const ownerName =
              task.mode === 'multi'
                ? 'Main Assistant team'
                : (getAgentById(task.assignedAgentId)?.name ?? 'Main Assistant');
            const doneSubs = task.subtasks.filter((s) => s.status === 'completed').length;

            return (
              <li key={task.id}>
                <button
                  type="button"
                  className={`history-item${isSelected ? ' is-selected' : ''}`}
                  aria-pressed={isSelected}
                  onClick={() => onSelectTask(task.id)}
                >
                  <span className="history-item-top">
                    <span className="history-prompt">{task.prompt}</span>
                    <span className={`status-pill status-${task.status}`}>
                      {TASK_STATUS_LABELS[task.status]}
                    </span>
                  </span>
                  <span className="history-meta">
                    <span>{task.executionMode === 'demo' ? 'Demo' : 'Live AI'}</span>
                    <span>{ownerName}</span>
                    {task.mode === 'multi' && task.subtasks.length > 0 ? (
                      <span>
                        {doneSubs}/{task.subtasks.length} subtasks
                      </span>
                    ) : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

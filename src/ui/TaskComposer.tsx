import { useState, type FormEvent } from 'react';
import { AGENT_REGISTRY, getAgentById, type AgentId } from '../agents/agentRegistry';
import type { ExecutionMode, TaskMode } from '../workflow/taskTypes';
import type { SubmitTaskInput } from '../workflow/useWorkspaceController';

export interface TaskComposerProps {
  readonly executionMode: ExecutionMode;
  readonly selectedAgentId: AgentId;
  readonly onSelectAgent: (agentId: AgentId) => void;
  readonly onSubmitTask: (input: SubmitTaskInput) => void;
}

const STARTER_PROMPTS: ReadonlyArray<{
  readonly label: string;
  readonly prompt: string;
  readonly agentId: AgentId;
  readonly mode: TaskMode;
  readonly simulateFailure: boolean;
}> = [
  {
    label: 'Launch teaser plan',
    prompt: 'Plan a launch teaser with research, code, and analytics',
    agentId: 'main-assistant',
    mode: 'multi',
    simulateFailure: false,
  },
  {
    label: 'Debug latency spike',
    prompt: 'Debug checkout latency spikes and list verification checks',
    agentId: 'coding',
    mode: 'single',
    simulateFailure: false,
  },
  {
    label: 'Draft & publish email',
    prompt: 'Draft a short launch announcement email and publish a release note',
    agentId: 'writing',
    mode: 'single',
    simulateFailure: false,
  },
];

/**
 * Task composer supporting both live Gemini AI requests (via server proxy)
 * and explicit opt-in simulated demo runs.
 */
export function TaskComposer({
  executionMode,
  selectedAgentId,
  onSelectAgent,
  onSubmitTask,
}: TaskComposerProps) {
  const [prompt, setPrompt] = useState<string>('');
  const [mode, setMode] = useState<TaskMode>('multi');
  const [simulateFailure, setSimulateFailure] = useState<boolean>(false);

  const selectedDef = getAgentById(selectedAgentId) ?? AGENT_REGISTRY[0];
  const isMainAssistant = selectedAgentId === 'main-assistant';
  const effectiveMode: TaskMode = isMainAssistant ? mode : 'single';
  const isDemo = executionMode === 'demo';
  const canSubmit = prompt.trim().length > 0;

  const submitLabel =
    isMainAssistant && effectiveMode === 'multi'
      ? isDemo
        ? 'Propose demo plan'
        : 'Plan with Gemini'
      : isDemo
        ? `Run ${selectedDef?.shortLabel ?? 'Main'} demo`
        : `Ask ${selectedDef?.shortLabel ?? 'Main'}`;

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (!canSubmit) {
      return;
    }
    onSubmitTask({
      prompt,
      assignedAgentId: selectedAgentId,
      mode: effectiveMode,
      simulateFailure: isDemo ? simulateFailure : false,
    });
    setPrompt('');
    setSimulateFailure(false);
  };

  return (
    <form className="composer-card" onSubmit={handleSubmit}>
      <div className="composer-head">
        <div className="composer-title-row">
          <label htmlFor="task-prompt-input" className="panel-heading">
            Create a task
          </label>
          <span className={`mode-badge ${isDemo ? 'mode-badge-demo' : 'mode-badge-live'}`}>
            {isDemo ? 'Simulated demo' : 'Live Gemini AI'}
          </span>
        </div>

        <div className="starter-chips" role="group" aria-label="Starter prompts">
          {STARTER_PROMPTS.map((chip) => (
            <button
              key={chip.label}
              type="button"
              className="starter-chip"
              onClick={() => {
                setPrompt(chip.prompt);
                setMode(chip.mode);
                setSimulateFailure(chip.simulateFailure);
                onSelectAgent(chip.agentId);
              }}
            >
              {chip.label}
            </button>
          ))}
        </div>
      </div>

      <textarea
        id="task-prompt-input"
        className="task-textarea"
        rows={2}
        maxLength={4000}
        placeholder={
          isDemo
            ? 'Describe a task to preview the simulated workflow locally...'
            : 'Ask Gemini to plan a team or run a specialist agent securely via /api...'
        }
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
      />

      <div className="composer-controls">
        <div className="composer-field">
          <label htmlFor="task-agent-select" className="field-label">
            Assign to
          </label>
          <select
            id="task-agent-select"
            className="agent-select"
            value={selectedAgentId}
            onChange={(e) => onSelectAgent(e.target.value as AgentId)}
          >
            {AGENT_REGISTRY.map((agent) => (
              <option key={agent.id} value={agent.id}>
                {agent.name}
              </option>
            ))}
          </select>
        </div>

        {isMainAssistant ? (
          <div className="mode-toggle" role="group" aria-label="Main Assistant task mode">
            <button
              type="button"
              className={`mode-btn${mode === 'multi' ? ' is-active' : ''}`}
              aria-pressed={mode === 'multi'}
              onClick={() => setMode('multi')}
            >
              Propose team split
            </button>
            <button
              type="button"
              className={`mode-btn${mode === 'single' ? ' is-active' : ''}`}
              aria-pressed={mode === 'single'}
              onClick={() => setMode('single')}
            >
              Run solo
            </button>
          </div>
        ) : null}
      </div>

      <div className="composer-footer">
        {isDemo ? (
          <label className="failure-toggle">
            <input
              type="checkbox"
              checked={simulateFailure}
              onChange={(e) => setSimulateFailure(e.target.checked)}
            />
            <span>Simulate failure (demo)</span>
          </label>
        ) : (
          <span className="field-label">
            Max 3 subtasks, 4,000-character limit, approval required for external actions
          </span>
        )}

        <button type="submit" className="composer-submit-btn" disabled={!canSubmit}>
          {submitLabel}
        </button>
      </div>
    </form>
  );
}

import { AGENT_REGISTRY, type AgentId } from '../agents/agentRegistry';
import {
  ACTIVITY_STATUS_LABELS,
  type AgentRuntimeState,
} from '../workflow/taskTypes';

export interface AgentRosterProps {
  readonly selectedAgentId: AgentId;
  readonly agentStates: Readonly<Record<AgentId, AgentRuntimeState>>;
  readonly onSelectAgent: (agentId: AgentId) => void;
}

/**
 * Selectable roster of all 7 Jellico agents showing each agent's role,
 * live activity status pill, and concise current status note.
 */
export function AgentRoster({
  selectedAgentId,
  agentStates,
  onSelectAgent,
}: AgentRosterProps) {
  return (
    <div className="roster-panel">
      <h3 className="panel-heading">Agents</h3>
      <ul className="agent-roster" aria-label="Available Jellico agents">
        {AGENT_REGISTRY.map((agent) => {
          const runtime = agentStates[agent.id];
          const isSelected = agent.id === selectedAgentId;
          return (
            <li key={agent.id}>
              <button
                type="button"
                className={`roster-item${isSelected ? ' is-selected' : ''}`}
                aria-pressed={isSelected}
                onClick={() => onSelectAgent(agent.id)}
              >
                <span className="roster-item-top">
                  <span className="roster-item-name">{agent.name}</span>
                  <span className={`status-pill status-${runtime.status}`}>
                    {ACTIVITY_STATUS_LABELS[runtime.status]}
                  </span>
                </span>
                <span className="roster-item-role">{agent.role}</span>
                <span className="roster-item-note">{runtime.note}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

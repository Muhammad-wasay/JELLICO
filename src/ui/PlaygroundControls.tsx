import { AGENT_REGISTRY, type AgentId } from '../agents/agentRegistry';
import { MAX_SUB_AGENTS } from '../state/playgroundState';

export interface PlaygroundControlsProps {
  readonly activeRole: AgentId;
  readonly subAgentCount: number;
  readonly isMergeHovering: boolean;
  readonly onSelectRole: (roleId: AgentId) => void;
  readonly onSplit: () => void;
  readonly onMerge: () => void;
}

function getSwapperLabel(name: string): string {
  return name.replace(' Agent', '');
}

/**
 * Hero Swapper bar with live active role identity, all 7 interactive roles,
 * and Split/Merge controls anchored cleanly inside the Hero section.
 */
export function PlaygroundControls({
  activeRole,
  subAgentCount,
  isMergeHovering,
  onSelectRole,
  onSplit,
  onMerge,
}: PlaygroundControlsProps) {
  const canSplit = subAgentCount < MAX_SUB_AGENTS;
  const canMerge = subAgentCount > 0;
  const activeAgent = AGENT_REGISTRY.find((a) => a.id === activeRole) ?? AGENT_REGISTRY[0];
  const activeName = activeAgent?.name ?? 'Main Assistant';
  const activeRoleLabel = activeAgent?.role ?? 'Central orchestrator';
  const activeDescription =
    activeAgent?.description ?? 'Starts every task, reads the room, and pulls in help when needed.';
  const activeShort = activeAgent?.shortLabel ?? 'Main';

  const statusText = isMergeHovering
    ? `Release to merge into ${activeShort}`
    : subAgentCount === 0
      ? 'Drag jelly to split'
      : `${subAgentCount} ${activeShort} sub-${subAgentCount === 1 ? 'agent' : 'agents'} active — drag onto main or merge`;

  return (
    <div className="playground-dock" aria-label="Jellico hero swapper and controls">
      <div key={activeRole} className="role-identity" aria-live="polite">
        <div className="role-identity-head">
          <span className="role-identity-name">{activeName}</span>
          <span className="role-identity-meta">{activeRoleLabel}</span>
        </div>
        <p className="role-identity-desc">{activeDescription}</p>
      </div>

      <div className="pill-row" role="group" aria-label="Switch hero agent role">
        {AGENT_REGISTRY.map((agent) => {
          const isActive = agent.id === activeRole;
          return (
            <button
              key={agent.id}
              type="button"
              className={`role-pill${isActive ? ' is-active' : ''}`}
              aria-pressed={isActive}
              onClick={() => onSelectRole(agent.id)}
            >
              {getSwapperLabel(agent.name)}
            </button>
          );
        })}
      </div>

      <div className="action-row">
        <span className="dock-hint" aria-live="polite">
          {statusText}
        </span>
        <div className="action-buttons">
          <button
            type="button"
            className="action-pill"
            disabled={!canSplit}
            onClick={onSplit}
          >
            Split
          </button>
          <button
            type="button"
            className="action-pill action-pill-merge"
            disabled={!canMerge}
            onClick={onMerge}
          >
            Merge{subAgentCount > 0 ? ` (${subAgentCount})` : ''}
          </button>
        </div>
      </div>
    </div>
  );
}

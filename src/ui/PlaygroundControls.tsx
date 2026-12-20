import { useEffect, useState } from 'react';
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

function getNextRoleId(current: AgentId): AgentId {
  const index = AGENT_REGISTRY.findIndex((agent) => agent.id === current);
  const next = AGENT_REGISTRY[(index + 1) % AGENT_REGISTRY.length];
  return next ? next.id : 'main-assistant';
}

/**
 * Reference-matched floating hero capsule ("Make him a [role] [Merge] [Swap]")
 * paired with compact quick-pick role pills and Split button.
 */
export function PlaygroundControls({
  activeRole,
  subAgentCount,
  isMergeHovering,
  onSelectRole,
  onSplit,
  onMerge,
}: PlaygroundControlsProps) {
  const [pickedRole, setPickedRole] = useState<AgentId>(activeRole);

  useEffect(() => {
    setPickedRole(activeRole);
  }, [activeRole]);

  const canSplit = subAgentCount < MAX_SUB_AGENTS;
  const canMerge = subAgentCount > 0;
  const activeAgent = AGENT_REGISTRY.find((a) => a.id === activeRole) ?? AGENT_REGISTRY[0];
  const activeShort = activeAgent?.shortLabel ?? 'Main';

  const hintText = isMergeHovering
    ? `Release to melt back into ${activeShort}.`
    : subAgentCount === 0
      ? 'Pull him hard enough and a piece comes off.'
      : `${subAgentCount} ${activeShort} ${subAgentCount === 1 ? 'piece' : 'pieces'} out. Drag back to merge or hit Merge.`;

  const handleCapsuleSwap = (): void => {
    if (pickedRole !== activeRole) {
      onSelectRole(pickedRole);
      return;
    }
    const next = getNextRoleId(activeRole);
    setPickedRole(next);
    onSelectRole(next);
  };

  return (
    <div className="playground-dock" aria-label="Jellico hero swapper and controls">
      <p className="dock-hint" aria-live="polite">
        {hintText}
      </p>

      <div className="hero-swap-capsule">
        <label className="capsule-prompt" htmlFor="hero-role-select">
          Make him a
        </label>
        <select
          id="hero-role-select"
          className="capsule-select"
          value={pickedRole}
          onChange={(event) => {
            const next = event.target.value as AgentId;
            setPickedRole(next);
            onSelectRole(next);
          }}
        >
          {AGENT_REGISTRY.map((agent) => (
            <option key={agent.id} value={agent.id}>
              {getSwapperLabel(agent.name).toLowerCase()}
            </option>
          ))}
        </select>

        {canMerge ? (
          <button
            type="button"
            className="capsule-merge-btn"
            onClick={onMerge}
          >
            Merge ({subAgentCount})
          </button>
        ) : null}

        <button
          type="button"
          className="capsule-swap-btn"
          onClick={handleCapsuleSwap}
        >
          Swap
        </button>
      </div>

      <div className="hero-quick-bar">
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

        <button
          type="button"
          className="action-pill"
          disabled={!canSplit}
          onClick={onSplit}
        >
          Split{subAgentCount > 0 ? ` (${subAgentCount}/${MAX_SUB_AGENTS})` : ''}
        </button>
      </div>
    </div>
  );
}

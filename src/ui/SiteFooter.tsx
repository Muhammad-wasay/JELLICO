import { AGENT_REGISTRY, type AgentId } from '../agents/agentRegistry';
import { getThemeCssVars, type AgentTheme } from '../theme/agentThemes';

export interface SiteFooterProps {
  readonly theme: AgentTheme;
  readonly onJumpToRole: (roleId: AgentId) => void;
  readonly onOpenWorkspace: () => void;
}

/**
 * Clean pastel studio footer linking directly to each live 3D role and the dedicated Workspace.
 */
export function SiteFooter({ theme, onJumpToRole, onOpenWorkspace }: SiteFooterProps) {
  return (
    <footer className="site-footer" style={getThemeCssVars(theme)}>
      <div className="site-footer-inner">
        <div className="footer-brand-block">
          <button
            type="button"
            className="brand-mark footer-brand brand-mark-btn"
            onClick={() => onJumpToRole('main-assistant')}
          >
            Jellico
          </button>
          <p className="footer-summary">
            One jelly assistant that morphs, splits, and merges around your day.
          </p>
        </div>

        <nav className="footer-roles" aria-label="Jump to hero agent role">
          {AGENT_REGISTRY.map((agent) => (
            <button
              key={agent.id}
              type="button"
              className="footer-role-link"
              onClick={() => onJumpToRole(agent.id)}
            >
              {agent.name.replace(' Agent', '')}
            </button>
          ))}
          <button
            type="button"
            className="footer-role-link footer-workspace-link"
            onClick={onOpenWorkspace}
          >
            Open Workspace
          </button>
        </nav>
      </div>
    </footer>
  );
}

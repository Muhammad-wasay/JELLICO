import { AGENT_REGISTRY, type AgentId } from '../agents/agentRegistry';

export interface SiteFooterProps {
  readonly onJumpToRole: (roleId: AgentId) => void;
}

/**
 * Clean pastel studio footer linking directly back to each live 3D role in the hero.
 */
export function SiteFooter({ onJumpToRole }: SiteFooterProps) {
  return (
    <footer className="site-footer">
      <div className="site-footer-inner">
        <div className="footer-brand-block">
          <a href="#hero" className="brand-mark footer-brand">
            Jellico
          </a>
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
        </nav>
      </div>
    </footer>
  );
}

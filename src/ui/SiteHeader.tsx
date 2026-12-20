import { useEffect, useState } from 'react';
import { getThemeCssVars, type AgentTheme } from '../theme/agentThemes';

export type ActiveAppView = 'showcase' | 'workspace';

export interface SiteHeaderProps {
  readonly activeView: ActiveAppView;
  readonly theme: AgentTheme;
  readonly onNavigateView: (view: ActiveAppView, anchorId?: string) => void;
  readonly onReplayIntro: () => void;
}

/**
 * Floating glassy pill navbar matching the Jellico reference experience.
 * Separates the pure Showcase landing page from the dedicated AI Workspace view.
 */
export function SiteHeader({
  activeView,
  theme,
  onNavigateView,
  onReplayIntro,
}: SiteHeaderProps) {
  const [scrolled, setScrolled] = useState<boolean>(false);

  useEffect(() => {
    const onScroll = (): void => {
      setScrolled(window.scrollY > 24);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  return (
    <header
      className={`site-header floating-jelly-nav-wrap${scrolled ? ' is-scrolled' : ''}`}
      style={getThemeCssVars(theme)}
    >
      <div className="floating-jelly-nav">
        <button
          type="button"
          className="brand-mark brand-mark-btn"
          onClick={() => onNavigateView('showcase', 'hero')}
        >
          Jellico
        </button>

        <nav className="site-nav" aria-label="Primary">
          {activeView === 'showcase' ? (
            <>
              <button
                type="button"
                className="site-nav-link site-nav-btn site-nav-link-hide-sm"
                onClick={() => onNavigateView('showcase', 'who-he-can-be')}
              >
                Who he can be
              </button>
              <button
                type="button"
                className="site-nav-link site-nav-btn site-nav-link-hide-sm"
                onClick={() => onNavigateView('showcase', 'what-he-does')}
              >
                What he does
              </button>
              <button
                type="button"
                className="site-nav-link site-nav-btn"
                onClick={() => onNavigateView('showcase', 'how-he-splits')}
              >
                How he splits
              </button>
              <button
                type="button"
                className="header-replay-btn"
                onClick={onReplayIntro}
              >
                Replay
              </button>
              <button
                type="button"
                className="nav-workspace-cta"
                onClick={() => onNavigateView('workspace')}
              >
                Workspace
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="site-nav-link site-nav-btn"
                onClick={() => onNavigateView('showcase', 'hero')}
              >
                &#8592; Back to showcase
              </button>
              <button
                type="button"
                className="nav-workspace-cta is-current"
                aria-current="page"
                onClick={() => onNavigateView('workspace')}
              >
                Workspace
              </button>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}

import { useEffect, useState } from 'react';

export interface SiteHeaderProps {
  readonly onReplayIntro: () => void;
}

/**
 * Minimal fixed studio header with quick anchors and a live Replay intro action.
 */
export function SiteHeader({ onReplayIntro }: SiteHeaderProps) {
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
    <header className={`site-header${scrolled ? ' is-scrolled' : ''}`}>
      <div className="site-header-inner">
        <a href="#hero" className="brand-mark">
          Jellico
        </a>

        <nav className="site-nav" aria-label="Primary">
          <a href="#hero" className="site-nav-link site-nav-link-playground">
            Playground
          </a>
          <a href="#story" className="site-nav-link">
            How he works
          </a>
          <a href="#workspace" className="site-nav-link">
            Workspace
          </a>
          <button type="button" className="header-replay-btn" onClick={onReplayIntro}>
            Replay intro
          </button>
        </nav>
      </div>
    </header>
  );
}

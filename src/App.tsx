import { useCallback, useEffect, useRef, useState } from 'react';
import { AGENT_REGISTRY, getAgentById, type AgentId } from './agents/agentRegistry';
import { prefersReducedMotion } from './animations/jellyMotion';
import type { SplitBurstEvent } from './components/JellyBubbleEffects';
import { JellyScene, type SplitRecoilEvent } from './components/JellyScene';
import { getAgentTheme, getThemeCssVars } from './theme/agentThemes';
import { AgentCarouselSection } from './ui/AgentCarouselSection';
import { DayTimelineSection } from './ui/DayTimelineSection';
import { PlaygroundControls } from './ui/PlaygroundControls';
import { SiteFooter } from './ui/SiteFooter';
import { SiteHeader, type ActiveAppView } from './ui/SiteHeader';
import { SplitStorySection } from './ui/SplitStorySection';
import { WorkspaceSection } from './ui/WorkspaceSection';
import {
  computeSubAgentSlots,
  getPrimaryHomePosition,
  getSubAgentScale,
  MAX_SUB_AGENTS,
  MERGE_PROXIMITY,
  type IntroPhase,
  type SubAgentInstance,
} from './state/playgroundState';

function readInitialRole(): AgentId {
  if (typeof window === 'undefined') {
    return 'main-assistant';
  }
  const param = new URLSearchParams(window.location.search).get('agent');
  return (param && getAgentById(param)?.id) || 'main-assistant';
}

function readInitialView(): ActiveAppView {
  if (typeof window === 'undefined') {
    return 'showcase';
  }
  const viewParam = new URLSearchParams(window.location.search).get('view');
  if (viewParam === 'workspace' || window.location.hash === '#workspace') {
    return 'workspace';
  }
  return 'showcase';
}

function getInitialIntroPhase(): IntroPhase {
  if (readInitialRole() !== 'main-assistant' || readInitialView() === 'workspace' || prefersReducedMotion()) {
    return 'interactive';
  }
  return 'entering';
}

interface ThemeWipeState {
  readonly key: number;
  readonly color: string;
}

export function App() {
  const [activeView, setActiveView] = useState<ActiveAppView>(() => readInitialView());
  const [activeRole, setActiveRole] = useState<AgentId>(() => readInitialRole());
  const [workspaceAgentId, setWorkspaceAgentId] = useState<AgentId>(() => readInitialRole());
  const [subAgents, setSubAgents] = useState<ReadonlyArray<SubAgentInstance>>([]);
  const [selectedId, setSelectedId] = useState<string | null>('primary');
  const [isMergeHovering, setIsMergeHovering] = useState<boolean>(false);
  const [absorbToken, setAbsorbToken] = useState<number>(0);
  const [burstEvent, setBurstEvent] = useState<SplitBurstEvent | null>(null);
  const [splitRecoilEvent, setSplitRecoilEvent] = useState<SplitRecoilEvent | null>(null);
  const [themeWipe, setThemeWipe] = useState<ThemeWipeState | null>(null);
  const [isPortrait, setIsPortrait] = useState<boolean>(false);
  const [introPhase, setIntroPhase] = useState<IntroPhase>(() => getInitialIntroPhase());
  const [introRunId, setIntroRunId] = useState<number>(0);
  const [userDismissedChorus, setUserDismissedChorus] = useState<boolean>(
    () => readInitialRole() !== 'main-assistant'
  );
  const [isHeroInView, setIsHeroInView] = useState<boolean>(true);

  const heroRef = useRef<HTMLElement>(null);
  const nextIdRef = useRef<number>(1);
  const burstSeqRef = useRef<number>(1);
  const wipeSeqRef = useRef<number>(1);
  const isPortraitRef = useRef<boolean>(false);
  const introTimerRef = useRef<number | null>(null);
  const trySplitTimerRef = useRef<number | null>(null);
  const wipeTimerRef = useRef<number | null>(null);
  const scrollAnchorRef = useRef<string | null>(null);
  isPortraitRef.current = isPortrait;

  const activeTheme = getAgentTheme(activeView === 'workspace' ? workspaceAgentId : activeRole);
  const heroTheme = getAgentTheme(activeRole);

  const triggerThemeWipe = useCallback((nextColor: string): void => {
    if (prefersReducedMotion()) {
      return;
    }
    const key = wipeSeqRef.current;
    wipeSeqRef.current += 1;
    setThemeWipe({ key, color: nextColor });
    if (wipeTimerRef.current !== null) {
      window.clearTimeout(wipeTimerRef.current);
    }
    wipeTimerRef.current = window.setTimeout(() => {
      setThemeWipe((current) => (current?.key === key ? null : current));
      wipeTimerRef.current = null;
    }, 820);
  }, []);

  // Sync browser back/forward navigation between Showcase and Workspace.
  useEffect(() => {
    const syncFromUrl = (): void => {
      setActiveView(readInitialView());
    };
    window.addEventListener('popstate', syncFromUrl);
    window.addEventListener('hashchange', syncFromUrl);
    return () => {
      window.removeEventListener('popstate', syncFromUrl);
      window.removeEventListener('hashchange', syncFromUrl);
    };
  }, []);

  // Scroll cleanly to requested anchor once Showcase view mounts.
  useEffect(() => {
    if (activeView !== 'showcase' || !scrollAnchorRef.current) {
      return;
    }
    const targetId = scrollAnchorRef.current;
    scrollAnchorRef.current = null;
    const raf = window.requestAnimationFrame(() => {
      const target = document.getElementById(targetId);
      if (target) {
        target.scrollIntoView({
          behavior: prefersReducedMotion() ? 'auto' : 'smooth',
          block: 'start',
        });
      }
    });
    return () => {
      window.cancelAnimationFrame(raf);
    };
  }, [activeView]);

  // Pause Hero WebGL canvas while scrolled past it for smooth iGPU performance.
  useEffect(() => {
    if (activeView !== 'showcase') {
      return;
    }
    const node = heroRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setIsHeroInView(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setIsHeroInView(entry.isIntersecting);
        }
      },
      { rootMargin: '0px', threshold: 0.05 }
    );
    observer.observe(node);

    return () => {
      observer.disconnect();
    };
  }, [activeView]);

  useEffect(() => {
    if (activeView !== 'showcase' || introPhase !== 'entering') {
      return;
    }
    introTimerRef.current = window.setTimeout(() => {
      setIntroPhase('chorus');
    }, 400);
    return () => {
      if (introTimerRef.current !== null) {
        window.clearTimeout(introTimerRef.current);
        introTimerRef.current = null;
      }
    };
  }, [activeView, introPhase, introRunId]);

  useEffect(() => {
    return () => {
      if (trySplitTimerRef.current !== null) {
        window.clearTimeout(trySplitTimerRef.current);
      }
      if (wipeTimerRef.current !== null) {
        window.clearTimeout(wipeTimerRef.current);
      }
    };
  }, []);

  const updateUrl = useCallback((nextView: ActiveAppView, roleId?: AgentId): void => {
    if (typeof window === 'undefined') {
      return;
    }
    const url = new URL(window.location.href);
    if (nextView === 'workspace') {
      url.searchParams.set('view', 'workspace');
      url.hash = '#workspace';
    } else {
      url.searchParams.delete('view');
      if (url.hash === '#workspace') {
        url.hash = '';
      }
    }
    if (roleId) {
      url.searchParams.set('agent', roleId);
    }
    window.history.replaceState({}, '', url.toString());
  }, []);

  const handleNavigateView = useCallback(
    (nextView: ActiveAppView, anchorId?: string): void => {
      if (nextView === 'workspace') {
        setActiveView('workspace');
        setWorkspaceAgentId(activeRole);
        updateUrl('workspace', activeRole);
        window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
        return;
      }

      if (activeView !== 'showcase') {
        scrollAnchorRef.current = anchorId ?? null;
        setActiveView('showcase');
        updateUrl('showcase', activeRole);
        if (!anchorId) {
          window.scrollTo({ top: 0, behavior: 'auto' });
        }
        return;
      }

      if (anchorId) {
        document.getElementById(anchorId)?.scrollIntoView({
          behavior: prefersReducedMotion() ? 'auto' : 'smooth',
          block: 'start',
        });
      } else {
        window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
      }
    },
    [activeRole, activeView, updateUrl]
  );

  const handleOpenWorkspaceWithRole = useCallback(
    (roleId: AgentId): void => {
      setWorkspaceAgentId(roleId);
      setActiveRole(roleId);
      setActiveView('workspace');
      updateUrl('workspace', roleId);
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [updateUrl]
  );

  const handleSelectRole = useCallback(
    (nextRole: AgentId): void => {
      if (nextRole !== activeRole) {
        triggerThemeWipe(getAgentTheme(nextRole).bgHex);
      }
      setActiveRole(nextRole);
      setUserDismissedChorus(nextRole !== 'main-assistant');
      if (nextRole !== 'main-assistant') {
        setIntroPhase('interactive');
      }

      // Critical Shape-Lock: keep any active sub-agents synced with the selected role geometry.
      setSubAgents((prev) =>
        prev.map((sub) => (sub.merging ? sub : { ...sub, roleId: nextRole }))
      );

      updateUrl(activeView, nextRole);
    },
    [activeRole, activeView, triggerThemeWipe, updateUrl]
  );

  const emitSplitBurst = useCallback(
    (
      origin: readonly [number, number, number],
      target: readonly [number, number, number],
      roleId: AgentId
    ): void => {
      const roleTheme = getAgentTheme(roleId);
      const id = burstSeqRef.current;
      burstSeqRef.current += 1;
      setBurstEvent({
        id,
        origin,
        target,
        color: roleTheme.dropletHex,
        attenuationColor: roleTheme.dropletAttenuationHex,
      });
      setSplitRecoilEvent({
        token: id,
        dirX: target[0] - origin[0],
        dirY: target[1] - origin[1],
      });
    },
    []
  );

  const handlePullSplit = useCallback(
    (spawnWorldPos: readonly [number, number, number]): void => {
      setUserDismissedChorus(true);
      setIntroPhase('interactive');
      const instanceId = `sub-${nextIdRef.current}`;
      nextIdRef.current += 1;
      const primaryPos = getPrimaryHomePosition(true, isPortraitRef.current);

      setSubAgents((prev) => {
        const activeSubs = prev.filter((s) => !s.merging);
        if (activeSubs.length >= MAX_SUB_AGENTS) {
          return prev;
        }
        const targetCount = Math.min(MAX_SUB_AGENTS, Math.max(activeSubs.length + 1, 1));
        const candidateSlots = computeSubAgentSlots(targetCount, isPortraitRef.current);
        let bestSlot: readonly [number, number, number] = candidateSlots[0] ?? [2.05, 0.08, 0.16];
        let bestMinDist = -1;
        for (const candidate of candidateSlots) {
          let minDist = Number.POSITIVE_INFINITY;
          for (const existing of activeSubs) {
            const d = Math.hypot(
              candidate[0] - existing.homePos[0],
              candidate[1] - existing.homePos[1]
            );
            if (d < minDist) {
              minDist = d;
            }
          }
          const score = activeSubs.length === 0 ? 1 : minDist;
          if (score > bestMinDist) {
            bestMinDist = score;
            bestSlot = candidate;
          }
        }

        const next: SubAgentInstance = {
          instanceId,
          roleId: activeRole,
          homePos: bestSlot,
          spawnFrom: spawnWorldPos,
          scale: getSubAgentScale(isPortraitRef.current),
          phaseOffset: ((activeSubs.length * 0.23) % 0.85) + 0.1,
          merging: false,
        };
        emitSplitBurst(
          [primaryPos[0], primaryPos[1] + 0.85, primaryPos[2]],
          [bestSlot[0], bestSlot[1] + 0.65, bestSlot[2]],
          activeRole
        );
        setSelectedId(instanceId);
        return [...prev, next];
      });
    },
    [activeRole, emitSplitBurst]
  );

  const handleButtonSplit = useCallback((): void => {
    const primaryPos = getPrimaryHomePosition(true, isPortraitRef.current);
    handlePullSplit([primaryPos[0], primaryPos[1] + 0.1, primaryPos[2]]);
  }, [handlePullSplit]);

  const handleMergeAll = useCallback((): void => {
    setIsMergeHovering(false);
    setSubAgents((prev) => {
      if (prev.length === 0) {
        return prev;
      }
      return prev.map((sub) => (sub.merging ? sub : { ...sub, merging: true }));
    });
    setSelectedId('primary');
  }, []);

  const isNearPrimary = useCallback(
    (worldPos: readonly [number, number, number]): boolean => {
      const primaryPos = getPrimaryHomePosition(true, isPortraitRef.current);
      const dist = Math.hypot(worldPos[0] - primaryPos[0], worldPos[1] - primaryPos[1]);
      return dist <= MERGE_PROXIMITY;
    },
    []
  );

  const handleSubDragMove = useCallback(
    (_instanceId: string, worldPos: readonly [number, number, number]): void => {
      setIsMergeHovering(isNearPrimary(worldPos));
    },
    [isNearPrimary]
  );

  const handleSubDragEnd = useCallback(
    (instanceId: string, worldPos: readonly [number, number, number]): 'merge' | 'settle' => {
      setIsMergeHovering(false);
      if (isNearPrimary(worldPos)) {
        setSubAgents((prev) =>
          prev.map((sub) => (sub.instanceId === instanceId ? { ...sub, merging: true } : sub))
        );
        setSelectedId('primary');
        return 'merge';
      }

      setSubAgents((prev) =>
        prev.map((sub) =>
          sub.instanceId === instanceId ? { ...sub, homePos: worldPos } : sub
        )
      );
      setSelectedId(instanceId);
      return 'settle';
    },
    [isNearPrimary]
  );

  const handleMergeComplete = useCallback((instanceId: string): void => {
    setSubAgents((prev) => prev.filter((sub) => sub.instanceId !== instanceId));
    setAbsorbToken((t) => t + 1);
  }, []);

  const handleReplayIntro = useCallback((): void => {
    if (trySplitTimerRef.current !== null) {
      window.clearTimeout(trySplitTimerRef.current);
      trySplitTimerRef.current = null;
    }
    if (activeView !== 'showcase') {
      scrollAnchorRef.current = 'hero';
      setActiveView('showcase');
    } else {
      heroRef.current?.scrollIntoView({
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        block: 'start',
      });
    }
    setIsMergeHovering(false);
    setSubAgents([]);
    setActiveRole('main-assistant');
    setSelectedId('primary');
    setUserDismissedChorus(false);
    setIntroPhase(prefersReducedMotion() ? 'interactive' : 'entering');
    setIntroRunId((n) => n + 1);
    updateUrl('showcase', 'main-assistant');
  }, [activeView, updateUrl]);

  const handleJumpToRole = useCallback(
    (roleId: AgentId): void => {
      if (activeView !== 'showcase') {
        scrollAnchorRef.current = 'hero';
        setActiveView('showcase');
      } else {
        heroRef.current?.scrollIntoView({
          behavior: prefersReducedMotion() ? 'auto' : 'smooth',
          block: 'start',
        });
      }
      handleSelectRole(roleId);
    },
    [activeView, handleSelectRole]
  );

  const handleTrySplitInHero = useCallback((): void => {
    if (trySplitTimerRef.current !== null) {
      window.clearTimeout(trySplitTimerRef.current);
      trySplitTimerRef.current = null;
    }
    heroRef.current?.scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      block: 'start',
    });
    setUserDismissedChorus(true);
    setIntroPhase('interactive');
    trySplitTimerRef.current = window.setTimeout(() => {
      handleButtonSplit();
    }, prefersReducedMotion() ? 60 : 520);
  }, [handleButtonSplit]);

  // Keyboard shortcuts in Showcase: 1-7 switch roles, m merges all sub-agents.
  useEffect(() => {
    if (activeView !== 'showcase') {
      return;
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      const targetEl = event.target as HTMLElement | null;
      if (
        targetEl &&
        (targetEl.tagName === 'INPUT' ||
          targetEl.tagName === 'TEXTAREA' ||
          targetEl.tagName === 'SELECT')
      ) {
        return;
      }
      if (event.key.toLowerCase() === 'm') {
        handleMergeAll();
        return;
      }
      const index = Number(event.key) - 1;
      if (Number.isInteger(index) && index >= 0 && index < AGENT_REGISTRY.length) {
        const target = AGENT_REGISTRY[index];
        if (target) {
          handleSelectRole(target.id);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [activeView, handleSelectRole, handleMergeAll]);

  const activeSubCount = subAgents.filter((s) => !s.merging).length;
  const showCompanions =
    introPhase !== 'interactive' &&
    activeRole === 'main-assistant' &&
    subAgents.length === 0 &&
    !userDismissedChorus;

  return (
    <div className="page-shell" style={getThemeCssVars(activeTheme)}>
      <a
        href="#workspace"
        className="skip-link"
        onClick={(event) => {
          event.preventDefault();
          handleNavigateView('workspace');
        }}
      >
        Skip to workspace
      </a>

      <SiteHeader
        activeView={activeView}
        theme={activeTheme}
        onNavigateView={handleNavigateView}
        onReplayIntro={handleReplayIntro}
      />

      {activeView === 'showcase' ? (
        <>
          <main>
            <section
              id="hero"
              ref={heroRef}
              className="hero-section"
              style={getThemeCssVars(heroTheme)}
            >
              {themeWipe ? (
                <div
                  key={themeWipe.key}
                  className="theme-wipe-overlay"
                  style={{ backgroundColor: themeWipe.color }}
                  aria-hidden="true"
                />
              ) : null}

              <div className="hero-copy">
                <h1 className="hero-heading">What do you want your agent to be?</h1>
                <p className="hero-subtitle">
                  One crystal jelly assistant that morphs, splits into a team, and melts back together.
                </p>
              </div>

              <JellyScene
                activeRole={activeRole}
                theme={heroTheme}
                burstEvent={burstEvent}
                splitRecoilEvent={splitRecoilEvent}
                subAgents={subAgents}
                selectedId={selectedId}
                isMergeHovering={isMergeHovering}
                absorbToken={absorbToken}
                frameloop={isHeroInView ? 'always' : 'never'}
                introPhase={introPhase}
                introRunId={introRunId}
                showCompanions={showCompanions}
                canSplit={activeSubCount < MAX_SUB_AGENTS}
                onPromoteRole={handleSelectRole}
                onViewportModeChange={setIsPortrait}
                onSelectInstance={setSelectedId}
                onPullSplit={handlePullSplit}
                onSubDragMove={handleSubDragMove}
                onSubDragEnd={handleSubDragEnd}
                onMergeComplete={handleMergeComplete}
              />

              <PlaygroundControls
                activeRole={activeRole}
                subAgentCount={activeSubCount}
                isMergeHovering={isMergeHovering}
                onSelectRole={handleSelectRole}
                onSplit={handleButtonSplit}
                onMerge={handleMergeAll}
              />
            </section>

            <AgentCarouselSection
              onOpenInWorkspace={handleOpenWorkspaceWithRole}
              onTryInHero={handleJumpToRole}
            />

            <DayTimelineSection />

            <SplitStorySection
              onOpenWorkspace={() => handleNavigateView('workspace')}
              onTrySplitInHero={handleTrySplitInHero}
            />
          </main>

          <SiteFooter
            theme={activeTheme}
            onJumpToRole={handleJumpToRole}
            onOpenWorkspace={() => handleNavigateView('workspace')}
          />
        </>
      ) : (
        <main className="workspace-page-main">
          <WorkspaceSection
            initialAgentId={workspaceAgentId}
            standalonePage
            onSelectedAgentChange={setWorkspaceAgentId}
            onBackToShowcase={() => handleNavigateView('showcase', 'hero')}
          />
        </main>
      )}
    </div>
  );
}

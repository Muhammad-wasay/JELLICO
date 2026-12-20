import { useCallback, useEffect, useRef, useState } from 'react';
import { AGENT_REGISTRY, getAgentById, type AgentId } from './agents/agentRegistry';
import { prefersReducedMotion } from './animations/jellyMotion';
import { JellyScene } from './components/JellyScene';
import { PlaygroundControls } from './ui/PlaygroundControls';
import { SiteHeader } from './ui/SiteHeader';
import { StorySection } from './ui/StorySection';
import { WorkspaceSection } from './ui/WorkspaceSection';
import { SiteFooter } from './ui/SiteFooter';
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

function getInitialIntroPhase(): IntroPhase {
  if (readInitialRole() !== 'main-assistant' || prefersReducedMotion()) {
    return 'interactive';
  }
  return 'entering';
}

export function App() {
  const [activeRole, setActiveRole] = useState<AgentId>(() => readInitialRole());
  const [subAgents, setSubAgents] = useState<ReadonlyArray<SubAgentInstance>>([]);
  const [selectedId, setSelectedId] = useState<string | null>('primary');
  const [isMergeHovering, setIsMergeHovering] = useState<boolean>(false);
  const [absorbToken, setAbsorbToken] = useState<number>(0);
  const [isPortrait, setIsPortrait] = useState<boolean>(false);
  const [introPhase, setIntroPhase] = useState<IntroPhase>(() => getInitialIntroPhase());
  const [introRunId, setIntroRunId] = useState<number>(0);
  const [userDismissedChorus, setUserDismissedChorus] = useState<boolean>(
    () => readInitialRole() !== 'main-assistant'
  );
  const [isHeroInView, setIsHeroInView] = useState<boolean>(true);

  const heroRef = useRef<HTMLElement>(null);
  const nextIdRef = useRef<number>(1);
  const isPortraitRef = useRef<boolean>(false);
  const introTimerRef = useRef<number | null>(null);
  const trySplitTimerRef = useRef<number | null>(null);
  isPortraitRef.current = isPortrait;

  // Pause Hero WebGL canvas while scrolled past it for smooth iGPU performance.
  useEffect(() => {
    const node = heroRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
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
  }, []);

  // Advance calm floating intro from 'entering' into the supporting 'chorus'.
  useEffect(() => {
    if (introPhase !== 'entering') {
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
  }, [introPhase, introRunId]);

  useEffect(() => {
    return () => {
      if (trySplitTimerRef.current !== null) {
        window.clearTimeout(trySplitTimerRef.current);
      }
    };
  }, []);

  // Sync URL query param cleanly without reloading.
  const handleSelectRole = useCallback((nextRole: AgentId): void => {
    setActiveRole(nextRole);
    setUserDismissedChorus(nextRole !== 'main-assistant');
    if (nextRole !== 'main-assistant') {
      setIntroPhase('interactive');
    }

    // Critical Shape-Lock: keep any active sub-agents synced with the selected role geometry.
    setSubAgents((prev) =>
      prev.map((sub) => (sub.merging ? sub : { ...sub, roleId: nextRole }))
    );

    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('agent', nextRole);
      window.history.replaceState({}, '', url.toString());
    }
  }, []);

  const handlePullSplit = useCallback(
    (spawnWorldPos: readonly [number, number, number]): void => {
      setUserDismissedChorus(true);
      setIntroPhase('interactive');
      const instanceId = `sub-${nextIdRef.current}`;
      nextIdRef.current += 1;

      setSubAgents((prev) => {
        const activeSubs = prev.filter((s) => !s.merging);
        if (activeSubs.length >= MAX_SUB_AGENTS) {
          return prev;
        }
        // Pick the open symmetric slot farthest from existing sub-agents.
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
          // Critical Shape-Lock: spawned sub-agent ALWAYS inherits activeRole.
          roleId: activeRole,
          homePos: bestSlot,
          spawnFrom: spawnWorldPos,
          scale: getSubAgentScale(isPortraitRef.current),
          phaseOffset: ((activeSubs.length * 0.23) % 0.85) + 0.1,
          merging: false,
        };
        setSelectedId(instanceId);
        return [...prev, next];
      });
    },
    [activeRole]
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
    heroRef.current?.scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      block: 'start',
    });
    setIsMergeHovering(false);
    setSubAgents([]);
    setActiveRole('main-assistant');
    setSelectedId('primary');
    setUserDismissedChorus(false);
    setIntroPhase(prefersReducedMotion() ? 'interactive' : 'entering');
    setIntroRunId((n) => n + 1);

    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('agent', 'main-assistant');
      window.history.replaceState({}, '', url.toString());
    }
  }, []);

  const handleJumpToRole = useCallback(
    (roleId: AgentId): void => {
      heroRef.current?.scrollIntoView({
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        block: 'start',
      });
      handleSelectRole(roleId);
    },
    [handleSelectRole]
  );

  const handleTryInPlayground = useCallback(
    (roleId?: AgentId): void => {
      if (trySplitTimerRef.current !== null) {
        window.clearTimeout(trySplitTimerRef.current);
        trySplitTimerRef.current = null;
      }
      heroRef.current?.scrollIntoView({
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        block: 'start',
      });
      if (roleId) {
        handleSelectRole(roleId);
      } else {
        setUserDismissedChorus(true);
        setIntroPhase('interactive');
      }
      trySplitTimerRef.current = window.setTimeout(() => {
        setSubAgents((prev) => {
          if (prev.length > 0) {
            return prev;
          }
          const targetRole = roleId ?? activeRole;
          const primaryPos = getPrimaryHomePosition(true, isPortraitRef.current);
          const slots = computeSubAgentSlots(1, isPortraitRef.current);
          const slot = slots[0] ?? [2.05, 0.08, 0.16];
          const instanceId = `sub-${nextIdRef.current}`;
          nextIdRef.current += 1;
          setSelectedId(instanceId);
          return [
            {
              instanceId,
              roleId: targetRole,
              homePos: slot,
              spawnFrom: [primaryPos[0], primaryPos[1] + 0.1, primaryPos[2]],
              scale: getSubAgentScale(isPortraitRef.current),
              phaseOffset: 0.15,
              merging: false,
            },
          ];
        });
      }, prefersReducedMotion() ? 60 : 520);
    },
    [activeRole, handleSelectRole]
  );

  // Keyboard shortcuts: 1-7 switch roles, m merges all sub-agents.
  useEffect(() => {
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
  }, [handleSelectRole, handleMergeAll]);

  const activeSubCount = subAgents.filter((s) => !s.merging).length;
  const showCompanions =
    introPhase !== 'interactive' &&
    activeRole === 'main-assistant' &&
    subAgents.length === 0 &&
    !userDismissedChorus;

  return (
    <div className="page-shell">
      <a href="#workspace" className="skip-link">
        Skip to workspace
      </a>
      <SiteHeader onReplayIntro={handleReplayIntro} />

      <main>
        <section id="hero" ref={heroRef} className="hero-section">
          <div className="hero-copy">
            <h1 className="hero-heading">He changes with your day.</h1>
            <p className="hero-subtitle">
              One jelly assistant that shifts roles, splits into a team, and merges back.
            </p>
          </div>

          <JellyScene
            activeRole={activeRole}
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

        <StorySection onTryInPlayground={handleTryInPlayground} />
        <WorkspaceSection />
      </main>

      <SiteFooter onJumpToRole={handleJumpToRole} />
    </div>
  );
}

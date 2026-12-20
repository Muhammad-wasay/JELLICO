import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { prefersReducedMotion } from '../animations/jellyMotion';
import { StoryScene } from '../components/StoryScene';
import { getThemeCssVars, SPLIT_STUDIO_THEME } from '../theme/agentThemes';

gsap.registerPlugin(ScrollTrigger);

export interface SplitStorySectionProps {
  readonly onOpenWorkspace: () => void;
  readonly onTrySplitInHero: () => void;
}

interface SplitBeat {
  readonly index: number;
  readonly label: string;
  readonly title: string;
  readonly description: string;
  readonly bubbleText: string;
}

const SPLIT_BEATS: ReadonlyArray<SplitBeat> = [
  {
    index: 0,
    label: '01',
    title: 'Give him the whole job.',
    description:
      'Start with one floating assistant instead of splitting your brief across five tabs.',
    bubbleText: 'One brief in',
  },
  {
    index: 1,
    label: '02',
    title: 'He splits into a team.',
    description:
      'Research, Coding, Design, and Writing bubble apart cleanly and handle their own thread in parallel.',
    bubbleText: '4 specialists active',
  },
  {
    index: 2,
    label: '03',
    title: 'They melt back into one.',
    description:
      'When every specialist finishes, the pieces fold seamlessly back into one crisp result.',
    bubbleText: 'Done!',
  },
];

/**
 * Full-bleed ice-blue floating sky band matching Jellico reference:
 * "Too big for one? He splits."
 */
export function SplitStorySection({
  onOpenWorkspace,
  onTrySplitInHero,
}: SplitStorySectionProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const [activeBeat, setActiveBeat] = useState<number>(1);
  const [hasEnteredView, setHasEnteredView] = useState<boolean>(false);
  const [isInView, setIsInView] = useState<boolean>(false);

  useEffect(() => {
    const node = sectionRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setHasEnteredView(true);
      setIsInView(true);
      return;
    }

    const mountObserver = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setHasEnteredView(true);
          mountObserver.disconnect();
        }
      },
      { rootMargin: '0px', threshold: 0.01 }
    );
    mountObserver.observe(node);

    const frameObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setIsInView(entry.isIntersecting);
        }
      },
      { rootMargin: '0px', threshold: 0.05 }
    );
    frameObserver.observe(node);

    return () => {
      mountObserver.disconnect();
      frameObserver.disconnect();
    };
  }, []);

  useEffect(() => {
    const node = sectionRef.current;
    if (!node || prefersReducedMotion()) {
      return;
    }
    const trigger = ScrollTrigger.create({
      trigger: node,
      start: 'top 62%',
      end: 'bottom 38%',
      onUpdate: (self) => {
        const idx = Math.min(SPLIT_BEATS.length - 1, Math.floor(self.progress * SPLIT_BEATS.length));
        setActiveBeat(idx);
      },
    });
    return () => {
      trigger.kill();
    };
  }, []);

  const currentBeat = SPLIT_BEATS[activeBeat] ?? SPLIT_BEATS[0];

  return (
    <section
      id="how-he-splits"
      ref={sectionRef}
      className="split-story-section"
      style={getThemeCssVars(SPLIT_STUDIO_THEME)}
      aria-labelledby="split-heading"
    >
      <div className="band-header">
        <h2 id="split-heading" className="band-heading">
          Too big for one? He splits.
        </h2>
        <p className="band-subtitle">
          Big briefs fan out into translucent specialists floating in sync, then melt back into one reply.
        </p>
      </div>

      <div className="split-stage-wrap">
        <div className={`split-speech-bubble${activeBeat === 2 ? ' is-done' : ''}`} aria-live="polite">
          {currentBeat?.bubbleText ?? 'Teamwork'}
        </div>

        <div className="split-canvas-frame">
          {hasEnteredView ? (
            <StoryScene activeStep={activeBeat} isInView={isInView} />
          ) : (
            <div className="canvas-placeholder" aria-hidden="true">
              Loading split stage...
            </div>
          )}
        </div>
      </div>

      <div className="split-beats-row" role="tablist" aria-label="Split workflow stages">
        {SPLIT_BEATS.map((beat) => {
          const isActive = beat.index === activeBeat;
          return (
            <button
              key={beat.label}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`split-beat-card${isActive ? ' is-active' : ''}`}
              onClick={() => setActiveBeat(beat.index)}
            >
              <span className="split-beat-num">{beat.label}</span>
              <span className="split-beat-title">{beat.title}</span>
              <span className="split-beat-desc">{beat.description}</span>
            </button>
          );
        })}
      </div>

      <div className="split-cta-row">
        <button
          type="button"
          className="band-pill-btn band-pill-btn-ghost"
          onClick={onTrySplitInHero}
        >
          Try splitting in Hero
        </button>
        <button
          type="button"
          className="band-pill-btn"
          onClick={onOpenWorkspace}
        >
          Open live AI Workspace
        </button>
      </div>
    </section>
  );
}

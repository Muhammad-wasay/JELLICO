import { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { STORY_STEPS } from '../state/playgroundState';
import type { AgentId } from '../agents/agentRegistry';
import { StoryScene } from '../components/StoryScene';

gsap.registerPlugin(ScrollTrigger);

export interface StorySectionProps {
  readonly onTryInPlayground: (roleId?: AgentId) => void;
}

/**
 * Five-beat scroll-linked storytelling timeline showing how one Jellico
 * assistant shifts roles, splits into parallel helpers, and merges back.
 */
export function StorySection({ onTryInPlayground }: StorySectionProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const stepRefs = useRef<Array<HTMLLIElement | null>>([]);
  const [activeStep, setActiveStep] = useState<number>(0);
  const [isInView, setIsInView] = useState<boolean>(false);
  const [hasEnteredView, setHasEnteredView] = useState<boolean>(false);

  // Lazy-mount the Story WebGL canvas near viewport, and pause off-screen frames.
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

  // Scroll-linked step progression cleaned up cleanly via gsap.context().
  useEffect(() => {
    const node = sectionRef.current;
    if (!node) {
      return;
    }

    const ctx = gsap.context(() => {
      const items = gsap.utils.toArray<HTMLElement>('[data-story-step]', node);
      items.forEach((item, index) => {
        ScrollTrigger.create({
          trigger: item,
          start: 'top 56%',
          end: 'bottom 44%',
          onEnter: () => setActiveStep(index),
          onEnterBack: () => setActiveStep(index),
        });
      });
    }, node);

    return () => {
      ctx.revert();
    };
  }, []);

  const jumpToStep = useCallback((nextIndex: number, scrollIntoView = false): void => {
    const clamped = Math.max(0, Math.min(STORY_STEPS.length - 1, nextIndex));
    setActiveStep(clamped);
    if (scrollIntoView) {
      const target = stepRefs.current[clamped];
      target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, []);

  const currentStory = STORY_STEPS[activeStep] ?? STORY_STEPS[0];

  return (
    <section
      id="story"
      ref={sectionRef}
      className="story-section"
      aria-labelledby="story-heading"
    >
      <div className="story-container">
        <div className="story-header">
          <h2 id="story-heading" className="story-heading">
            Too big for one? He splits.
          </h2>
          <p className="story-subtitle">
            One assistant adapts into specialized agents, splits into parallel helpers as work
            scales, and folds everything back into one clear outcome.
          </p>
        </div>

        <div className="story-grid">
          <div className="story-steps-column">
            <ol className="story-steps">
              {STORY_STEPS.map((step, index) => {
                const isActive = index === activeStep;
                return (
                  <li
                    key={step.stepNumber}
                    ref={(el) => {
                      stepRefs.current[index] = el;
                    }}
                    data-story-step={index}
                    className={`story-step-item${isActive ? ' is-active' : ''}`}
                  >
                    <button
                      type="button"
                      className="story-step-trigger"
                      aria-current={isActive ? 'step' : undefined}
                      onClick={() => jumpToStep(index, false)}
                    >
                      <span className="story-step-number">{step.stepNumber}</span>
                      <span className="story-step-body">
                        <span className="story-step-title">{step.title}</span>
                        <span className="story-step-desc">{step.description}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>

            <div className="story-cta-wrap">
              <button
                type="button"
                className="story-cta-btn"
                onClick={() => onTryInPlayground('research')}
              >
                Try splitting him in the playground
              </button>
              <a href="#workspace" className="story-secondary-link">
                Open task workspace
              </a>
            </div>
          </div>

          <div className="story-stage-column">
            <div className="story-stage-sticky">
              <div className="story-canvas-frame">
                {hasEnteredView ? (
                  <StoryScene activeStep={activeStep} isInView={isInView} />
                ) : (
                  <div className="canvas-placeholder" aria-hidden="true">
                    Loading 3D story stage...
                  </div>
                )}
                <div className="story-stage-caption" aria-live="polite">
                  {currentStory?.stageLabel}
                </div>
              </div>

              <div className="story-stepper" role="group" aria-label="Story step controls">
                <button
                  type="button"
                  className="stepper-nav-btn"
                  disabled={activeStep === 0}
                  onClick={() => jumpToStep(activeStep - 1, true)}
                >
                  Previous
                </button>

                <div className="stepper-numbers">
                  {STORY_STEPS.map((step, index) => {
                    const isActive = index === activeStep;
                    return (
                      <button
                        key={step.stepNumber}
                        type="button"
                        className={`stepper-dot${isActive ? ' is-active' : ''}`}
                        aria-label={`Step ${step.stepNumber}: ${step.title}`}
                        aria-pressed={isActive}
                        onClick={() => jumpToStep(index, true)}
                      >
                        {step.stepNumber}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  className="stepper-nav-btn"
                  disabled={activeStep === STORY_STEPS.length - 1}
                  onClick={() => jumpToStep(activeStep + 1, true)}
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

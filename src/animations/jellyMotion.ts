import gsap from 'gsap';

// Guard hidden-tab spikes while keeping morph/split/merge timings crisp on slower iGPUs.
gsap.ticker.lagSmoothing(1000, 100);

export interface JellyMotionState {
  lift: number;
  squashY: number;
  tiltZ: number;
  tiltX: number;
  spinZ: number;
  pokeOffsetY: number;
  dragX: number;
  dragY: number;
  dragRotY: number;
  dragRotX: number;
  dragStretch: number;
  hoverLift: number;
  hoverScale: number;
  morphScaleX: number;
  morphScaleY: number;
  morphScaleZ: number;
  morphRotY: number;
  pullRatio: number;
  mergePulse: number;
  velX: number;
  velY: number;
  introOffsetY: number;
  introScale: number;
}

export interface AgentAnimationConfig {
  readonly floatAmp: number;
  readonly floatDuration: number;
  readonly squashMin: number;
  readonly squashMax: number;
  readonly wobbleZ: number;
  readonly wobbleX: number;
  readonly phaseOffset: number;
  readonly spinOscillation?: number;
  readonly speedScale?: number;
}

export interface EyeBlinkState {
  scaleY: number;
}

export const DEFAULT_ANIMATION_CONFIG: AgentAnimationConfig = {
  floatAmp: 0.055,
  floatDuration: 1.4,
  squashMin: 0.984,
  squashMax: 1.02,
  wobbleZ: 0.012,
  wobbleX: 0.008,
  phaseOffset: 0,
};

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function createInitialJellyMotionState(): JellyMotionState {
  return {
    lift: 0,
    squashY: 1,
    tiltZ: 0,
    tiltX: 0,
    spinZ: 0,
    pokeOffsetY: 0,
    dragX: 0,
    dragY: 0,
    dragRotY: 0,
    dragRotX: 0,
    dragStretch: 0,
    hoverLift: 0,
    hoverScale: 1,
    morphScaleX: 1,
    morphScaleY: 1,
    morphScaleZ: 1,
    morphRotY: 0,
    pullRatio: 0,
    mergePulse: 0,
    velX: 0,
    velY: 0,
    introOffsetY: 0,
    introScale: 1,
  };
}

/**
 * Calm floating entrance for hero and supporting intro companion jellies.
 */
export function animateIntroEntrance(
  state: JellyMotionState,
  options?: { delay?: number; fromY?: number; duration?: number }
): gsap.core.Tween | null {
  gsap.killTweensOf(state, 'introOffsetY,introScale');

  if (prefersReducedMotion()) {
    state.introOffsetY = 0;
    state.introScale = 1;
    return null;
  }

  state.introOffsetY = options?.fromY ?? -0.45;
  state.introScale = 0.01;

  return gsap.to(state, {
    introOffsetY: 0,
    introScale: 1,
    duration: options?.duration ?? 0.92,
    delay: options?.delay ?? 0,
    ease: 'elastic.out(0.85, 0.58)',
  });
}

/**
 * Smooth downward scale-out when intro companions give way to a focused hero swap or split.
 */
export function animateCompanionExit(
  state: JellyMotionState,
  toOffsetY: number,
  onComplete?: () => void
): gsap.core.Tween | null {
  gsap.killTweensOf(state, 'introOffsetY,introScale');

  if (prefersReducedMotion()) {
    state.introScale = 0;
    onComplete?.();
    return null;
  }

  return gsap.to(state, {
    introOffsetY: toOffsetY,
    introScale: 0.001,
    duration: 0.36,
    ease: 'power2.in',
    onComplete,
  });
}

/**
 * Controlled per-agent idle floating, breathing squash-and-stretch, and gentle wobble.
 */
export function createIdleJellyTimeline(
  state: JellyMotionState,
  config: AgentAnimationConfig = DEFAULT_ANIMATION_CONFIG
): gsap.core.Timeline {
  const reduced = prefersReducedMotion();
  const tl = gsap.timeline({ repeat: -1 });

  if (reduced) {
    tl.to(state, {
      squashY: 1.006,
      lift: 0.006,
      duration: 2.8,
      ease: 'sine.inOut',
    }).to(state, {
      squashY: 0.996,
      lift: 0,
      duration: 2.8,
      ease: 'sine.inOut',
    });
    return tl;
  }

  const spinAmp = config.spinOscillation ?? 0;
  const stepDuration = config.floatDuration / Math.max(0.25, config.speedScale ?? 1);

  tl.to(state, {
    squashY: config.squashMin,
    lift: 0,
    tiltZ: config.wobbleZ,
    tiltX: config.wobbleX,
    spinZ: spinAmp,
    duration: stepDuration * 0.78,
    ease: 'sine.inOut',
  })
    .to(state, {
      squashY: config.squashMax,
      lift: config.floatAmp,
      tiltZ: -config.wobbleZ * 0.9,
      tiltX: -config.wobbleX,
      spinZ: -spinAmp,
      duration: stepDuration,
      ease: 'sine.inOut',
    })
    .to(state, {
      squashY: (config.squashMin + 1) * 0.5,
      lift: config.floatAmp * 0.34,
      tiltZ: config.wobbleZ * 0.5,
      tiltX: config.wobbleX * 0.5,
      spinZ: spinAmp * 0.45,
      duration: stepDuration * 0.75,
      ease: 'sine.inOut',
    })
    .to(state, {
      squashY: 1.0,
      lift: 0,
      tiltZ: 0,
      tiltX: 0,
      spinZ: 0,
      duration: stepDuration * 0.72,
      ease: 'sine.inOut',
    });

  if (config.phaseOffset > 0) {
    tl.progress(config.phaseOffset % 1);
  }

  return tl;
}

/**
 * Subtle tactile lift and bloom on pointer hover.
 */
export function animateHoverState(state: JellyMotionState, hovered: boolean): void {
  if (prefersReducedMotion()) {
    state.hoverLift = hovered ? 0.02 : 0;
    state.hoverScale = hovered ? 1.015 : 1;
    return;
  }
  gsap.to(state, {
    hoverLift: hovered ? 0.055 : 0,
    hoverScale: hovered ? 1.035 : 1,
    duration: 0.26,
    ease: 'power2.out',
    overwrite: 'auto',
  });
}

/**
 * Controlled elastic tap/poke wobble without excessive bouncing.
 */
export function triggerJellySquish(state: JellyMotionState): void {
  if (prefersReducedMotion()) {
    return;
  }

  gsap.killTweensOf(state, 'pokeOffsetY');
  gsap.fromTo(
    state,
    { pokeOffsetY: -0.11 },
    {
      pokeOffsetY: 0,
      duration: 0.62,
      ease: 'elastic.out(0.95, 0.46)',
      overwrite: false,
    }
  );
}

/**
 * Smooth controlled spring-back after releasing a drag.
 */
export function releaseJellyDrag(state: JellyMotionState): void {
  if (prefersReducedMotion()) {
    state.dragX = 0;
    state.dragY = 0;
    state.dragRotY = 0;
    state.dragRotX = 0;
    state.dragStretch = 0;
    state.pullRatio = 0;
    state.velX = 0;
    state.velY = 0;
    return;
  }

  gsap.to(state, {
    dragX: 0,
    dragY: 0,
    dragRotY: 0,
    dragRotX: 0,
    dragStretch: 0,
    pullRatio: 0,
    velX: 0,
    velY: 0,
    duration: 0.68,
    ease: 'elastic.out(0.95, 0.46)',
    overwrite: 'auto',
  });
}

/**
 * Smooth elastic role-morph transition: squishes outgoing role, invokes swap callback
 * at midpoint (0ms geometry switch from cache), then blooms incoming role cleanly.
 */
export function animateMorphTransition(
  state: JellyMotionState,
  onSwapGeometry: () => void
): gsap.core.Timeline {
  gsap.killTweensOf(state, 'morphScaleX,morphScaleY,morphScaleZ,morphRotY');

  if (prefersReducedMotion()) {
    onSwapGeometry();
    state.morphScaleX = 1;
    state.morphScaleY = 1;
    state.morphScaleZ = 1;
    state.morphRotY = 0;
    return gsap.timeline();
  }

  const tl = gsap.timeline();
  tl.to(state, {
    morphScaleX: 1.12,
    morphScaleY: 0.72,
    morphScaleZ: 1.12,
    morphRotY: 0.16,
    duration: 0.1,
    ease: 'power2.out',
  })
    .to(state, {
      morphScaleX: 0.52,
      morphScaleY: 0.44,
      morphScaleZ: 0.52,
      morphRotY: 0.38,
      duration: 0.12,
      ease: 'power2.in',
      onComplete: () => {
        state.morphRotY = -0.35;
        onSwapGeometry();
      },
    })
    .to(state, {
      morphScaleX: 1,
      morphScaleY: 1,
      morphScaleZ: 1,
      morphRotY: 0,
      duration: 0.56,
      ease: 'elastic.out(0.95, 0.48)',
    });

  return tl;
}

/**
 * Organic bubble-pop separation arc when a sub-agent spawns from a pull-to-split gesture.
 */
export function animateSubAgentSpawn(
  state: JellyMotionState,
  fromOffsetX: number,
  fromOffsetY: number
): void {
  if (prefersReducedMotion()) {
    state.dragX = 0;
    state.dragY = 0;
    state.morphScaleX = 1;
    state.morphScaleY = 1;
    state.morphScaleZ = 1;
    return;
  }

  gsap.killTweensOf(state, 'dragX,dragY,morphScaleX,morphScaleY,morphScaleZ');
  state.dragX = fromOffsetX;
  state.dragY = fromOffsetY;
  state.morphScaleX = 0.56;
  state.morphScaleY = 1.38;
  state.morphScaleZ = 0.56;

  // Curved buoyant pop-up arc before settling into the flanking slot.
  const arcPeakX = fromOffsetX * 0.42;
  const arcPeakY = fromOffsetY * 0.25 + 0.36;

  const arcTl = gsap.timeline();
  arcTl
    .to(state, {
      dragX: arcPeakX,
      dragY: arcPeakY,
      duration: 0.24,
      ease: 'power2.out',
    })
    .to(state, {
      dragX: 0,
      dragY: 0,
      duration: 0.52,
      ease: 'elastic.out(0.88, 0.48)',
    });

  const shapeTl = gsap.timeline();
  shapeTl
    .to(state, {
      morphScaleX: 1.18,
      morphScaleY: 0.86,
      morphScaleZ: 1.18,
      duration: 0.19,
      ease: 'power2.out',
    })
    .to(state, {
      morphScaleX: 1,
      morphScaleY: 1,
      morphScaleZ: 1,
      duration: 0.58,
      ease: 'elastic.out(0.95, 0.44)',
    });
}

/**
 * Elastic recoil kick on the primary character when a sub-agent pinches off like a bubble.
 */
export function triggerSplitRecoil(
  state: JellyMotionState,
  dirX: number,
  dirY: number
): void {
  if (prefersReducedMotion()) {
    return;
  }

  const mag = Math.hypot(dirX, dirY) || 1;
  const nx = dirX / mag;
  const ny = dirY / mag;

  gsap.killTweensOf(state, 'dragX,dragY,mergePulse,tiltZ');

  gsap.fromTo(
    state,
    {
      dragX: -nx * 0.18,
      dragY: -ny * 0.11,
      tiltZ: nx * 0.14,
      mergePulse: 0.11,
    },
    {
      dragX: 0,
      dragY: 0,
      tiltZ: 0,
      mergePulse: 0,
      duration: 0.66,
      ease: 'elastic.out(0.92, 0.42)',
      overwrite: 'auto',
    }
  );
}

/**
 * Curved liquid melt-back pull into the main character before removing a merged sub-agent.
 */
export function animateSubAgentMerge(
  state: JellyMotionState,
  targetDeltaX: number,
  targetDeltaY: number,
  onComplete: () => void
): void {
  gsap.killTweensOf(state, 'dragX,dragY,morphScaleX,morphScaleY,morphScaleZ,hoverLift,hoverScale');

  if (prefersReducedMotion()) {
    onComplete();
    return;
  }

  const arcX = targetDeltaX * 0.46;
  const arcY = targetDeltaY * 0.35 + 0.34;

  const tl = gsap.timeline({ onComplete });
  tl.to(state, {
    dragX: arcX,
    dragY: arcY,
    morphScaleX: 0.86,
    morphScaleY: 1.26,
    morphScaleZ: 0.86,
    duration: 0.18,
    ease: 'power2.out',
  }).to(state, {
    dragX: targetDeltaX,
    dragY: targetDeltaY,
    morphScaleX: 0.34,
    morphScaleY: 0.32,
    morphScaleZ: 0.34,
    duration: 0.24,
    ease: 'power2.in',
  });
}

/**
 * Welcoming liquid absorption pulse on the primary character when merging sub-agents back in.
 */
export function triggerMergeAbsorb(state: JellyMotionState): void {
  if (prefersReducedMotion()) {
    return;
  }
  gsap.killTweensOf(state, 'mergePulse');
  gsap.fromTo(
    state,
    { mergePulse: 0.17 },
    {
      mergePulse: 0,
      duration: 0.62,
      ease: 'elastic.out(0.88, 0.4)',
      overwrite: false,
    }
  );
}

/**
 * Brief subtle damped tilt wobble indicating a simulated task failure.
 */
export function triggerErrorWobble(state: JellyMotionState): void {
  if (prefersReducedMotion()) {
    return;
  }
  gsap.killTweensOf(state, 'tiltZ');
  const tl = gsap.timeline();
  tl.to(state, { tiltZ: 0.13, duration: 0.08, ease: 'power2.out' })
    .to(state, { tiltZ: -0.11, duration: 0.1, ease: 'power2.inOut' })
    .to(state, { tiltZ: 0.06, duration: 0.1, ease: 'power2.inOut' })
    .to(state, { tiltZ: 0, duration: 0.2, ease: 'power2.out' });
}

/**
 * Natural randomized blink cadence with occasional double-blinks.
 */
export function startEyeBlinkLoop(blinkState: EyeBlinkState): () => void {
  if (prefersReducedMotion()) {
    blinkState.scaleY = 1;
    return () => {};
  }

  let disposed = false;
  let pendingCall: gsap.core.Tween | null = null;
  let blinkTimeline: gsap.core.Timeline | null = null;

  const scheduleNext = (): void => {
    if (disposed) {
      return;
    }
    const waitSeconds = 2.8 + Math.random() * 2.8;
    pendingCall = gsap.delayedCall(waitSeconds, () => {
      if (disposed) {
        return;
      }
      const doubleBlink = Math.random() < 0.24;
      blinkTimeline = gsap.timeline({ onComplete: scheduleNext });

      blinkTimeline
        .to(blinkState, { scaleY: 0.08, duration: 0.07, ease: 'power2.in' })
        .to(blinkState, { scaleY: 1.0, duration: 0.11, ease: 'power2.out' });

      if (doubleBlink) {
        blinkTimeline
          .to(blinkState, { scaleY: 0.08, duration: 0.065, ease: 'power2.in' }, '+=0.08')
          .to(blinkState, { scaleY: 1.0, duration: 0.11, ease: 'power2.out' });
      }
    });
  };

  scheduleNext();

  return () => {
    disposed = true;
    pendingCall?.kill();
    blinkTimeline?.kill();
  };
}

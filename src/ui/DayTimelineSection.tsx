import { useEffect, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import * as THREE from 'three';
import { getAgentById, type AgentId } from '../agents/agentRegistry';
import { useAgentGeometryCache } from '../agents/useAgentGeometryCache';
import {
  animateMorphTransition,
  createIdleJellyTimeline,
  createInitialJellyMotionState,
  prefersReducedMotion,
  type JellyMotionState,
} from '../animations/jellyMotion';
import { AmbientJellyDroplets } from '../components/JellyBubbleEffects';
import { JellyCharacter } from '../components/JellyCharacter';
import { JellyEyes } from '../components/JellyEyes';
import { StudioEnvironment } from '../components/StudioEnvironment';
import {
  DAY_TIMELINE_SLOTS,
  getThemeCssVars,
  type DayTimelineSlot,
} from '../theme/agentThemes';

gsap.registerPlugin(ScrollTrigger);

function DayCameraRig({ compact }: { readonly compact: boolean }) {
  const { camera, size } = useThree();

  useEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) {
      return;
    }
    const aspect = size.width / Math.max(size.height, 1);
    const z = compact
      ? THREE.MathUtils.clamp(5.0 / Math.max(aspect, 0.45), 7.2, 9.8)
      : THREE.MathUtils.clamp(9.6 / Math.max(aspect, 1.1), 5.8, 7.0);
    camera.position.set(0, compact ? 1.32 : 1.28, z);
    camera.lookAt(0, 0.96, 0);
    camera.updateProjectionMatrix();
  }, [camera, size.width, size.height, compact]);

  return null;
}

function DaySceneContent({ slot }: { readonly slot: DayTimelineSlot }) {
  const { size } = useThree();
  const geometryCache = useAgentGeometryCache();
  const [renderedRoleId, setRenderedRoleId] = useState<AgentId>(slot.agentId);
  const motionStateRef = useRef<JellyMotionState>(createInitialJellyMotionState());
  const pendingRoleRef = useRef<AgentId>(slot.agentId);
  const isMorphingRef = useRef<boolean>(false);
  const swappedRef = useRef<boolean>(false);
  const morphTlRef = useRef<gsap.core.Timeline | null>(null);

  pendingRoleRef.current = slot.agentId;
  const compact = size.width < 680;
  const targetDef = getAgentById(slot.agentId) ?? getAgentById('main-assistant');
  const bundle = geometryCache[renderedRoleId];

  useEffect(() => {
    return () => {
      morphTlRef.current?.kill();
    };
  }, []);

  useEffect(() => {
    if (!targetDef) {
      return;
    }
    const tl = createIdleJellyTimeline(motionStateRef.current, targetDef.animation);
    return () => {
      tl.kill();
    };
  }, [targetDef]);

  useEffect(() => {
    if (slot.agentId === renderedRoleId) {
      return;
    }
    if (isMorphingRef.current && !swappedRef.current) {
      return;
    }
    morphTlRef.current?.kill();
    isMorphingRef.current = true;
    swappedRef.current = false;

    const tl = animateMorphTransition(motionStateRef.current, () => {
      swappedRef.current = true;
      setRenderedRoleId(pendingRoleRef.current);
    });
    tl.eventCallback('onComplete', () => {
      isMorphingRef.current = false;
      swappedRef.current = false;
      if (pendingRoleRef.current !== renderedRoleId) {
        setRenderedRoleId(pendingRoleRef.current);
      }
    });
    morphTlRef.current = tl;
  }, [slot.agentId, renderedRoleId]);

  if (!targetDef) {
    return null;
  }

  return (
    <>
      <DayCameraRig compact={compact} />
      <StudioEnvironment
        backgroundColor={slot.theme.bgHex}
        floatingAir
        showCenterShadow={false}
        showBackdropWordmark
        backdropText={slot.timeLabel}
        backdropColor="#fffdf8"
        backdropYOffset={compact ? 1.16 : 1.08}
        backdropWidthScale={compact ? 1.18 : 1.14}
        opaqueWordmark
        isPortrait={compact}
      />

      <AmbientJellyDroplets
        center={[0, 1.0, 0]}
        color={slot.theme.dropletHex}
        attenuationColor={slot.theme.dropletAttenuationHex}
        radius={compact ? 0.85 : 1.08}
      />

      <JellyCharacter
        name="day-timeline-hero"
        geometry={bundle.primaryGeometry}
        geometryCenter={bundle.center}
        preset={targetDef.preset}
        motionStateRef={motionStateRef}
        position={[0, 0.08, 0]}
        scale={compact ? 0.94 : 1.08}
        baseFloatY={targetDef.layout.baseFloatY}
        baseRotation={bundle.defaultRotation}
        secondaryMeshes={bundle.secondaryMeshes}
        accentMeshes={bundle.accentMeshes}
        useInnerCore={false}
        showFloorShadow={false}
        dragMode="tap"
      >
        <JellyEyes
          leftSurface={bundle.eyeLeftSurface}
          rightSurface={bundle.eyeRightSurface}
          eyeScale={bundle.eyeScale}
          embedDepth={bundle.eyeEmbedDepth}
          enableTracking
        />
      </JellyCharacter>
    </>
  );
}

/**
 * Full-bleed day-in-the-life timeline matching Jellico reference:
 * "He changes with your day." (9 am, 11 am, 2 pm, 6 pm).
 */
export function DayTimelineSection() {
  const sectionRef = useRef<HTMLElement>(null);
  const [activeSlotIdx, setActiveSlotIdx] = useState<number>(1);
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
      start: 'top 60%',
      end: 'bottom 40%',
      onUpdate: (self) => {
        const nextIdx = Math.min(
          DAY_TIMELINE_SLOTS.length - 1,
          Math.floor(self.progress * DAY_TIMELINE_SLOTS.length)
        );
        setActiveSlotIdx(nextIdx);
      },
    });
    return () => {
      trigger.kill();
    };
  }, []);

  const slot = DAY_TIMELINE_SLOTS[activeSlotIdx] ?? DAY_TIMELINE_SLOTS[0];
  if (!slot) {
    return null;
  }

  return (
    <section
      id="what-he-does"
      ref={sectionRef}
      className="day-section"
      style={getThemeCssVars(slot.theme)}
      aria-labelledby="day-heading"
    >
      <div className="band-header">
        <h2 id="day-heading" className="band-heading">
          He changes with your day.
        </h2>
        <p className="band-subtitle">
          Morning research, mid-day charts, afternoon code, evening copy. One fluid assistant.
        </p>
      </div>

      <div className="day-canvas-frame">
        {hasEnteredView ? (
          <Canvas
            className="day-canvas"
            frameloop={isInView ? 'always' : 'never'}
            dpr={[1, 2]}
            camera={{ position: [0, 1.28, 6.2], fov: 32, near: 0.1, far: 60 }}
            gl={{
              antialias: true,
              powerPreference: 'high-performance',
              toneMapping: THREE.NeutralToneMapping,
              toneMappingExposure: 1.0,
            }}
            onCreated={({ gl }) => {
              gl.transmissionResolutionScale = 0.8;
            }}
            role="img"
            aria-label={`Jellico at ${slot.timeLabel} acting as ${slot.agentId}`}
          >
            <DaySceneContent slot={slot} />
          </Canvas>
        ) : (
          <div className="canvas-placeholder" aria-hidden="true">
            Loading timeline stage...
          </div>
        )}
      </div>

      <div className="day-footer">
        <div className="day-speech-pill" aria-live="polite">
          <span className="day-speech-time">{slot.timeLabel}</span>
          <span className="day-speech-text">{slot.prompt}</span>
        </div>

        <p className="day-caption">{slot.caption}</p>

        <div className="day-slot-row" role="tablist" aria-label="Time of day">
          {DAY_TIMELINE_SLOTS.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={idx === activeSlotIdx}
              className={`day-slot-btn${idx === activeSlotIdx ? ' is-active' : ''}`}
              onClick={() => setActiveSlotIdx(idx)}
            >
              {item.timeLabel}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

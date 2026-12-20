import { useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import gsap from 'gsap';
import * as THREE from 'three';
import { AGENT_REGISTRY, type AgentId } from '../agents/agentRegistry';
import { useAgentGeometryCache, type AgentGeometryCache } from '../agents/useAgentGeometryCache';
import {
  createIdleJellyTimeline,
  createInitialJellyMotionState,
  prefersReducedMotion,
  type JellyMotionState,
} from '../animations/jellyMotion';
import { AmbientJellyDroplets } from '../components/JellyBubbleEffects';
import { JellyCharacter } from '../components/JellyCharacter';
import { JellyEyes } from '../components/JellyEyes';
import { StudioEnvironment } from '../components/StudioEnvironment';
import { getAgentTheme, getThemeCssVars } from '../theme/agentThemes';

export interface AgentCarouselSectionProps {
  readonly onOpenInWorkspace: (roleId: AgentId) => void;
  readonly onTryInHero: (roleId: AgentId) => void;
}

interface CarouselActorProps {
  readonly roleId: AgentId;
  readonly offset: number;
  readonly geometryCache: AgentGeometryCache;
  readonly compact: boolean;
  readonly onSelect: (roleId: AgentId) => void;
}

function getCircularOffset(index: number, activeIndex: number, total: number): number {
  let diff = index - activeIndex;
  const half = Math.floor(total / 2);
  if (diff > half) diff -= total;
  if (diff < -half) diff += total;
  return diff;
}

function CarouselActor({
  roleId,
  offset,
  geometryCache,
  compact,
  onSelect,
}: CarouselActorProps) {
  const groupRef = useRef<THREE.Group>(null);
  const motionStateRef = useRef<JellyMotionState>(createInitialJellyMotionState());
  const absOff = Math.abs(offset);
  const visible = compact ? absOff <= 1 : absOff <= 2;

  const spacing = compact ? 1.85 : 2.38;
  const targetX = offset * spacing;
  const targetY = absOff === 0 ? 0.14 : absOff === 1 ? 0.04 : -0.06;
  const targetZ = absOff === 0 ? 0.4 : absOff === 1 ? -0.45 : -1.1;
  const targetScale = !visible ? 0.001 : absOff === 0 ? (compact ? 0.92 : 1.06) : absOff === 1 ? 0.68 : 0.48;

  const posRef = useRef<{ x: number; y: number; z: number; scale: number; rotY: number }>({
    x: targetX,
    y: targetY,
    z: targetZ,
    scale: targetScale,
    rotY: -offset * 0.2,
  });

  const def = AGENT_REGISTRY.find((agent) => agent.id === roleId);
  const bundle = geometryCache[roleId];

  useEffect(() => {
    if (!def) {
      return;
    }
    const tl = createIdleJellyTimeline(motionStateRef.current, {
      ...def.animation,
      phaseOffset: def.animation.phaseOffset,
    });
    return () => {
      tl.kill();
    };
  }, [def]);

  useEffect(() => {
    const p = posRef.current;
    gsap.killTweensOf(p);
    if (prefersReducedMotion()) {
      p.x = targetX;
      p.y = targetY;
      p.z = targetZ;
      p.scale = targetScale;
      p.rotY = -offset * 0.2;
      return;
    }
    gsap.to(p, {
      x: targetX,
      y: targetY,
      z: targetZ,
      scale: targetScale,
      rotY: -offset * 0.2,
      duration: 0.68,
      ease: 'power3.out',
    });
  }, [targetX, targetY, targetZ, targetScale, offset]);

  useFrame(() => {
    const g = groupRef.current;
    if (!g) {
      return;
    }
    const p = posRef.current;
    g.visible = p.scale > 0.02;
    g.position.set(p.x, p.y, p.z);
    g.scale.setScalar(p.scale);
    g.rotation.y = p.rotY;
  });

  if (!def) {
    return null;
  }

  return (
    <group ref={groupRef} name={`carousel-actor-${roleId}`}>
      <JellyCharacter
        name={`carousel-${roleId}`}
        geometry={bundle.primaryGeometry}
        geometryCenter={bundle.center}
        preset={def.preset}
        motionStateRef={motionStateRef}
        position={[0, 0, 0]}
        scale={1}
        baseFloatY={def.layout.baseFloatY}
        baseRotation={bundle.defaultRotation}
        secondaryMeshes={bundle.secondaryMeshes}
        accentMeshes={bundle.accentMeshes}
        useInnerCore={false}
        showFloorShadow={false}
        dragMode="tap"
        onSelect={() => onSelect(roleId)}
      >
        <JellyEyes
          leftSurface={bundle.eyeLeftSurface}
          rightSurface={bundle.eyeRightSurface}
          eyeScale={bundle.eyeScale}
          embedDepth={bundle.eyeEmbedDepth}
          enableTracking={absOff === 0}
        />
      </JellyCharacter>
    </group>
  );
}

function CarouselCameraRig({ compact }: { readonly compact: boolean }) {
  const { camera, size } = useThree();

  useEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) {
      return;
    }
    const aspect = size.width / Math.max(size.height, 1);
    const z = compact
      ? THREE.MathUtils.clamp(5.4 / Math.max(aspect, 0.45), 7.6, 10.6)
      : THREE.MathUtils.clamp(12.2 / Math.max(aspect, 1.15), 7.2, 8.8);
    camera.position.set(0, compact ? 1.38 : 1.32, z);
    camera.lookAt(0, 0.92, 0);
    camera.updateProjectionMatrix();
  }, [camera, size.width, size.height, compact]);

  return null;
}

function CarouselSceneContent({
  activeIndex,
  onSelectIndex,
}: {
  readonly activeIndex: number;
  readonly onSelectIndex: (index: number) => void;
}) {
  const { size } = useThree();
  const geometryCache = useAgentGeometryCache();
  const compact = size.width < 680;
  const activeAgent = AGENT_REGISTRY[activeIndex] ?? AGENT_REGISTRY[0];
  const theme = getAgentTheme(activeAgent?.id ?? 'main-assistant');

  return (
    <>
      <CarouselCameraRig compact={compact} />
      <StudioEnvironment
        backgroundColor={theme.bgHex}
        floatingAir
        showCenterShadow={false}
        showBackdropWordmark
        backdropText={theme.wordmark}
        backdropColor="#fffdf8"
        backdropYOffset={compact ? 1.15 : 1.08}
        backdropWidthScale={compact ? 1.12 : 1.08}
        opaqueWordmark
        isPortrait={compact}
      />

      <AmbientJellyDroplets
        center={[0, 1.04, 0.25]}
        color={theme.dropletHex}
        attenuationColor={theme.dropletAttenuationHex}
        radius={compact ? 0.78 : 1.0}
      />

      {AGENT_REGISTRY.map((agent, idx) => (
        <CarouselActor
          key={agent.id}
          roleId={agent.id}
          offset={getCircularOffset(idx, activeIndex, AGENT_REGISTRY.length)}
          geometryCache={geometryCache}
          compact={compact}
          onSelect={() => onSelectIndex(idx)}
        />
      ))}
    </>
  );
}

/**
 * Full-bleed dynamic-theme character carousel band matching Jellico reference:
 * "One agent instead of sixteen."
 */
export function AgentCarouselSection({
  onOpenInWorkspace,
  onTryInHero,
}: AgentCarouselSectionProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const swipeStartXRef = useRef<number | null>(null);
  const [activeIndex, setActiveIndex] = useState<number>(3);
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

  const total = AGENT_REGISTRY.length;
  const activeAgent = AGENT_REGISTRY[activeIndex] ?? AGENT_REGISTRY[0];
  const theme = getAgentTheme(activeAgent?.id ?? 'main-assistant');

  const stepCarousel = (delta: number): void => {
    setActiveIndex((prev) => (prev + delta + total) % total);
  };

  return (
    <section
      id="who-he-can-be"
      ref={sectionRef}
      className="carousel-section"
      style={getThemeCssVars(theme)}
      aria-labelledby="carousel-heading"
    >
      <div className="band-header">
        <h2 id="carousel-heading" className="band-heading">
          One agent instead of sixteen.
        </h2>
        <p className="band-subtitle">
          Swipe across every specialist shape. Same calm companion, molded for whatever lands next.
        </p>
      </div>

      <div
        className="carousel-stage-wrap"
        onPointerDown={(event) => {
          swipeStartXRef.current = event.clientX;
        }}
        onPointerUp={(event) => {
          const startX = swipeStartXRef.current;
          swipeStartXRef.current = null;
          if (startX === null) {
            return;
          }
          const dx = event.clientX - startX;
          if (dx > 48) {
            stepCarousel(-1);
          } else if (dx < -48) {
            stepCarousel(1);
          }
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft') {
            stepCarousel(-1);
          } else if (event.key === 'ArrowRight') {
            stepCarousel(1);
          }
        }}
        tabIndex={0}
        role="region"
        aria-roledescription="carousel"
        aria-label="Jellico specialist characters"
      >
        <button
          type="button"
          className="carousel-arrow-btn carousel-arrow-prev"
          aria-label="Previous agent character"
          onClick={() => stepCarousel(-1)}
        >
          &#8592;
        </button>

        <div className="carousel-canvas-frame">
          {hasEnteredView ? (
            <Canvas
              className="carousel-canvas"
              frameloop={isInView ? 'always' : 'never'}
              dpr={[1, 2]}
              camera={{ position: [0, 1.32, 7.6], fov: 32, near: 0.1, far: 60 }}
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
              aria-label={`Carousel showcasing ${activeAgent?.name ?? 'Main Assistant'}`}
            >
              <CarouselSceneContent
                activeIndex={activeIndex}
                onSelectIndex={setActiveIndex}
              />
            </Canvas>
          ) : (
            <div className="canvas-placeholder" aria-hidden="true">
              Loading 3D lineup...
            </div>
          )}
        </div>

        <button
          type="button"
          className="carousel-arrow-btn carousel-arrow-next"
          aria-label="Next agent character"
          onClick={() => stepCarousel(1)}
        >
          &#8594;
        </button>
      </div>

      <div className="carousel-footer" aria-live="polite">
        <p className="carousel-role-name">{activeAgent?.name ?? 'Main Assistant'}</p>
        <p className="carousel-role-desc">{activeAgent?.description ?? ''}</p>
        <div className="carousel-dots" role="tablist" aria-label="Select carousel agent">
          {AGENT_REGISTRY.map((agent, idx) => (
            <button
              key={agent.id}
              type="button"
              role="tab"
              aria-selected={idx === activeIndex}
              aria-label={`Show ${agent.name}`}
              className={`carousel-dot${idx === activeIndex ? ' is-active' : ''}`}
              onClick={() => setActiveIndex(idx)}
            />
          ))}
        </div>
        <div className="carousel-actions">
          <button
            type="button"
            className="band-pill-btn band-pill-btn-ghost"
            onClick={() => onTryInHero(activeAgent?.id ?? 'main-assistant')}
          >
            Swap in hero
          </button>
          <button
            type="button"
            className="band-pill-btn"
            onClick={() => onOpenInWorkspace(activeAgent?.id ?? 'main-assistant')}
          >
            Try {activeAgent?.shortLabel ?? 'Main'} in Workspace
          </button>
        </div>
      </div>
    </section>
  );
}

import { useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import gsap from 'gsap';
import * as THREE from 'three';
import { getAgentById, type AgentId } from '../agents/agentRegistry';
import { useAgentGeometryCache, type AgentGeometryCache } from '../agents/useAgentGeometryCache';
import {
  animateMorphTransition,
  createIdleJellyTimeline,
  createInitialJellyMotionState,
  prefersReducedMotion,
  triggerMergeAbsorb,
  type JellyMotionState,
} from '../animations/jellyMotion';
import {
  AmbientJellyDroplets,
  SplitBubbleBurst,
  type SplitBurstEvent,
} from './JellyBubbleEffects';
import { JellyCharacter } from './JellyCharacter';
import { JellyEyes } from './JellyEyes';
import { StudioEnvironment } from './StudioEnvironment';
import { SPLIT_STUDIO_THEME } from '../theme/agentThemes';

export interface StorySceneProps {
  readonly activeStep: number;
  readonly isInView: boolean;
}

interface ActorPose {
  readonly roleId: AgentId;
  readonly position: readonly [number, number, number];
  readonly scale: number;
  readonly visible: boolean;
}

interface StoryPoseSet {
  readonly center: ActorPose;
  readonly satA: ActorPose;
  readonly satB: ActorPose;
  readonly satC: ActorPose;
  readonly satD: ActorPose;
}

function getSplitStoryPoses(step: number, compact: boolean): StoryPoseSet {
  if (step === 1) {
    // Beat 2: 4 specialists floating outward in air around the center companion.
    return {
      center: {
        roleId: 'main-assistant',
        position: [0, 0.24, -0.15],
        scale: compact ? 0.62 : 0.72,
        visible: true,
      },
      satA: {
        roleId: 'research',
        position: compact ? [-1.32, 0.92, 0.15] : [-2.28, 0.95, 0.18],
        scale: compact ? 0.56 : 0.68,
        visible: true,
      },
      satB: {
        roleId: 'coding',
        position: compact ? [1.32, 0.92, 0.15] : [2.28, 0.95, 0.18],
        scale: compact ? 0.56 : 0.68,
        visible: true,
      },
      satC: {
        roleId: 'design',
        position: compact ? [-0.95, -0.22, 0.35] : [-1.42, -0.28, 0.42],
        scale: compact ? 0.54 : 0.64,
        visible: true,
      },
      satD: {
        roleId: 'writing',
        position: compact ? [0.95, -0.22, 0.35] : [1.42, -0.28, 0.42],
        scale: compact ? 0.54 : 0.64,
        visible: true,
      },
    };
  }

  // Beat 1 ("Give him the whole job.") and Beat 3 ("They melt back into one.")
  return {
    center: {
      roleId: 'main-assistant',
      position: [0, 0.14, 0],
      scale: step === 2 ? (compact ? 1.0 : 1.12) : compact ? 0.94 : 1.06,
      visible: true,
    },
    satA: { roleId: 'research', position: [0, 0.22, 0], scale: 0.001, visible: false },
    satB: { roleId: 'coding', position: [0, 0.22, 0], scale: 0.001, visible: false },
    satC: { roleId: 'design', position: [0, 0.22, 0], scale: 0.001, visible: false },
    satD: { roleId: 'writing', position: [0, 0.22, 0], scale: 0.001, visible: false },
  };
}

interface StoryActorProps {
  readonly id: string;
  readonly pose: ActorPose;
  readonly geometryCache: AgentGeometryCache;
  readonly phaseOffset: number;
  readonly absorbToken?: number;
}

function StoryActor({
  id,
  pose,
  geometryCache,
  phaseOffset,
  absorbToken = 0,
}: StoryActorProps) {
  const [renderedRoleId, setRenderedRoleId] = useState<AgentId>(pose.roleId);
  const actorGroupRef = useRef<THREE.Group>(null);
  const motionStateRef = useRef<JellyMotionState>(createInitialJellyMotionState());
  const transformRef = useRef<{ x: number; y: number; z: number; scale: number }>({
    x: pose.position[0],
    y: pose.position[1],
    z: pose.position[2],
    scale: pose.visible ? pose.scale : 0.001,
  });
  const pendingRoleRef = useRef<AgentId>(pose.roleId);
  const isMorphingRef = useRef<boolean>(false);
  const swappedRef = useRef<boolean>(false);
  const morphTlRef = useRef<gsap.core.Timeline | null>(null);
  const prevAbsorbRef = useRef<number>(absorbToken);

  pendingRoleRef.current = pose.roleId;

  const targetDef = getAgentById(pose.roleId) ?? getAgentById('main-assistant');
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
    const tl = createIdleJellyTimeline(motionStateRef.current, {
      ...targetDef.animation,
      phaseOffset,
    });
    return () => {
      tl.kill();
    };
  }, [targetDef, phaseOffset]);

  useEffect(() => {
    const t = transformRef.current;
    const nextScale = pose.visible ? pose.scale : 0.001;
    gsap.killTweensOf(t);

    if (prefersReducedMotion()) {
      t.x = pose.position[0];
      t.y = pose.position[1];
      t.z = pose.position[2];
      t.scale = nextScale;
      return;
    }

    gsap.to(t, {
      x: pose.position[0],
      y: pose.position[1],
      z: pose.position[2],
      scale: nextScale,
      duration: pose.visible ? 0.78 : 0.46,
      ease: pose.visible ? 'elastic.out(0.86, 0.56)' : 'power2.in',
    });
  }, [pose.position, pose.scale, pose.visible]);

  useEffect(() => {
    if (pose.roleId === renderedRoleId) {
      return;
    }
    if (transformRef.current.scale < 0.05) {
      setRenderedRoleId(pose.roleId);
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
  }, [pose.roleId, renderedRoleId]);

  useEffect(() => {
    if (absorbToken !== prevAbsorbRef.current) {
      prevAbsorbRef.current = absorbToken;
      triggerMergeAbsorb(motionStateRef.current);
    }
  }, [absorbToken]);

  useFrame(() => {
    const group = actorGroupRef.current;
    if (!group) {
      return;
    }
    const t = transformRef.current;
    group.visible = t.scale > 0.015;
    group.position.set(t.x, t.y, t.z);
    group.scale.setScalar(t.scale);
  });

  if (!targetDef) {
    return null;
  }

  return (
    <group ref={actorGroupRef} name={`story-actor-${id}`}>
      <JellyCharacter
        name={`story-${id}`}
        geometry={bundle.primaryGeometry}
        geometryCenter={bundle.center}
        preset={targetDef.preset}
        motionStateRef={motionStateRef}
        position={[0, 0, 0]}
        scale={1}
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
    </group>
  );
}

function StoryCameraRig({
  activeStep,
  compact,
}: {
  readonly activeStep: number;
  readonly compact: boolean;
}) {
  const { camera, size } = useThree();
  const targetRef = useRef<{ z: number; y: number; lookY: number }>({
    z: 6.4,
    y: 1.25,
    lookY: 0.9,
  });

  useEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) {
      return;
    }
    const aspect = size.width / Math.max(size.height, 1);
    const isTeam = activeStep === 1;
    const goalZ = isTeam
      ? THREE.MathUtils.clamp((compact ? 10.6 : 11.4) / Math.max(aspect, 0.85), compact ? 8.2 : 7.8, 11.2)
      : THREE.MathUtils.clamp(7.6 / Math.max(aspect, 0.95), 5.8, 7.2);
    const goalY = isTeam ? (compact ? 1.48 : 1.35) : 1.24;
    const goalLookY = isTeam ? (compact ? 0.86 : 0.92) : 0.9;

    gsap.killTweensOf(targetRef.current);
    if (prefersReducedMotion()) {
      targetRef.current.z = goalZ;
      targetRef.current.y = goalY;
      targetRef.current.lookY = goalLookY;
      camera.position.set(0, goalY, goalZ);
      camera.lookAt(0, goalLookY, 0);
      return;
    }

    gsap.to(targetRef.current, {
      z: goalZ,
      y: goalY,
      lookY: goalLookY,
      duration: 0.7,
      ease: 'power2.out',
    });
  }, [camera, size.width, size.height, activeStep, compact]);

  useFrame(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) {
      return;
    }
    const t = targetRef.current;
    camera.position.set(0, t.y, t.z);
    camera.lookAt(0, t.lookY, 0);
  });

  return null;
}

function StorySceneContent({ activeStep }: { readonly activeStep: number }) {
  const { size } = useThree();
  const geometryCache = useAgentGeometryCache();
  const [absorbToken, setAbsorbToken] = useState<number>(0);
  const [burstEvent, setBurstEvent] = useState<SplitBurstEvent | null>(null);
  const burstIdRef = useRef<number>(1);
  const prevStepRef = useRef<number>(activeStep);

  const compact = size.width < 600;
  const poses = getSplitStoryPoses(activeStep, compact);

  useEffect(() => {
    const prev = prevStepRef.current;
    prevStepRef.current = activeStep;
    if (activeStep === 1 && prev !== 1) {
      const id = burstIdRef.current;
      burstIdRef.current += 1;
      setBurstEvent({
        id,
        origin: [0, 0.92, 0],
        target: [compact ? 1.32 : 2.1, 1.32, 0.16],
        color: SPLIT_STUDIO_THEME.dropletHex,
        attenuationColor: SPLIT_STUDIO_THEME.dropletAttenuationHex,
      });
    } else if (activeStep === 2 && prev !== 2) {
      setAbsorbToken((n) => n + 1);
    }
  }, [activeStep, compact]);

  useEffect(() => {
    const visibleAgents: AgentId[] = [];
    if (poses.center.visible) visibleAgents.push(poses.center.roleId);
    if (poses.satA.visible) visibleAgents.push(poses.satA.roleId);
    if (poses.satB.visible) visibleAgents.push(poses.satB.roleId);
    if (poses.satC.visible) visibleAgents.push(poses.satC.roleId);
    if (poses.satD.visible) visibleAgents.push(poses.satD.roleId);

    window.__JELLICO_STORY_DEBUG__ = () => ({
      activeStep,
      visibleAgents,
    });

    return () => {
      delete window.__JELLICO_STORY_DEBUG__;
    };
  }, [activeStep, poses]);

  const wordmark = activeStep === 2 ? 'Done!' : activeStep === 1 ? 'Teamwork' : 'Split';

  return (
    <>
      <StoryCameraRig activeStep={activeStep} compact={compact} />
      <StudioEnvironment
        backgroundColor={SPLIT_STUDIO_THEME.bgHex}
        floatingAir
        showCenterShadow={false}
        showBackdropWordmark
        backdropText={wordmark}
        backdropColor="#fffdf8"
        backdropYOffset={compact ? 1.18 : 1.08}
        backdropWidthScale={compact ? 1.12 : 1.06}
        opaqueWordmark
        isPortrait={compact}
      />

      <AmbientJellyDroplets
        center={[0, 1.02, -0.1]}
        color={SPLIT_STUDIO_THEME.dropletHex}
        attenuationColor={SPLIT_STUDIO_THEME.dropletAttenuationHex}
        radius={compact ? 0.95 : 1.38}
      />

      <SplitBubbleBurst event={burstEvent} />

      <StoryActor id="satA" pose={poses.satA} geometryCache={geometryCache} phaseOffset={0.12} />
      <StoryActor id="satB" pose={poses.satB} geometryCache={geometryCache} phaseOffset={0.38} />
      <StoryActor
        id="center"
        pose={poses.center}
        geometryCache={geometryCache}
        phaseOffset={0}
        absorbToken={absorbToken}
      />
      <StoryActor id="satC" pose={poses.satC} geometryCache={geometryCache} phaseOffset={0.62} />
      <StoryActor id="satD" pose={poses.satD} geometryCache={geometryCache} phaseOffset={0.84} />
    </>
  );
}

/**
 * Ice-blue floating sky storytelling stage showing Jellico splitting into
 * 4 glossy crystal specialists and melting back into one unified companion.
 */
export function StoryScene({ activeStep, isInView }: StorySceneProps) {
  return (
    <Canvas
      className="story-canvas"
      frameloop={isInView ? 'always' : 'never'}
      dpr={[1, 2]}
      camera={{ position: [0, 1.24, 6.4], fov: 32, near: 0.1, far: 60 }}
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
      aria-label={`Jellico splitting story step ${activeStep + 1} of 3`}
    >
      <StorySceneContent activeStep={activeStep} />
    </Canvas>
  );
}

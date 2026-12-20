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
import { JellyCharacter } from './JellyCharacter';
import { JellyEyes } from './JellyEyes';
import { StudioEnvironment } from './StudioEnvironment';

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

interface StepPoseMap {
  readonly center: ActorPose;
  readonly left: ActorPose;
  readonly right: ActorPose;
}

function getStepPoses(step: number, compact: boolean): StepPoseMap {
  switch (step) {
    case 0:
      return {
        center: { roleId: 'main-assistant', position: [0, 0.12, 0], scale: 1.04, visible: true },
        left: { roleId: 'research', position: [0, 0.14, 0], scale: 0.001, visible: false },
        right: { roleId: 'analytics', position: [0, 0.14, 0], scale: 0.001, visible: false },
      };
    case 1:
      return {
        center: { roleId: 'research', position: [0, 0.12, 0], scale: 1.04, visible: true },
        left: { roleId: 'research', position: [0, 0.14, 0], scale: 0.001, visible: false },
        right: { roleId: 'research', position: [0, 0.14, 0], scale: 0.001, visible: false },
      };
    case 2:
      return {
        center: {
          roleId: 'research',
          position: compact ? [0, 0.62, -0.05] : [0, 0.12, 0],
          scale: 0.86,
          visible: true,
        },
        left: {
          roleId: 'research',
          position: compact ? [-1.24, 0.08, 0.16] : [-1.78, 0.12, 0.14],
          scale: 0.66,
          visible: true,
        },
        right: {
          roleId: 'research',
          position: compact ? [1.24, 0.08, 0.16] : [1.78, 0.12, 0.14],
          scale: 0.66,
          visible: true,
        },
      };
    case 3:
      return {
        center: { roleId: 'coding', position: [0, 0.04, 0.34], scale: 0.78, visible: true },
        left: {
          roleId: 'research',
          position: compact ? [-1.32, 0.44, 0.06] : [-1.92, 0.48, 0.05],
          scale: 0.72,
          visible: true,
        },
        right: {
          roleId: 'analytics',
          position: compact ? [1.32, 0.44, 0.06] : [1.92, 0.48, 0.05],
          scale: 0.72,
          visible: true,
        },
      };
    default:
      return {
        center: { roleId: 'main-assistant', position: [0, 0.14, 0], scale: 1.08, visible: true },
        left: { roleId: 'research', position: [0, 0.2, 0], scale: 0.001, visible: false },
        right: { roleId: 'analytics', position: [0, 0.2, 0], scale: 0.001, visible: false },
      };
  }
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

  // Smoothly move and scale the persistent slot across storytelling beats.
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
      duration: pose.visible ? 0.72 : 0.44,
      ease: pose.visible ? 'power3.out' : 'power2.in',
    });
  }, [pose.position, pose.scale, pose.visible]);

  // Coalesced role morph when the actor changes role.
  useEffect(() => {
    if (pose.roleId === renderedRoleId) {
      return;
    }
    // Swap silently while hidden inside the center actor to avoid unnecessary squish.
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

interface StoryCameraRigProps {
  readonly activeStep: number;
  readonly compact: boolean;
}

function StoryCameraRig({ activeStep, compact }: StoryCameraRigProps) {
  const { camera, size } = useThree();
  const targetRef = useRef<{ z: number; y: number; lookY: number }>({
    z: 5.4,
    y: 1.24,
    lookY: 0.78,
  });

  useEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) {
      return;
    }
    const aspect = size.width / Math.max(size.height, 1);
    const isTeam = activeStep === 2 || activeStep === 3;
    const goalZ = isTeam
      ? THREE.MathUtils.clamp((compact ? 9.8 : 9.0) / Math.max(aspect, 0.9), compact ? 7.8 : 7.0, 9.6)
      : THREE.MathUtils.clamp(6.8 / Math.max(aspect, 0.95), 5.2, 6.4);
    const goalY = isTeam ? (compact ? 1.56 : 1.38) : 1.24;
    const goalLookY = isTeam ? (compact ? 0.94 : 0.84) : 0.78;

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
  const prevStepRef = useRef<number>(activeStep);

  const compact = size.width < 520;
  const poses = getStepPoses(activeStep, compact);

  useEffect(() => {
    if (activeStep === 4 && prevStepRef.current !== 4) {
      setAbsorbToken((n) => n + 1);
    }
    prevStepRef.current = activeStep;
  }, [activeStep]);

  useEffect(() => {
    const visibleAgents: AgentId[] = [];
    if (poses.left.visible) visibleAgents.push(poses.left.roleId);
    if (poses.center.visible) visibleAgents.push(poses.center.roleId);
    if (poses.right.visible) visibleAgents.push(poses.right.roleId);

    window.__JELLICO_STORY_DEBUG__ = () => ({
      activeStep,
      visibleAgents,
    });

    return () => {
      delete window.__JELLICO_STORY_DEBUG__;
    };
  }, [activeStep, poses]);

  return (
    <>
      <StoryCameraRig activeStep={activeStep} compact={compact} />
      <StudioEnvironment showCenterShadow={false} showBackdropWordmark={false} />
      <StoryActor
        id="left"
        pose={poses.left}
        geometryCache={geometryCache}
        phaseOffset={0.18}
      />
      <StoryActor
        id="center"
        pose={poses.center}
        geometryCache={geometryCache}
        phaseOffset={0}
        absorbToken={absorbToken}
      />
      <StoryActor
        id="right"
        pose={poses.right}
        geometryCache={geometryCache}
        phaseOffset={0.62}
      />
    </>
  );
}

/**
 * Scroll- and stepper-driven 3D storytelling stage reusing the exact Phase 3
 * jelly geometry cache, crystal-clear materials, and pastel studio lighting.
 */
export function StoryScene({ activeStep, isInView }: StorySceneProps) {
  return (
    <Canvas
      className="story-canvas"
      frameloop={isInView ? 'always' : 'never'}
      dpr={[1, 2]}
      camera={{ position: [0, 1.24, 5.4], fov: 32, near: 0.1, far: 60 }}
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
      aria-label={`Jellico story step ${activeStep + 1} of 5`}
    >
      <StorySceneContent activeStep={activeStep} />
    </Canvas>
  );
}

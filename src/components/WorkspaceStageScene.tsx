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
  triggerErrorWobble,
  triggerMergeAbsorb,
  type JellyMotionState,
} from '../animations/jellyMotion';
import type {
  AgentActivityStatus,
  AgentRuntimeState,
  TaskStatus,
  WorkflowTask,
} from '../workflow/taskTypes';
import { getAgentTheme } from '../theme/agentThemes';
import { AmbientJellyDroplets } from './JellyBubbleEffects';
import { JellyCharacter } from './JellyCharacter';
import { JellyEyes } from './JellyEyes';
import { StudioEnvironment } from './StudioEnvironment';

export interface WorkspaceStageSceneProps {
  readonly selectedAgentId: AgentId;
  readonly activeTask: WorkflowTask | null;
  readonly taskCount: number;
  readonly agentStates: Readonly<Record<AgentId, AgentRuntimeState>>;
  readonly isInView: boolean;
  readonly onSelectAgent: (agentId: AgentId) => void;
}

interface WorkspaceActorPose {
  readonly roleId: AgentId;
  readonly position: readonly [number, number, number];
  readonly scale: number;
  readonly visible: boolean;
  readonly status: AgentActivityStatus;
}

interface WorkspacePoseMap {
  readonly left: WorkspaceActorPose;
  readonly center: WorkspaceActorPose;
  readonly right: WorkspaceActorPose;
  readonly isTeamView: boolean;
}

function getWorkspacePoses(
  selectedAgentId: AgentId,
  activeTask: WorkflowTask | null,
  agentStates: Readonly<Record<AgentId, AgentRuntimeState>>,
  compact: boolean
): WorkspacePoseMap {
  const showTeam =
    activeTask !== null &&
    activeTask.mode === 'multi' &&
    activeTask.status === 'running' &&
    activeTask.subtasks.length >= 3;

  if (showTeam && activeTask) {
    const s0 = activeTask.subtasks[0];
    const s1 = activeTask.subtasks[1];
    const s2 = activeTask.subtasks[2];
    if (s0 && s1 && s2) {
      return {
        isTeamView: true,
        left: {
          roleId: s0.ownerId,
          position: compact ? [-1.24, 0.34, 0.08] : [-1.84, 0.36, 0.05],
          scale: compact ? 0.62 : 0.72,
          visible: true,
          status: agentStates[s0.ownerId].status,
        },
        center: {
          roleId: s1.ownerId,
          position: [0, 0.08, 0.32],
          scale: compact ? 0.68 : 0.78,
          visible: true,
          status: agentStates[s1.ownerId].status,
        },
        right: {
          roleId: s2.ownerId,
          position: compact ? [1.24, 0.34, 0.08] : [1.84, 0.36, 0.05],
          scale: compact ? 0.62 : 0.72,
          visible: true,
          status: agentStates[s2.ownerId].status,
        },
      };
    }
  }

  return {
    isTeamView: false,
    center: {
      roleId: selectedAgentId,
      position: [0, 0.14, 0],
      scale: compact ? 0.94 : 1.04,
      visible: true,
      status: agentStates[selectedAgentId].status,
    },
    left: {
      roleId: 'research',
      position: [0, 0.14, 0],
      scale: 0.001,
      visible: false,
      status: 'idle',
    },
    right: {
      roleId: 'analytics',
      position: [0, 0.14, 0],
      scale: 0.001,
      visible: false,
      status: 'idle',
    },
  };
}

interface WorkspaceActorProps {
  readonly slotId: string;
  readonly pose: WorkspaceActorPose;
  readonly geometryCache: AgentGeometryCache;
  readonly phaseOffset: number;
  readonly absorbToken?: number;
  readonly onSelect: (roleId: AgentId) => void;
}

function WorkspaceActor({
  slotId,
  pose,
  geometryCache,
  phaseOffset,
  absorbToken = 0,
  onSelect,
}: WorkspaceActorProps) {
  const [renderedRoleId, setRenderedRoleId] = useState<AgentId>(pose.roleId);
  const groupRef = useRef<THREE.Group>(null);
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
  const prevStatusRef = useRef<AgentActivityStatus>(pose.status);
  const prevAbsorbRef = useRef<number>(absorbToken);

  pendingRoleRef.current = pose.roleId;

  const targetDef = getAgentById(pose.roleId) ?? getAgentById('main-assistant');
  const bundle = geometryCache[renderedRoleId];

  useEffect(() => {
    return () => {
      morphTlRef.current?.kill();
    };
  }, []);

  // Speed/cadence adjusts subtly for working vs waiting states without flashy noise.
  useEffect(() => {
    if (!targetDef) {
      return;
    }
    const speedScale =
      pose.status === 'working' ? 1.45 : pose.status === 'waiting' ? 0.65 : 1;
    const tl = createIdleJellyTimeline(motionStateRef.current, {
      ...targetDef.animation,
      phaseOffset,
      speedScale,
    });
    return () => {
      tl.kill();
    };
  }, [targetDef, phaseOffset, pose.status]);

  // Subtle one-shot pulse on completion or damped tilt wobble on failure.
  useEffect(() => {
    const prev = prevStatusRef.current;
    prevStatusRef.current = pose.status;
    if (!pose.visible || prev === pose.status) {
      return;
    }
    if (pose.status === 'completed') {
      triggerMergeAbsorb(motionStateRef.current);
    } else if (pose.status === 'failed') {
      triggerErrorWobble(motionStateRef.current);
    }
  }, [pose.status, pose.visible]);

  useEffect(() => {
    if (absorbToken !== prevAbsorbRef.current) {
      prevAbsorbRef.current = absorbToken;
      triggerMergeAbsorb(motionStateRef.current);
    }
  }, [absorbToken]);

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
      duration: pose.visible ? 0.64 : 0.38,
      ease: pose.visible ? 'power3.out' : 'power2.in',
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

  useFrame(() => {
    const group = groupRef.current;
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
    <group ref={groupRef} name={`workspace-actor-${slotId}`}>
      <JellyCharacter
        name={`workspace-${slotId}`}
        geometry={bundle.primaryGeometry}
        geometryCenter={bundle.center}
        preset={targetDef.preset}
        motionStateRef={motionStateRef}
        position={[0, 0, 0]}
        scale={1}
        baseFloatY={targetDef.layout.baseFloatY + (pose.status === 'working' ? 0.05 : 0)}
        baseRotation={bundle.defaultRotation}
        secondaryMeshes={bundle.secondaryMeshes}
        accentMeshes={bundle.accentMeshes}
        useInnerCore={false}
        showFloorShadow={false}
        dragMode="tap"
        onSelect={() => onSelect(pose.roleId)}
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

function WorkspaceCameraRig({
  isTeamView,
  compact,
}: {
  readonly isTeamView: boolean;
  readonly compact: boolean;
}) {
  const { camera, size } = useThree();
  const targetRef = useRef<{ z: number; y: number; lookY: number }>({
    z: 5.3,
    y: 1.24,
    lookY: 0.78,
  });

  useEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) {
      return;
    }
    const aspect = size.width / Math.max(size.height, 1);
    const goalZ = isTeamView
      ? THREE.MathUtils.clamp((compact ? 9.6 : 8.8) / Math.max(aspect, 0.9), 7.2, 9.8)
      : THREE.MathUtils.clamp(6.8 / Math.max(aspect, 0.95), 5.2, 6.4);
    const goalY = isTeamView ? 1.4 : 1.24;
    const goalLookY = isTeamView ? 0.88 : 0.78;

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
      duration: 0.65,
      ease: 'power2.out',
    });
  }, [camera, size.width, size.height, isTeamView, compact]);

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

function WorkspaceSceneContent({
  selectedAgentId,
  activeTask,
  taskCount,
  agentStates,
  onSelectAgent,
}: Omit<WorkspaceStageSceneProps, 'isInView'>) {
  const { size } = useThree();
  const geometryCache = useAgentGeometryCache();
  const [absorbToken, setAbsorbToken] = useState<number>(0);
  const prevTaskStatusRef = useRef<TaskStatus | null>(activeTask?.status ?? null);

  const compact = size.width < 520;
  const poses = getWorkspacePoses(selectedAgentId, activeTask, agentStates, compact);

  useEffect(() => {
    const prevStatus = prevTaskStatusRef.current;
    const nextStatus = activeTask?.status ?? null;
    prevTaskStatusRef.current = nextStatus;
    if (prevStatus === 'running' && nextStatus === 'completed' && activeTask?.mode === 'multi') {
      setAbsorbToken((n) => n + 1);
    }
  }, [activeTask?.status, activeTask?.mode]);

  useEffect(() => {
    const stageAgents: AgentId[] = [];
    if (poses.left.visible) stageAgents.push(poses.left.roleId);
    if (poses.center.visible) stageAgents.push(poses.center.roleId);
    if (poses.right.visible) stageAgents.push(poses.right.roleId);

    const agentStatuses = Object.fromEntries(
      Object.entries(agentStates).map(([k, v]) => [k, v.status])
    ) as Record<AgentId, AgentActivityStatus>;

    window.__JELLICO_WORKSPACE_DEBUG__ = () => ({
      selectedAgentId,
      activeTaskId: activeTask?.id ?? null,
      taskCount,
      activeTaskStatus: activeTask?.status ?? null,
      stageAgents,
      agentStatuses,
    });

    return () => {
      delete window.__JELLICO_WORKSPACE_DEBUG__;
    };
  }, [selectedAgentId, activeTask, taskCount, agentStates, poses]);

  const stageTheme = getAgentTheme(selectedAgentId);

  return (
    <>
      <WorkspaceCameraRig isTeamView={poses.isTeamView} compact={compact} />
      <StudioEnvironment
        backgroundColor={stageTheme.bgHex}
        floatingAir
        showCenterShadow={false}
        showBackdropWordmark
        backdropText={poses.isTeamView ? 'Teamwork' : stageTheme.wordmark}
        backdropColor="#fffdf8"
        backdropYOffset={compact ? 1.14 : 1.06}
        backdropWidthScale={compact ? 1.12 : 1.08}
        opaqueWordmark
        isPortrait={compact}
      />
      <AmbientJellyDroplets
        center={[0, 1.0, 0]}
        color={stageTheme.dropletHex}
        attenuationColor={stageTheme.dropletAttenuationHex}
        radius={compact ? 0.85 : 1.04}
      />
      <WorkspaceActor
        slotId="left"
        pose={poses.left}
        geometryCache={geometryCache}
        phaseOffset={0.14}
        onSelect={onSelectAgent}
      />
      <WorkspaceActor
        slotId="center"
        pose={poses.center}
        geometryCache={geometryCache}
        phaseOffset={0}
        absorbToken={absorbToken}
        onSelect={onSelectAgent}
      />
      <WorkspaceActor
        slotId="right"
        pose={poses.right}
        geometryCache={geometryCache}
        phaseOffset={0.58}
        onSelect={onSelectAgent}
      />
    </>
  );
}

/**
 * Interactive 3D stage for the Phase 5 Workspace. Displays either the focused
 * agent or the live 3-specialist team during a multi-agent simulated run.
 */
export function WorkspaceStageScene({ isInView, ...rest }: WorkspaceStageSceneProps) {
  return (
    <Canvas
      className="workspace-canvas"
      frameloop={isInView ? 'always' : 'never'}
      dpr={[1, 2]}
      camera={{ position: [0, 1.24, 5.3], fov: 32, near: 0.1, far: 60 }}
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
      aria-label={`Workspace 3D preview showing ${rest.selectedAgentId}`}
    >
      <WorkspaceSceneContent {...rest} />
    </Canvas>
  );
}

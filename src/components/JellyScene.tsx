import { useCallback, useEffect, useRef } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { AgentId } from '../agents/agentRegistry';
import { useAgentGeometryCache } from '../agents/useAgentGeometryCache';
import { PlaygroundAgent } from '../agents/PlaygroundAgent';
import type { AgentTheme } from '../theme/agentThemes';
import {
  AmbientJellyDroplets,
  SplitBubbleBurst,
  type SplitBurstEvent,
} from './JellyBubbleEffects';
import { IntroCompanions } from './IntroCompanions';
import { StudioEnvironment } from './StudioEnvironment';
import {
  getPrimaryHomePosition,
  getSubAgentScale,
  MERGE_PROXIMITY,
  type IntroPhase,
  type SubAgentInstance,
} from '../state/playgroundState';

export interface SplitRecoilEvent {
  readonly token: number;
  readonly dirX: number;
  readonly dirY: number;
}

export interface JellySceneProps {
  readonly activeRole: AgentId;
  readonly theme: AgentTheme;
  readonly burstEvent: SplitBurstEvent | null;
  readonly splitRecoilEvent?: SplitRecoilEvent | null;
  readonly subAgents: ReadonlyArray<SubAgentInstance>;
  readonly selectedId: string | null;
  readonly isMergeHovering: boolean;
  readonly absorbToken: number;
  readonly frameloop?: 'always' | 'never';
  readonly introPhase: IntroPhase;
  readonly introRunId: number;
  readonly showCompanions: boolean;
  readonly onPromoteRole: (roleId: AgentId) => void;
  readonly onViewportModeChange: (isPortrait: boolean) => void;
  readonly onSelectInstance: (id: string | null) => void;
  readonly onPullSplit: (spawnWorldPos: readonly [number, number, number]) => void;
  readonly onSubDragMove: (instanceId: string, worldPos: readonly [number, number, number]) => void;
  readonly onSubDragEnd: (
    instanceId: string,
    worldPos: readonly [number, number, number]
  ) => 'merge' | 'settle';
  readonly onMergeComplete: (instanceId: string) => void;
  readonly canSplit: boolean;
}

interface CameraRigProps {
  readonly isPortrait: boolean;
  readonly hasSubAgents: boolean;
  readonly showCompanions: boolean;
}

function ResponsiveCameraRig({ isPortrait, hasSubAgents, showCompanions }: CameraRigProps) {
  const { camera, size } = useThree();

  useEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) {
      return;
    }
    const aspect = size.width / Math.max(size.height, 1);

    if (isPortrait) {
      if (hasSubAgents) {
        const z = THREE.MathUtils.clamp(6.1 / Math.max(aspect, 0.42), 10.8, 14.0);
        camera.position.set(0, 1.9, z);
        camera.lookAt(0, 1.24, 0);
      } else if (showCompanions) {
        const z = THREE.MathUtils.clamp(5.2 / Math.max(aspect, 0.42), 8.6, 12.0);
        camera.position.set(0, 1.48, z);
        camera.lookAt(0, 1.0, 0);
      } else {
        const z = THREE.MathUtils.clamp(4.9 / Math.max(aspect, 0.42), 7.8, 11.2);
        camera.position.set(0, 1.42, z);
        camera.lookAt(0, 0.96, 0);
      }
      camera.updateProjectionMatrix();
      return;
    }

    if (hasSubAgents) {
      const z = THREE.MathUtils.clamp(13.6 / Math.max(aspect, 1.05), 8.6, 11.2);
      camera.position.set(0, 1.52, z);
      camera.lookAt(0, 0.94, 0);
    } else if (showCompanions) {
      const z = THREE.MathUtils.clamp(12.2 / Math.max(aspect, 1.15), 7.9, 9.2);
      camera.position.set(0, 1.44, z);
      camera.lookAt(0, 1.06, 0);
    } else {
      camera.position.set(0, 1.38, 6.45);
      camera.lookAt(0, 1.06, 0);
    }
    camera.updateProjectionMatrix();
  }, [camera, size.width, size.height, isPortrait, hasSubAgents, showCompanions]);

  return null;
}

interface SceneContentProps extends JellySceneProps {
  readonly activeRoleRef: React.RefObject<AgentId>;
  readonly subAgentsRef: React.RefObject<ReadonlyArray<SubAgentInstance>>;
  readonly selectedIdRef: React.RefObject<string | null>;
  readonly introPhaseRef: React.RefObject<IntroPhase>;
}

function JellySceneContent({
  activeRole,
  theme,
  burstEvent,
  splitRecoilEvent = null,
  subAgents,
  selectedId,
  isMergeHovering,
  absorbToken,
  introRunId,
  showCompanions,
  canSplit,
  onPromoteRole,
  onViewportModeChange,
  onSelectInstance,
  onPullSplit,
  onSubDragMove,
  onSubDragEnd,
  onMergeComplete,
  activeRoleRef,
  subAgentsRef,
  selectedIdRef,
  introPhaseRef,
}: SceneContentProps) {
  const { camera, size } = useThree();
  const geometryCache = useAgentGeometryCache();
  const positionGettersRef = useRef<Map<string, () => readonly [number, number, number]>>(
    new Map()
  );
  const renderedRoleRef = useRef<AgentId>(activeRole);

  const aspect = size.width / Math.max(size.height, 1);
  const isPortrait = aspect < 0.85;
  const hasSubAgents = subAgents.length > 0;

  useEffect(() => {
    onViewportModeChange(isPortrait);
  }, [isPortrait, onViewportModeChange]);

  const registerPosition = useCallback(
    (id: string, getter: () => readonly [number, number, number]) => {
      positionGettersRef.current.set(id, getter);
    },
    []
  );

  useEffect(() => {
    const validIds = new Set<string>(['primary', ...subAgents.map((s) => s.instanceId)]);
    for (const key of positionGettersRef.current.keys()) {
      if (!validIds.has(key)) {
        positionGettersRef.current.delete(key);
      }
    }
  }, [subAgents]);

  useEffect(() => {
    const projectPoint = (world: readonly [number, number, number]): [number, number] => {
      camera.updateMatrixWorld();
      const v = new THREE.Vector3(world[0], world[1], world[2]).project(camera);
      return [
        Math.round((v.x * 0.5 + 0.5) * size.width),
        Math.round((-v.y * 0.5 + 0.5) * size.height),
      ];
    };

    window.__JELLICO_DEBUG__ = () => {
      const primaryGetter = positionGettersRef.current.get('primary');
      const primaryWorld = primaryGetter ? primaryGetter() : ([0, 0.9, 0] as const);
      const currentSubs = subAgentsRef.current;

      return {
        activeRole: activeRoleRef.current,
        renderedRoleId: renderedRoleRef.current,
        subAgentCount: currentSubs.length,
        subAgentRoles: currentSubs.map((s) => s.roleId),
        selectedId: selectedIdRef.current,
        introPhase: introPhaseRef.current,
        primaryScreenPos: projectPoint(primaryWorld),
        subScreenPositions: currentSubs.map((s) => {
          const getter = positionGettersRef.current.get(s.instanceId);
          const world = getter
            ? getter()
            : ([s.homePos[0], s.homePos[1] + 0.55, s.homePos[2]] as const);
          const [x, y] = projectPoint(world);
          return { instanceId: s.instanceId, roleId: s.roleId, x, y };
        }),
      };
    };

    return () => {
      delete window.__JELLICO_DEBUG__;
    };
  }, [camera, size.width, size.height, activeRoleRef, subAgentsRef, selectedIdRef, introPhaseRef]);

  const primaryPos = getPrimaryHomePosition(hasSubAgents, isPortrait);
  const subScale = getSubAgentScale(isPortrait);

  return (
    <>
      <ResponsiveCameraRig
        isPortrait={isPortrait}
        hasSubAgents={hasSubAgents}
        showCompanions={showCompanions}
      />
      <StudioEnvironment
        backgroundColor={theme.bgHex}
        floatingAir
        showCenterShadow={false}
        showBackdropWordmark
        backdropText={theme.wordmark}
        backdropColor="#fffdf8"
        backdropYOffset={isPortrait ? 1.14 : 0.98}
        opaqueWordmark
        isPortrait={isPortrait}
      />

      <AmbientJellyDroplets
        center={[primaryPos[0], primaryPos[1] + 0.95, primaryPos[2]]}
        color={theme.dropletHex}
        attenuationColor={theme.dropletAttenuationHex}
        radius={isPortrait ? 0.85 : 1.05}
      />

      <SplitBubbleBurst event={burstEvent} />

      <IntroCompanions
        geometryCache={geometryCache}
        isPortrait={isPortrait}
        visible={showCompanions}
        introRunId={introRunId}
        onPromoteRole={onPromoteRole}
      />

      <PlaygroundAgent
        id="primary"
        roleId={activeRole}
        geometryCache={geometryCache}
        position={primaryPos}
        scale={isPortrait ? 0.9 : 1}
        dragMode="split"
        canSplit={canSplit}
        isSelected={selectedId === 'primary'}
        isMergeTarget={isMergeHovering}
        absorbToken={absorbToken}
        splitRecoilEvent={splitRecoilEvent}
        introRunId={introRunId}
        showFloorShadow={false}
        onSelect={() => onSelectInstance('primary')}
        onSplit={onPullSplit}
        onRegisterPosition={registerPosition}
        onRenderedRoleChange={(next) => {
          renderedRoleRef.current = next;
        }}
      />

      {subAgents.map((sub) => (
        <PlaygroundAgent
          key={sub.instanceId}
          id={sub.instanceId}
          roleId={sub.roleId}
          geometryCache={geometryCache}
          position={sub.homePos}
          scale={subScale}
          phaseOffset={sub.phaseOffset}
          dragMode="free"
          isSelected={selectedId === sub.instanceId}
          merging={sub.merging}
          mergeTargetPos={primaryPos}
          spawnFrom={sub.spawnFrom}
          showFloorShadow={false}
          onSelect={() => onSelectInstance(sub.instanceId)}
          onDragMove={(worldPos) => onSubDragMove(sub.instanceId, worldPos)}
          onDragEnd={(worldPos) => onSubDragEnd(sub.instanceId, worldPos)}
          onMergeComplete={() => onMergeComplete(sub.instanceId)}
          onRegisterPosition={registerPosition}
        />
      ))}
    </>
  );
}

export function JellyScene(props: JellySceneProps) {
  const activeRoleRef = useRef<AgentId>(props.activeRole);
  const subAgentsRef = useRef<ReadonlyArray<SubAgentInstance>>(props.subAgents);
  const selectedIdRef = useRef<string | null>(props.selectedId);
  const introPhaseRef = useRef<IntroPhase>(props.introPhase);

  activeRoleRef.current = props.activeRole;
  subAgentsRef.current = props.subAgents;
  selectedIdRef.current = props.selectedId;
  introPhaseRef.current = props.introPhase;

  const ariaLabel =
    props.subAgents.length > 0
      ? `Interactive 3D Jellico ${props.activeRole} with ${props.subAgents.length} sub-agents`
      : `Interactive 3D Jellico ${props.activeRole} character — drag to split`;

  return (
    <Canvas
      className="studio-canvas"
      frameloop={props.frameloop ?? 'always'}
      dpr={[1, 2]}
      camera={{ position: [0, 1.35, 7.5], fov: 32, near: 0.1, far: 60 }}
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
      aria-label={ariaLabel}
    >
      <JellySceneContent
        {...props}
        activeRoleRef={activeRoleRef}
        subAgentsRef={subAgentsRef}
        selectedIdRef={selectedIdRef}
        introPhaseRef={introPhaseRef}
      />
    </Canvas>
  );
}

export { MERGE_PROXIMITY };

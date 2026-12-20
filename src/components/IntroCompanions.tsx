import { useEffect, useRef, useState } from 'react';
import { getAgentById, type AgentId } from '../agents/agentRegistry';
import type { AgentGeometryCache } from '../agents/useAgentGeometryCache';
import {
  animateCompanionExit,
  animateIntroEntrance,
  createIdleJellyTimeline,
  createInitialJellyMotionState,
  type JellyMotionState,
} from '../animations/jellyMotion';
import { JellyCharacter } from './JellyCharacter';
import { JellyEyes } from './JellyEyes';

interface CompanionSlot {
  readonly roleId: AgentId;
  readonly position: readonly [number, number, number];
  readonly scale: number;
  readonly delay: number;
  readonly phaseOffset: number;
}

const DESKTOP_COMPANIONS: ReadonlyArray<CompanionSlot> = [
  { roleId: 'research', position: [-2.35, 0.16, -0.05], scale: 0.56, delay: 0.34, phaseOffset: 0.12 },
  { roleId: 'coding', position: [-1.22, 0.02, 0.55], scale: 0.48, delay: 0.5, phaseOffset: 0.34 },
  { roleId: 'writing', position: [1.22, 0.02, 0.55], scale: 0.48, delay: 0.64, phaseOffset: 0.56 },
  { roleId: 'analytics', position: [2.35, 0.14, -0.05], scale: 0.56, delay: 0.78, phaseOffset: 0.78 },
];

const MOBILE_COMPANIONS: ReadonlyArray<CompanionSlot> = [
  { roleId: 'research', position: [-1.02, 0.06, 0.12], scale: 0.4, delay: 0.34, phaseOffset: 0.18 },
  { roleId: 'analytics', position: [1.02, 0.06, 0.12], scale: 0.4, delay: 0.52, phaseOffset: 0.58 },
];

interface CompanionItemProps {
  readonly slot: CompanionSlot;
  readonly geometryCache: AgentGeometryCache;
  readonly visible: boolean;
  readonly introRunId: number;
  readonly onExitDone: () => void;
  readonly onPromoteRole: (roleId: AgentId) => void;
}

function IntroCompanionItem({
  slot,
  geometryCache,
  visible,
  introRunId,
  onExitDone,
  onPromoteRole,
}: CompanionItemProps) {
  const motionStateRef = useRef<JellyMotionState>(createInitialJellyMotionState());
  const onExitDoneRef = useRef(onExitDone);
  onExitDoneRef.current = onExitDone;

  const def = getAgentById(slot.roleId);
  const bundle = geometryCache[slot.roleId];

  useEffect(() => {
    if (!def) {
      return;
    }
    const tl = createIdleJellyTimeline(motionStateRef.current, {
      ...def.animation,
      phaseOffset: slot.phaseOffset,
    });
    return () => {
      tl.kill();
    };
  }, [def, slot.phaseOffset]);

  useEffect(() => {
    if (!visible) {
      const tween = animateCompanionExit(motionStateRef.current, -0.35, () => {
        onExitDoneRef.current();
      });
      return () => {
        tween?.kill();
      };
    }

    const tween = animateIntroEntrance(motionStateRef.current, {
      delay: slot.delay,
      fromY: -0.45,
      duration: 0.92,
    });
    return () => {
      tween?.kill();
    };
  }, [visible, introRunId, slot.delay]);

  if (!def) {
    return null;
  }

  return (
    <JellyCharacter
      name={`companion-${slot.roleId}`}
      geometry={bundle.primaryGeometry}
      geometryCenter={bundle.center}
      preset={def.preset}
      motionStateRef={motionStateRef}
      position={slot.position}
      scale={slot.scale}
      baseFloatY={def.layout.baseFloatY}
      baseRotation={bundle.defaultRotation}
      secondaryMeshes={bundle.secondaryMeshes}
      accentMeshes={bundle.accentMeshes}
      useInnerCore={false}
      showFloorShadow={false}
      dragMode="tap"
      onSelect={() => onPromoteRole(slot.roleId)}
    >
      <JellyEyes
        leftSurface={bundle.eyeLeftSurface}
        rightSurface={bundle.eyeRightSurface}
        eyeScale={bundle.eyeScale}
        embedDepth={bundle.eyeEmbedDepth}
        enableTracking
      />
    </JellyCharacter>
  );
}

export interface IntroCompanionsProps {
  readonly geometryCache: AgentGeometryCache;
  readonly isPortrait: boolean;
  readonly visible: boolean;
  readonly introRunId: number;
  readonly onPromoteRole: (roleId: AgentId) => void;
}

/**
 * Choreographed supporting role characters flanking the Main Assistant during
 * the opening chorus. Tapping any companion promotes it directly to hero.
 */
export function IntroCompanions({
  geometryCache,
  isPortrait,
  visible,
  introRunId,
  onPromoteRole,
}: IntroCompanionsProps) {
  const [shouldRender, setShouldRender] = useState<boolean>(visible);
  const exitCountRef = useRef<number>(0);

  const slots = isPortrait ? MOBILE_COMPANIONS : DESKTOP_COMPANIONS;

  useEffect(() => {
    if (visible) {
      exitCountRef.current = 0;
      setShouldRender(true);
    }
  }, [visible]);

  if (!shouldRender) {
    return null;
  }

  const handleExitDone = (): void => {
    exitCountRef.current += 1;
    if (exitCountRef.current >= slots.length) {
      setShouldRender(false);
    }
  };

  return (
    <group name="intro-companions">
      {slots.map((slot) => (
        <IntroCompanionItem
          key={`${isPortrait ? 'm' : 'd'}-${slot.roleId}`}
          slot={slot}
          geometryCache={geometryCache}
          visible={visible}
          introRunId={introRunId}
          onExitDone={handleExitDone}
          onPromoteRole={onPromoteRole}
        />
      ))}
    </group>
  );
}

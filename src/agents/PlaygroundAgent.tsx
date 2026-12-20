import { useEffect, useRef, useState } from 'react';
import { getAgentById, type AgentId } from './agentRegistry';
import type { AgentGeometryCache } from './useAgentGeometryCache';
import {
  animateIntroEntrance,
  animateMorphTransition,
  animateSubAgentMerge,
  animateSubAgentSpawn,
  createIdleJellyTimeline,
  createInitialJellyMotionState,
  triggerMergeAbsorb,
  triggerSplitRecoil,
  type JellyMotionState,
} from '../animations/jellyMotion';
import { JellyCharacter } from '../components/JellyCharacter';
import { JellyEyes } from '../components/JellyEyes';

export interface PlaygroundAgentProps {
  readonly id: string;
  readonly roleId: AgentId;
  readonly geometryCache: AgentGeometryCache;
  readonly position: readonly [number, number, number];
  readonly scale: number;
  readonly phaseOffset?: number;
  readonly dragMode: 'split' | 'free';
  readonly canSplit?: boolean;
  readonly isSelected?: boolean;
  readonly isMergeTarget?: boolean;
  readonly merging?: boolean;
  readonly mergeTargetPos?: readonly [number, number, number];
  readonly absorbToken?: number;
  readonly splitRecoilEvent?: {
    readonly token: number;
    readonly dirX: number;
    readonly dirY: number;
  } | null;
  readonly introRunId?: number;
  readonly spawnFrom?: readonly [number, number, number];
  readonly showFloorShadow?: boolean;
  readonly floorShadowSize?: number;
  readonly onSelect?: () => void;
  readonly onSplit?: (spawnWorldPos: readonly [number, number, number]) => void;
  readonly onDragMove?: (worldPos: readonly [number, number, number]) => void;
  readonly onDragEnd?: (worldPos: readonly [number, number, number]) => 'merge' | 'settle' | void;
  readonly onMergeComplete?: () => void;
  readonly onRegisterPosition?: (id: string, getWorldPos: () => readonly [number, number, number]) => void;
  readonly onRenderedRoleChange?: (roleId: AgentId) => void;
}

/**
 * Interactive Phase 3 agent wrapper supporting smooth elastic role morphing
 * (guaranteed shape-lock via geometryCache[roleId]), pull-to-split, and drag-to-merge.
 */
export function PlaygroundAgent({
  id,
  roleId,
  geometryCache,
  position,
  scale,
  phaseOffset = 0,
  dragMode,
  canSplit = false,
  isSelected = false,
  isMergeTarget = false,
  merging = false,
  mergeTargetPos,
  absorbToken = 0,
  splitRecoilEvent = null,
  introRunId,
  spawnFrom,
  showFloorShadow = true,
  floorShadowSize = 3.8,
  onSelect,
  onSplit,
  onDragMove,
  onDragEnd,
  onMergeComplete,
  onRegisterPosition,
  onRenderedRoleChange,
}: PlaygroundAgentProps) {
  const [renderedRoleId, setRenderedRoleId] = useState<AgentId>(roleId);
  const motionStateRef = useRef<JellyMotionState>(createInitialJellyMotionState());
  const posRef = useRef<readonly [number, number, number]>(position);
  const scaleRef = useRef<number>(scale);
  const spawnPlayedRef = useRef<boolean>(false);
  const mergePlayedRef = useRef<boolean>(false);
  const prevAbsorbRef = useRef<number>(absorbToken);
  const prevRecoilTokenRef = useRef<number>(splitRecoilEvent?.token ?? 0);
  const onMergeCompleteRef = useRef(onMergeComplete);
  onMergeCompleteRef.current = onMergeComplete;
  const pendingRoleRef = useRef<AgentId>(roleId);
  const isMorphingRef = useRef<boolean>(false);
  const swappedInCurrentMorphRef = useRef<boolean>(false);
  const morphTimelineRef = useRef<gsap.core.Timeline | null>(null);

  posRef.current = position;
  scaleRef.current = scale;
  pendingRoleRef.current = roleId;

  const renderedDef = getAgentById(renderedRoleId) ?? getAgentById('main-assistant');
  const targetDef = getAgentById(roleId) ?? getAgentById('main-assistant');
  const bundle = geometryCache[renderedRoleId];

  useEffect(() => {
    onRenderedRoleChange?.(renderedRoleId);
  }, [renderedRoleId, onRenderedRoleChange]);

  // Register live world-position getter for read-only debug projection checks.
  useEffect(() => {
    if (!onRegisterPosition) {
      return;
    }
    onRegisterPosition(id, () => {
      const s = motionStateRef.current;
      const p = posRef.current;
      const sc = scaleRef.current;
      return [
        p[0] + s.dragX * sc,
        p[1] + (0.08 + s.lift + s.hoverLift + s.dragY + s.introOffsetY + bundle.center.y) * sc,
        p[2],
      ];
    });
  }, [id, onRegisterPosition, bundle.center.y]);

  // Clean up any active morph timeline only on unmount.
  useEffect(() => {
    return () => {
      morphTimelineRef.current?.kill();
      morphTimelineRef.current = null;
    };
  }, []);

  // Calm floating entrance on initial mount and Replay intro.
  useEffect(() => {
    if (introRunId === undefined || id !== 'primary') {
      return;
    }
    const tween = animateIntroEntrance(motionStateRef.current, {
      delay: 0.08,
      fromY: -0.35,
      duration: 0.88,
    });
    return () => {
      tween?.kill();
    };
  }, [introRunId, id]);

  // Idle floating animation honoring per-role motion parameters.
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

  // Coalesced elastic geometry morph: rapid role switches never freeze mid-squish or swap stale shapes.
  useEffect(() => {
    if (roleId === renderedRoleId) {
      return;
    }
    // If a morph is still waiting to reach its midpoint swap, it will read pendingRoleRef automatically.
    if (isMorphingRef.current && !swappedInCurrentMorphRef.current) {
      return;
    }

    morphTimelineRef.current?.kill();
    isMorphingRef.current = true;
    swappedInCurrentMorphRef.current = false;

    const tl = animateMorphTransition(motionStateRef.current, () => {
      swappedInCurrentMorphRef.current = true;
      setRenderedRoleId(pendingRoleRef.current);
    });
    tl.eventCallback('onComplete', () => {
      isMorphingRef.current = false;
      swappedInCurrentMorphRef.current = false;
      if (pendingRoleRef.current !== renderedRoleId) {
        setRenderedRoleId(pendingRoleRef.current);
      }
    });
    morphTimelineRef.current = tl;
  }, [roleId, renderedRoleId]);

  // Organic separation recoil on initial spawn.
  useEffect(() => {
    if (!spawnFrom || spawnPlayedRef.current) {
      return;
    }
    spawnPlayedRef.current = true;
    const dx = (spawnFrom[0] - position[0]) / Math.max(scale, 0.01);
    const dy = (spawnFrom[1] - position[1]) / Math.max(scale, 0.01);
    animateSubAgentSpawn(motionStateRef.current, dx, dy);
  }, [spawnFrom, position, scale]);

  // Smooth merge absorption pull into the primary agent.
  useEffect(() => {
    if (!merging || !mergeTargetPos || mergePlayedRef.current) {
      return;
    }
    mergePlayedRef.current = true;
    const dx = (mergeTargetPos[0] - position[0]) / Math.max(scale, 0.01);
    const dy = (mergeTargetPos[1] - position[1]) / Math.max(scale, 0.01);
    animateSubAgentMerge(motionStateRef.current, dx, dy, () => {
      onMergeCompleteRef.current?.();
    });
  }, [merging, mergeTargetPos, position, scale]);

  // Primary welcomes incoming merged sub-agents with a soft swell pulse.
  useEffect(() => {
    if (absorbToken !== prevAbsorbRef.current) {
      prevAbsorbRef.current = absorbToken;
      triggerMergeAbsorb(motionStateRef.current);
    }
  }, [absorbToken]);

  // Primary recoils elastically opposite the pinch-off bubble direction.
  useEffect(() => {
    if (!splitRecoilEvent || splitRecoilEvent.token === prevRecoilTokenRef.current) {
      return;
    }
    prevRecoilTokenRef.current = splitRecoilEvent.token;
    triggerSplitRecoil(motionStateRef.current, splitRecoilEvent.dirX, splitRecoilEvent.dirY);
  }, [splitRecoilEvent]);

  if (!renderedDef || !targetDef) {
    return null;
  }

  return (
    <JellyCharacter
      name={id}
      geometry={bundle.primaryGeometry}
      geometryCenter={bundle.center}
      preset={targetDef.preset}
      motionStateRef={motionStateRef}
      position={position}
      scale={scale}
      baseFloatY={targetDef.layout.baseFloatY}
      baseRotation={bundle.defaultRotation}
      secondaryMeshes={bundle.secondaryMeshes}
      accentMeshes={bundle.accentMeshes}
      useInnerCore={false}
      showFloorShadow={showFloorShadow}
      floorShadowSize={floorShadowSize}
      isSelected={isSelected}
      isMergeTarget={isMergeTarget}
      canSplit={canSplit}
      dragMode={dragMode}
      onSelect={onSelect}
      onSplit={onSplit}
      onDragMove={onDragMove}
      onDragEnd={onDragEnd}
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

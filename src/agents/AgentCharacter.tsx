import { useEffect, useMemo, useRef } from 'react';
import {
  createIdleJellyTimeline,
  createInitialJellyMotionState,
  type JellyMotionState,
} from '../animations/jellyMotion';
import { JellyCharacter } from '../components/JellyCharacter';
import { JellyEyes } from '../components/JellyEyes';
import type { AgentDefinition } from './agentRegistry';

export interface AgentCharacterProps {
  readonly agent: AgentDefinition;
  readonly position?: readonly [number, number, number];
  readonly scale?: number;
  readonly baseFloatY?: number;
  readonly showFloorShadow?: boolean;
  readonly floorShadowSize?: number;
  readonly onDoubleClick?: () => void;
}

/**
 * Reusable high-level Jellico agent component driven by the central agent registry.
 * Owns its memoized geometry bundle, GPU disposal, and staggered GSAP idle animation.
 */
export function AgentCharacter({
  agent,
  position = [0, 0, 0],
  scale = 1,
  baseFloatY = agent.layout.baseFloatY,
  showFloorShadow = true,
  floorShadowSize = 3.2,
  onDoubleClick,
}: AgentCharacterProps) {
  const motionStateRef = useRef<JellyMotionState>(createInitialJellyMotionState());
  const bundle = useMemo(() => agent.createGeometry(), [agent]);

  useEffect(() => {
    return () => {
      bundle.dispose();
    };
  }, [bundle]);

  useEffect(() => {
    const timeline = createIdleJellyTimeline(motionStateRef.current, agent.animation);
    return () => {
      timeline.kill();
    };
  }, [agent.animation]);

  return (
    <JellyCharacter
      name={agent.id}
      geometry={bundle.primaryGeometry}
      geometryCenter={bundle.center}
      preset={agent.preset}
      motionStateRef={motionStateRef}
      position={position}
      scale={scale}
      baseFloatY={baseFloatY}
      baseRotation={bundle.defaultRotation}
      secondaryMeshes={bundle.secondaryMeshes}
      accentMeshes={bundle.accentMeshes}
      useInnerCore={false}
      showFloorShadow={showFloorShadow}
      floorShadowSize={floorShadowSize}
      onDoubleClick={onDoubleClick}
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

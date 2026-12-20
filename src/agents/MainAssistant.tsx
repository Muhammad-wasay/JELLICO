import { useEffect, useMemo } from 'react';
import { STRAWBERRY_JELLY_PRESET } from '../geometry/jellyGeometries';
import type { JellyMotionState } from '../animations/jellyMotion';
import { JellyCharacter } from '../components/JellyCharacter';
import { JellyEyes } from '../components/JellyEyes';
import { createMainAssistantBundle } from './geometries/mainAssistantGeometry';

const KEY_LIGHT_POSITION = [-4.4, 4.6, 0.4] as const;

export interface MainAssistantProps {
  readonly motionStateRef: React.RefObject<JellyMotionState>;
  readonly showFloorShadow?: boolean;
}

/**
 * Phase 1 compatible Main Assistant wrapper using the shared Phase 2 geometry bundle.
 */
export function MainAssistant({
  motionStateRef,
  showFloorShadow = true,
}: MainAssistantProps) {
  const bundle = useMemo(() => createMainAssistantBundle(), []);

  useEffect(() => {
    return () => {
      bundle.dispose();
    };
  }, [bundle]);

  return (
    <JellyCharacter
      name="main-assistant"
      geometry={bundle.primaryGeometry}
      geometryCenter={bundle.center}
      preset={STRAWBERRY_JELLY_PRESET}
      motionStateRef={motionStateRef}
      position={[0, 0, 0]}
      baseFloatY={0.06}
      useInnerCore={false}
      showFloorShadow={showFloorShadow}
      floorShadowSize={5.4}
      keyLightPosition={KEY_LIGHT_POSITION}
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

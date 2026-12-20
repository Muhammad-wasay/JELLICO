import {
  createMainAssistantGeometry,
  sampleFrontSurface,
  type AgentGeometryBundle,
} from '../../geometry/jellyGeometries';

/**
 * Phase 1 approved strawberry-red organic jelly ball wrapped into the AgentGeometryBundle contract.
 */
export function createMainAssistantBundle(): AgentGeometryBundle {
  const asset = createMainAssistantGeometry({ radius: 0.94 });
  const halfSpacing = 0.25;
  const eyeY = asset.center.y + 0.03;

  const eyeLeftSurface = sampleFrontSurface(asset.geometry, -halfSpacing, eyeY);
  const eyeRightSurface = sampleFrontSurface(asset.geometry, halfSpacing, eyeY);

  return {
    primaryGeometry: asset.geometry,
    center: asset.center,
    size: asset.size,
    eyeLeftSurface,
    eyeRightSurface,
    eyeScale: [0.092, 0.122, 0.072],
    eyeEmbedDepth: 0.018,
    dispose: () => {
      asset.geometry.dispose();
    },
  };
}
